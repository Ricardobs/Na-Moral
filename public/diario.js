import * as cofre from './cofre.js';
import { TIPOS, formatarQuando, limparRegistro, ordenarPorData } from './relatorio.js';
import { criarDitado, vozDisponivel } from './voz.js';

const $ = (id) => document.getElementById(id);
const INATIVIDADE_MS = 5 * 60_000;

// A chave existe só nesta variável, na memória. Ao bloquear, ela some.
let chave = null;
let registros = [];
let editando = null;
let temCofre = false;
let timer = null;

function criar(tag, props = {}, ...filhos) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...filhos);
  return el;
}
const botao = (texto, aoClicar, className = '') => criar('button', { type: 'button', textContent: texto, onclick: aoClicar, className });

function telas(qual) {
  for (const id of ['carregando', 'tela-senha', 'painel', 'form-registro']) $(id).hidden = id !== qual;
  $('bloquear').hidden = !chave;
}

function mostrarSenha() {
  $('titulo-senha').textContent = temCofre ? 'Digite sua senha' : 'Crie uma senha para o seu diário';
  $('texto-senha').textContent = temCofre
    ? 'Seus registros estão criptografados neste aparelho.'
    : 'A senha protege o diário. Prefira uma frase longa que só você saiba, com pelo menos 8 caracteres.';
  $('campo-confirmar').hidden = temCofre;
  $('confirmar').required = !temCofre;
  $('avisos-senha').hidden = temCofre;
  $('senha').autocomplete = temCofre ? 'current-password' : 'new-password';
  $('senha').value = '';
  $('confirmar').value = '';
  $('erro-senha').hidden = true;
  telas('tela-senha');
  $('senha').focus();
}

function erroSenha(texto) {
  $('erro-senha').textContent = texto;
  $('erro-senha').hidden = false;
}

function reiniciarTimer() {
  clearTimeout(timer);
  if (chave) timer = setTimeout(bloquear, INATIVIDADE_MS);
}

async function bloquear() {
  clearTimeout(timer);
  ditado?.cancelar();
  chave = null;
  registros = [];
  editando = null;
  $('lista').replaceChildren();
  $('folha').replaceChildren();
  $('form-registro').reset();
  // O diário pode ter sido apagado em outra aba: confere antes de pedir a senha.
  try { temCofre = await cofre.existe(); } catch { /* segue com o que já sabe */ }
  mostrarSenha();
}

async function enviarSenha(e) {
  e.preventDefault();
  const senha = $('senha').value;
  $('entrar').disabled = true;
  try {
    const eraAssim = temCofre;
    temCofre = await cofre.existe();
    if (eraAssim !== temCofre) {
      mostrarSenha();
      return erroSenha(temCofre
        ? 'Já existe um diário neste aparelho. Digite a senha dele.'
        : 'Não há mais um diário salvo neste aparelho. Crie uma senha nova.');
    }
    if (!temCofre) {
      if (senha.length < 8) return erroSenha('Use pelo menos 8 caracteres.');
      if (senha !== $('confirmar').value) return erroSenha('As duas senhas não são iguais.');
      chave = await cofre.criar(senha);
      temCofre = true;
    } else {
      chave = await cofre.destravar(senha);
      if (!chave) return erroSenha('Senha incorreta.');
    }
    $('senha').value = '';
    $('confirmar').value = '';
    await carregar();
  } catch {
    chave = null;
    erroSenha('Não consegui abrir o diário neste navegador. Ele pode estar em modo privado ou com o armazenamento bloqueado.');
  } finally {
    $('entrar').disabled = false;
  }
}

async function carregar() {
  registros = ordenarPorData(await cofre.listar(chave));
  desenharLista();
  telas('painel');
  reiniciarTimer();
}

