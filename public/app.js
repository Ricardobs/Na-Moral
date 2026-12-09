const $ = (id) => document.getElementById(id);
const conversa = $('conversa');
const campo = $('mensagem');

// A conversa existe só nesta variável: nada vai para cookies ou localStorage.
let historico = [];
let usarIa = false;
let temas = [];
let pedido = null;

function criar(tag, props = {}, ...filhos) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...filhos);
  return el;
}

const botao = (texto, aoClicar, className = '') =>
  criar('button', { type: 'button', textContent: texto, onclick: aoClicar, className });

const grupoDeTemas = (lista) =>
  criar('div', { className: 'opcoes' }, ...lista.map((t) => botao(t.titulo, () => enviar({ tema: t.id }, t.titulo))));

function mostrar(texto, { minha = false, origem, links = [], opcoes = [], nota } = {}) {
  const fala = criar('div', { className: `fala${minha ? ' minha' : ''}${origem === 'crise' ? ' crise' : ''}` });
  if (nota) fala.append(criar('p', { className: 'nota', textContent: nota }));
  fala.append(criar('p', { textContent: texto }));
  if (links.length) {
    fala.append(criar('div', { className: 'links' }, ...links.map((l) =>
      criar('a', { href: l.url, textContent: l.texto, ...(l.url.startsWith('https:') && { target: '_blank', rel: 'noopener noreferrer' }) }))));
  }
  if (opcoes.length) fala.append(grupoDeTemas(opcoes));
  conversa.append(fala);
  fala.scrollIntoView({ block: minha ? 'end' : 'start' });
  return fala;
}

async function enviar(corpo, textoVisivel) {
  if (pedido) return;
  const atual = new AbortController();
  pedido = atual;
  $('enviar').disabled = true;
  mostrar(textoVisivel, { minha: true });
  const espera = mostrar('Escrevendo…');
  try {
    const resposta = await fetch('/api/conversa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...corpo, ia: usarIa, historico: usarIa ? historico.slice(-8) : [] }),
      signal: atual.signal,
    });
    const dados = await resposta.json();
    if (!resposta.ok) throw new Error(dados.erro);
    espera.remove();
    mostrar(dados.texto, {
      ...dados,
      nota: dados.origem === 'reserva' ? 'A IA não respondeu agora. Esta é uma orientação pronta:' : undefined,
    });
    historico.push({ role: 'user', content: textoVisivel }, { role: 'assistant', content: dados.texto });
  } catch (erro) {
    if (atual.signal.aborted) return;
    espera.remove();
    const semRede = erro instanceof TypeError || erro instanceof SyntaxError;
    mostrar(semRede ? 'Não consegui me conectar. Verifique a internet e envie de novo. Em perigo, ligue 190. Para apoio emocional, 188.' : erro.message);
    if (corpo.mensagem && !campo.value) campo.value = corpo.mensagem;
  } finally {
    if (pedido === atual) {
      pedido = null;
      $('enviar').disabled = false;
    }
  }
}

function comecar(comIa) {
  usarIa = comIa;
  $('entrada').hidden = true;
  for (const id of ['conversa', 'formulario', 'limpar']) $(id).hidden = false;
  $('modo').textContent = comIa
    ? 'Respostas escritas por IA podem ter erros. Confirme decisões importantes com um profissional.'
    : 'Respostas prontas, sem IA. Confirme decisões importantes com um profissional.';
  mostrar('Oi. Que bom que você veio. Pode contar o que está acontecendo, no seu tempo, ou escolher um assunto.', { opcoes: temas });
  campo.focus();
}

function limpar() {
  pedido?.abort();
  pedido = null;
  historico = [];
  conversa.replaceChildren();
  campo.value = '';
  $('enviar').disabled = false;
  for (const id of ['conversa', 'formulario', 'limpar']) $(id).hidden = true;
  $('entrada').hidden = false;
}

function sair() {
  limpar();
  document.body.hidden = true;
  // replace() tira esta página do botão "voltar" da aba.
  location.replace('https://www.google.com/search?q=previsao+do+tempo');
}

async function iniciar() {
  const escolhas = $('escolhas');
  try {
    const resposta = await fetch('/api/config');
    if (!resposta.ok) throw new Error();
    const config = await resposta.json();
    temas = config.temas;
    if (!config.ia) {
      escolhas.replaceChildren(botao('Começar a conversa', () => comecar(false), 'principal'));
      return;
    }
    const comIa = botao('Conversar com IA', () => comecar(true), 'principal');
    comIa.append(criar('small', { textContent: 'Respostas para o seu caso. Suas mensagens são enviadas à Groq, empresa dos EUA que processa a IA.' }));
    const semIa = botao('Conversar sem IA', () => comecar(false));
    semIa.append(criar('small', { textContent: 'Orientações prontas. Nada é enviado a outras empresas.' }));
    escolhas.replaceChildren(comIa, semIa);
  } catch {
    escolhas.replaceChildren(
      criar('p', { textContent: 'Não consegui abrir o chat. Os telefones acima continuam valendo.' }),
      botao('Tentar de novo', iniciar),
    );
  }
}

$('formulario').addEventListener('submit', (e) => {
  e.preventDefault();
  const mensagem = campo.value.trim();
  if (!mensagem || pedido) return;
  campo.value = '';
  enviar({ mensagem }, mensagem);
});
campo.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
    e.preventDefault();
    $('formulario').requestSubmit();
  }
});
$('limpar').addEventListener('click', limpar);
$('sair').addEventListener('click', sair);

let ultimoEsc = 0;
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (e.timeStamp - ultimoEsc < 800) sair();
  ultimoEsc = e.timeStamp;
});
// Se o navegador restaurar a página do cache ao voltar, começa do zero.
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

iniciar();
