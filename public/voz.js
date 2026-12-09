// Ditado por voz: grava com o microfone e transcreve no próprio aparelho.
// O áudio fica só na memória durante a transcrição e nunca é guardado nem enviado.

const LIMITE_SEGUNDOS = 180;

export async function vozDisponivel() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined' || typeof Worker === 'undefined') return false;
  try {
    return (await fetch('/voz/pronto.json')).ok;
  } catch {
    return false;
  }
}

// Converte a gravação para o formato do Whisper: 16 kHz, um canal.
async function paraAmostras(blob) {
  const contexto = new AudioContext({ sampleRate: 16_000 });
  try {
    const audio = await contexto.decodeAudioData(await blob.arrayBuffer());
    return audio.getChannelData(0);
  } finally {
    contexto.close();
  }
}

// aoEstado recebe { fase, ... }: 'gravando', 'carregando', 'transcrevendo', 'ocioso' ou 'erro'.
export function criarDitado(aoEstado) {
  let worker = null;
  let gravador = null;
  let fluxo = null;
  let limite = null;
  let cronometro = null;
  let pedacos = [];
  let proximoId = 1;
  const pendentes = new Map();
  const arquivos = new Map();
  let cargaEspera = null; // { ok, erro } de quem espera o modelo ficar pronto
  let cargaPromessa = null;

  function iniciarWorker() {
    if (worker) return worker;
    worker = new Worker('/voz-worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.tipo === 'progresso') {
        if (data.status !== 'progress' || !data.total) return;
        arquivos.set(data.arquivo, [data.carregado, data.total]);
        const [feito, total] = [...arquivos.values()].reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
        aoEstado({ fase: 'carregando', porcento: Math.round((feito / total) * 100) });
      } else if (data.tipo === 'pronto') {
        cargaEspera?.ok();
      } else {
        const espera = pendentes.get(data.id);
        pendentes.delete(data.id);
        if (data.tipo === 'texto') espera?.ok(data.texto);
        else (espera ?? cargaEspera)?.erro(new Error(data.mensagem));
      }
    };
    worker.onerror = () => {
      for (const espera of [...pendentes.values(), cargaEspera]) espera?.erro(new Error('O programa de voz não abriu.'));
      worker = null;
    };
    return worker;
  }

  const carregar = () => {
    cargaPromessa ??= new Promise((ok, erro) => {
      cargaEspera = { ok, erro };
      iniciarWorker().postMessage({ tipo: 'carregar' });
    }).catch((e) => { cargaPromessa = null; throw e; });
    return cargaPromessa;
  };

  const transcrever = (audio) => new Promise((ok, erro) => {
    const id = proximoId++;
    pendentes.set(id, { ok, erro });
    iniciarWorker().postMessage({ tipo: 'transcrever', id, audio }, [audio.buffer]);
  });

  function soltarMicrofone() {
    clearTimeout(limite);
    clearInterval(cronometro);
    fluxo?.getTracks().forEach((t) => t.stop());
    fluxo = null;
  }

  async function comecar() {
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (erro) {
      const negado = erro?.name === 'NotAllowedError' || erro?.name === 'SecurityError';
      return aoEstado({ fase: 'erro', mensagem: negado
        ? 'O navegador não liberou o microfone. Permita o acesso no ícone ao lado do endereço e tente de novo.'
        : 'Não encontrei um microfone neste aparelho.' });
    }
    pedacos = [];
    gravador = new MediaRecorder(fluxo);
    gravador.ondataavailable = (e) => e.data.size && pedacos.push(e.data);
    gravador.start();
    const inicio = Date.now();
    cronometro = setInterval(() => aoEstado({ fase: 'gravando', segundos: Math.round((Date.now() - inicio) / 1000), limite: LIMITE_SEGUNDOS }), 500);
    limite = setTimeout(() => parar().catch(() => {}), LIMITE_SEGUNDOS * 1000);
    aoEstado({ fase: 'gravando', segundos: 0, limite: LIMITE_SEGUNDOS });
    carregar().catch(() => {}); // já vai preparando o modelo enquanto a pessoa fala
  }

  // Devolve o texto transcrito.
  async function parar() {
    if (!gravador || gravador.state === 'inactive') return '';
    const gravacao = gravador;
    gravador = null;
    const blob = await new Promise((ok) => {
      gravacao.onstop = () => ok(new Blob(pedacos, { type: gravacao.mimeType }));
      gravacao.stop();
    });
    soltarMicrofone();
    pedacos = [];
    try {
      aoEstado({ fase: 'carregando', porcento: 0 });
      await carregar();
      aoEstado({ fase: 'transcrevendo' });
      const texto = await transcrever(await paraAmostras(blob));
      aoEstado({ fase: 'ocioso' });
      return texto;
    } catch (erro) {
      aoEstado({ fase: 'erro', mensagem: 'Não consegui transcrever. Você pode escrever o relato no campo.' });
      throw erro;
    }
  }

  function cancelar() {
    if (gravador?.state === 'recording') {
      gravador.onstop = null;
      gravador.stop();
    }
    gravador = null;
    pedacos = [];
    soltarMicrofone();
  }

  return { comecar, parar, cancelar, gravando: () => gravador?.state === 'recording' };
}