function desenharLista() {
  $('vazio').hidden = registros.length > 0;
  $('relatorio').hidden = registros.length === 0;
  $('lista').replaceChildren(...registros.map((r) => criar('li', {},
    criar('h3', { textContent: formatarQuando(r.quando) }),
    criar('span', { className: 'tipo', textContent: TIPOS[r.tipo] }),
    criar('p', { textContent: r.aconteceu }),
    criar('div', { className: 'acoes' },
      botao('Editar', () => abrirFormulario(r)),
      botao('Apagar', () => apagarRegistro(r), 'perigo')))));
}

const CAMPOS = ['quando', 'tipo', 'aconteceu', 'quem', 'local', 'testemunhas', 'provas', 'senti'];

function abrirFormulario(registro) {
  editando = registro ?? null;
  $('titulo-registro').textContent = registro ? 'Editar registro' : 'Novo registro';
  const agora = new Date();
  agora.setMinutes(agora.getMinutes() - agora.getTimezoneOffset());
  for (const campo of CAMPOS) $(campo).value = registro?.[campo] ?? (campo === 'quando' ? agora.toISOString().slice(0, 16) : campo === 'tipo' ? 'moral' : '');
  telas('form-registro');
  $('aconteceu').focus();
}

async function salvarRegistro(e) {
  e.preventDefault();
  const dados = limparRegistro(Object.fromEntries(CAMPOS.map((c) => [c, $(c).value])));
  if (!dados.aconteceu) return;
  await cofre.salvar(chave, { ...(editando && { id: editando.id, criadoEm: editando.criadoEm }), ...dados });
  editando = null;
  await carregar();
}

async function apagarRegistro(registro) {
  if (!confirm(`Apagar o registro de ${formatarQuando(registro.quando)}? Isso não pode ser desfeito.`)) return;
  await cofre.apagar(registro.id);
  await carregar();
}

function gerarRelatorio() {
  const folha = $('folha');
  const campo = (rotulo, valor) => valor ? [criar('dt', { textContent: rotulo }), criar('dd', { textContent: valor })] : [];
  folha.replaceChildren(
    criar('h2', { textContent: 'Registro de ocorrências no trabalho' }),
    criar('p', { textContent: `Gerado em ${new Date().toLocaleDateString('pt-BR')}. ${registros.length} ${registros.length === 1 ? 'registro' : 'registros'}, em ordem de data.` }),
    ...registros.map((r) => criar('section', {},
      criar('h3', { textContent: formatarQuando(r.quando) }),
      criar('dl', {},
        ...campo('Tipo', TIPOS[r.tipo]),
        ...campo('O que aconteceu', r.aconteceu),
        ...campo('Quem fez ou falou', r.quem),
        ...campo('Onde', r.local),
        ...campo('Quem viu ou ouviu', r.testemunhas),
        ...campo('Provas que existem', r.provas),
        ...campo('Como a pessoa ficou', r.senti)))),
    criar('p', { className: 'nota', textContent: 'Anotações pessoais feitas pela própria pessoa. Este documento organiza o relato e não é, sozinho, prova de nada nem substitui orientação de advogado ou sindicato.' }),
  );
  folha.hidden = false;
  document.body.classList.add('imprimindo');
  const fim = () => {
    document.body.classList.remove('imprimindo');
    folha.hidden = true;
    folha.replaceChildren();
    removeEventListener('afterprint', fim);
  };
  addEventListener('afterprint', fim);
  print();
}

