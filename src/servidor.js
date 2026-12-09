import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { INICIAIS, TEMAS } from './conteudo.js';
import { perguntarGroq } from './groq.js';
import { detectarCrise, listarTemas, responderCrise, responderRoteiro, responderTema } from './roteiro.js';

const MAX_CORPO = 64 * 1024;
const MAX_MENSAGEM = 2000;
// O plano gratuito da Groq limita tokens por minuto, então só vai o fim da conversa.
const MAX_HISTORICO = 8;
const MAX_CARACTERES_HISTORICO = 6000;
const LIMITE_POR_MINUTO = 20;

const ARQUIVOS = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/estilo.css': ['estilo.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/icone.svg': ['icone.svg', 'image/svg+xml'],
  '/diario': ['diario.html', 'text/html; charset=utf-8'],
  '/diario.css': ['diario.css', 'text/css; charset=utf-8'],
  '/diario.js': ['diario.js', 'text/javascript; charset=utf-8'],
  '/cofre.js': ['cofre.js', 'text/javascript; charset=utf-8'],
  '/cripto.js': ['cripto.js', 'text/javascript; charset=utf-8'],
  '/relatorio.js': ['relatorio.js', 'text/javascript; charset=utf-8'],
  '/agenda.js': ['agenda.js', 'text/javascript; charset=utf-8'],
  '/vendor/ical/ical.min.js': ['vendor/ical/ical.min.js', 'text/javascript; charset=utf-8'],
  '/voz.js': ['voz.js', 'text/javascript; charset=utf-8'],
  '/voz-worker.js': ['voz-worker.js', 'text/javascript; charset=utf-8'],
};

// Arquivos do ditado por voz (baixados com `npm run voz`). 'wasm-unsafe-eval' é o
// que permite ao navegador rodar o motor WebAssembly que transcreve o áudio.
const PASTA_VOZ = resolve(fileURLToPath(new URL('../public/voz', import.meta.url)));
const TIPOS_VOZ = {
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.onnx': 'application/octet-stream',
};

const SEGURANCA = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

async function servirVoz(caminho, res) {
  let relativo = '';
  try { relativo = decodeURIComponent(caminho.slice('/voz/'.length)); } catch { /* fica vazio: 404 */ }
  const destino = resolve(PASTA_VOZ, relativo);
  const tipo = TIPOS_VOZ[extname(destino)];
  const info = tipo && destino.startsWith(PASTA_VOZ + sep) ? await stat(destino).catch(() => null) : null;
  if (!info?.isFile()) throw new ErroDeEntrada(404, 'Não encontrado.');
  // Modelos e motor não mudam: o navegador pode guardar e não baixa de novo.
  res.writeHead(200, { ...SEGURANCA, 'Cache-Control': 'public, max-age=86400', 'Content-Type': tipo, 'Content-Length': info.size });
  await pipeline(createReadStream(destino), res).catch(() => res.destroy());
}

class ErroDeEntrada extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

async function lerJson(req) {
  const partes = [];
  let tamanho = 0;
  for await (const parte of req) {
    tamanho += parte.length;
    if (tamanho > MAX_CORPO) throw new ErroDeEntrada(413, 'Mensagem grande demais.');
    partes.push(parte);
  }
  try {
    return JSON.parse(Buffer.concat(partes).toString('utf8'));
  } catch {
    throw new ErroDeEntrada(400, 'Pedido inválido.');
  }
}

function prepararHistorico(historico) {
  if (!Array.isArray(historico)) return [];
  const validas = historico
    .filter((m) => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string')
    .slice(-MAX_HISTORICO)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MENSAGEM) }));
  let total = validas.reduce((s, m) => s + m.content.length, 0);
  while (total > MAX_CARACTERES_HISTORICO) total -= validas.shift().content.length;
  return validas;
}

function criarLimitador() {
  const acessos = new Map();
  let janela = 0;
  return (ip) => {
    const atual = Math.floor(Date.now() / 60_000);
    if (atual !== janela) {
      acessos.clear();
      janela = atual;
    }
    const n = (acessos.get(ip) ?? 0) + 1;
    acessos.set(ip, n);
    return n <= LIMITE_POR_MINUTO;
  };
}

export function criarServidor({ chave = '', modelo = 'openai/gpt-oss-120b', confiarNoProxy = false, buscar } = {}) {
  const permitido = criarLimitador();

  async function conversar(corpo) {
    if (corpo?.tema !== undefined) {
      if (typeof corpo.tema !== 'string' || !Object.hasOwn(TEMAS, corpo.tema)) throw new ErroDeEntrada(400, 'Assunto desconhecido.');
      return responderTema(corpo.tema);
    }
    const mensagem = typeof corpo?.mensagem === 'string' ? corpo.mensagem.trim() : '';
    if (!mensagem) throw new ErroDeEntrada(400, 'Escreva uma mensagem.');
    if (mensagem.length > MAX_MENSAGEM) throw new ErroDeEntrada(400, `Use até ${MAX_MENSAGEM} caracteres por mensagem.`);

    // Situações de risco nunca dependem da IA nem de a API estar no ar.
    const crise = detectarCrise(mensagem);
    if (crise) return responderCrise(crise);

    // A IA só é usada se a pessoa tiver aceitado na tela inicial.
    if (!chave || corpo.ia !== true) return responderRoteiro(mensagem);
    try {
      const mensagens = [...prepararHistorico(corpo.historico), { role: 'user', content: mensagem }];
      const texto = await perguntarGroq(mensagens, { chave, modelo, buscar });
      return { texto, links: [], opcoes: [], origem: 'ia' };
    } catch (erro) {
      // Registra só o motivo técnico, nunca o conteúdo da conversa.
      console.error(`[ia] ${erro.message}`);
      return { ...responderRoteiro(mensagem), origem: 'reserva' };
    }
  }

  return createServer(async (req, res) => {
    const json = (status, dados) => {
      res.writeHead(status, { ...SEGURANCA, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(dados));
    };
    try {
      const caminho = req.url.split('?')[0];
      if (req.method === 'GET' && caminho === '/api/config') {
        return json(200, { ia: Boolean(chave), temas: listarTemas(INICIAIS) });
      }
      if (req.method === 'POST' && caminho === '/api/conversa') {
        const encaminhado = confiarNoProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim();
        if (!permitido(encaminhado || req.socket.remoteAddress)) {
          throw new ErroDeEntrada(429, 'Muitas mensagens seguidas. Espere um minuto. Em emergência, ligue 190. Para apoio emocional, 188.');
        }
        return json(200, await conversar(await lerJson(req)));
      }
      if (req.method === 'GET' && caminho.startsWith('/voz/')) return await servirVoz(caminho, res);
      if (req.method === 'GET' && Object.hasOwn(ARQUIVOS, caminho)) {
        const [nome, tipo] = ARQUIVOS[caminho];
        const arquivo = await readFile(new URL(`../public/${nome}`, import.meta.url));
        res.writeHead(200, { ...SEGURANCA, 'Content-Type': tipo });
        return res.end(arquivo);
      }
      json(404, { erro: 'Não encontrado.' });
    } catch (erro) {
      if (!(erro instanceof ErroDeEntrada)) console.error(`[servidor] ${erro.message}`);
      json(erro.status ?? 500, { erro: erro instanceof ErroDeEntrada ? erro.message : 'Algo falhou aqui. Tente de novo.' });
    }
  });
}
