// Cofre local do diário: guarda tudo criptografado no IndexedDB deste navegador.
// O servidor nunca recebe nada daqui. Sem a senha, nem o Na Moral consegue abrir.

import { cifrar, decifrar, derivarChave, novoSal } from './cripto.js';

const BANCO = 'na-moral-diario';

const esperar = (req) => new Promise((ok, erro) => {
  req.onsuccess = () => ok(req.result);
  req.onerror = () => erro(req.error);
});

function abrir() {
  const req = indexedDB.open(BANCO, 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('meta');
    req.result.createObjectStore('registros', { keyPath: 'id' });
  };
  return esperar(req);
}

async function usar(loja, modo, fn) {
  const banco = await abrir();
  try {
    const tx = banco.transaction(loja, modo);
    const resultado = await fn(tx.objectStore(loja));
    await new Promise((ok, erro) => { tx.oncomplete = ok; tx.onerror = () => erro(tx.error); tx.onabort = () => erro(tx.error); });
    return resultado;
  } finally {
    banco.close();
  }
}

const lerMeta = () => usar('meta', 'readonly', (l) => esperar(l.get('meta')));

export const existe = async () => Boolean(await lerMeta());

export async function criar(senha) {
  const sal = novoSal();
  const chave = await derivarChave(senha, sal);
  const teste = await cifrar(chave, { ok: true });
  await usar('meta', 'readwrite', (l) => esperar(l.put({ sal, teste }, 'meta')));
  return chave;
}

// Devolve a chave, ou null se a senha estiver errada.
export async function destravar(senha) {
  const meta = await lerMeta();
  if (!meta) return null;
  const chave = await derivarChave(senha, meta.sal);
  try {
    await decifrar(chave, meta.teste);
    return chave;
  } catch {
    return null;
  }
}

export async function listar(chave) {
  const itens = await usar('registros', 'readonly', (l) => esperar(l.getAll()));
  return Promise.all(itens.map(async (item) => ({ id: item.id, ...(await decifrar(chave, item)) })));
}

export async function salvar(chave, registro) {
  const { id = crypto.randomUUID(), ...conteudo } = registro;
  const cifrado = await cifrar(chave, { criadoEm: Date.now(), ...conteudo });
  await usar('registros', 'readwrite', (l) => esperar(l.put({ id, ...cifrado })));
  return id;
}

// Preferências (como o expediente) também ficam criptografadas, junto do diário.
export async function salvarConfig(chave, config) {
  const cifrado = await cifrar(chave, config);
  await usar('meta', 'readwrite', (l) => esperar(l.put(cifrado, 'config')));
}

export async function lerConfig(chave) {
  const cifrado = await usar('meta', 'readonly', (l) => esperar(l.get('config')));
  if (!cifrado) return null;
  try {
    return await decifrar(chave, cifrado);
  } catch {
    return null;
  }
}

export const apagar = (id) => usar('registros', 'readwrite', (l) => esperar(l.delete(id)));

export async function apagarTudo() {
  await esperar(indexedDB.deleteDatabase(BANCO));
}

// A cópia de segurança é o próprio conteúdo criptografado: sem a senha, é ilegível.
export async function exportar() {
  const meta = await lerMeta();
  const config = await usar('meta', 'readonly', (l) => esperar(l.get('config')));
  const registros = await usar('registros', 'readonly', (l) => esperar(l.getAll()));
  return JSON.stringify({ app: 'na-moral', versao: 1, meta, ...(config && { config }), registros });
}

// Troca o cofre atual pelo da cópia. A senha passa a ser a da cópia.
export async function importar(texto) {
  let copia;
  try {
    copia = JSON.parse(texto);
  } catch {
    throw new Error('Este arquivo não é uma cópia do Na Moral.');
  }
  const valido = copia?.app === 'na-moral' && copia.versao === 1 && copia.meta?.sal && copia.meta?.teste && Array.isArray(copia.registros)
    && copia.registros.every((r) => r && typeof r.id === 'string' && r.iv && r.dados);
  if (!valido) throw new Error('Este arquivo não é uma cópia do Na Moral.');
  await apagarTudo();
  const banco = await abrir();
  try {
    const tx = banco.transaction(['meta', 'registros'], 'readwrite');
    tx.objectStore('meta').put({ sal: copia.meta.sal, teste: copia.meta.teste }, 'meta');
    if (copia.config?.iv && copia.config?.dados) tx.objectStore('meta').put({ iv: copia.config.iv, dados: copia.config.dados }, 'config');
    for (const r of copia.registros) tx.objectStore('registros').put({ id: r.id, iv: r.iv, dados: r.dados });
    await new Promise((ok, erro) => { tx.oncomplete = ok; tx.onerror = () => erro(tx.error); tx.onabort = () => erro(tx.error); });
  } finally {
    banco.close();
  }
}