async function baixarCopia() {
  const url = URL.createObjectURL(new Blob([await cofre.exportar()], { type: 'application/json' }));
  const link = criar('a', { href: url, download: `na-moral-copia-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function restaurar(arquivo) {
  if (!arquivo) return;
  if (temCofre && !confirm('Restaurar substitui tudo o que está salvo neste aparelho pela cópia, e a senha passa a ser a da cópia. Continuar?')) return;
  try {
    await cofre.importar(await arquivo.text());
  } catch (erro) {
    return alert(erro.message);
  }
  temCofre = true;
  chave = null;
  mostrarSenha();
  $('texto-senha').textContent = 'Cópia restaurada. Digite a senha que você usava quando ela foi feita.';
}

async function apagarTudo() {
  if (!confirm('Apagar TODOS os registros e a senha deste aparelho? Isso não pode ser desfeito. Se quiser guardar, baixe antes uma cópia.')) return;
  await cofre.apagarTudo();
  chave = null;
  temCofre = false;
  registros = [];
  mostrarSenha();
}

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function mostrarEstadoDitado(e) {
  const botaoGravar = $('gravar');
  botaoGravar.textContent = e.fase === 'gravando' ? 'Parar e transcrever' : 'Ditar o relato';
  botaoGravar.disabled = e.fase === 'carregando' || e.fase === 'transcrevendo';
  $('estado-ditado').textContent = {
    gravando: `Gravando… ${mmss(e.segundos ?? 0)} de ${mmss(e.limite ?? 0)}`,
    carregando: `Abrindo o programa de voz${e.porcento ? ` (${e.porcento}%)` : ''}…`,
    transcrevendo: 'Transcrevendo…',
    ocioso: '',
    erro: e.mensagem ?? '',
  }[e.fase];
}

let ditado = null;
async function alternarDitado() {
  if (ditado.gravando()) {
    try {
      const texto = await ditado.parar();
      if (!texto) return;
      const campo = $('aconteceu');
      campo.value = [campo.value.trim(), texto].filter(Boolean).join('\n\n').slice(0, campo.maxLength);
      $('estado-ditado').textContent = 'Pronto. Confira o texto e corrija o que precisar.';
      campo.focus();
    } catch { /* a mensagem já foi mostrada */ }
  } else {
    await ditado.comecar();
  }
}

function sair() {
  chave = null;
  document.body.hidden = true;
  // replace() tira esta página do botão "voltar" da aba.
  location.replace('https://www.google.com/search?q=previsao+do+tempo');
}

async function iniciar() {
  if (await vozDisponivel()) {
    ditado = criarDitado(mostrarEstadoDitado);
    $('ditado').hidden = false;
    $('gravar').addEventListener('click', alternarDitado);
  }
  $('tipo').replaceChildren(...Object.entries(TIPOS).map(([valor, texto]) => criar('option', { value: valor, textContent: texto })));
  try {
    temCofre = await cofre.existe();
    mostrarSenha();
  } catch {
    $('carregando').textContent = 'Este navegador não permite guardar o diário (modo privado ou armazenamento bloqueado). Abra em uma janela normal.';
  }
}

$('form-senha').addEventListener('submit', enviarSenha);
$('form-registro').addEventListener('submit', salvarRegistro);
$('cancelar').addEventListener('click', () => { ditado?.cancelar(); mostrarEstadoDitado({ fase: 'ocioso' }); editando = null; telas('painel'); });
$('novo').addEventListener('click', () => abrirFormulario());
$('relatorio').addEventListener('click', gerarRelatorio);
$('baixar').addEventListener('click', baixarCopia);
$('restaurar').addEventListener('click', () => $('arquivo').click());
$('restaurar-inicio').addEventListener('click', (e) => { e.preventDefault(); $('arquivo').click(); });
$('arquivo').addEventListener('change', (e) => { restaurar(e.target.files[0]); e.target.value = ''; });
$('apagar-tudo').addEventListener('click', apagarTudo);
$('bloquear').addEventListener('click', bloquear);
$('sair').addEventListener('click', sair);
for (const evento of ['pointerdown', 'keydown']) addEventListener(evento, reiniciarTimer);

let ultimoEsc = 0;
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (e.timeStamp - ultimoEsc < 800) sair();
  ultimoEsc = e.timeStamp;
});
// Se o navegador restaurar a página do cache ao voltar, começa do zero (e bloqueado).
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

iniciar();
