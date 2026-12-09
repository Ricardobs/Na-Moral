// Criptografia do diário. Roda no navegador (e no Node, nos testes): usa só a
// Web Crypto API, sem bibliotecas. A senha nunca sai do aparelho.

const ITERACOES = 600_000;
const codificador = new TextEncoder();
const decodificador = new TextDecoder();

export const paraBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const deBase64 = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));

export const novoSal = () => paraBase64(crypto.getRandomValues(new Uint8Array(16)));

export async function derivarChave(senha, sal) {
  const base = await crypto.subtle.importKey('raw', codificador.encode(senha), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: deBase64(sal), iterations: ITERACOES, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// Cada item recebe um número aleatório novo (iv). Nunca reutilize um iv com a mesma chave.
export async function cifrar(chave, objeto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, codificador.encode(JSON.stringify(objeto)));
  return { iv: paraBase64(iv), dados: paraBase64(dados) };
}

// Lança erro se a senha estiver errada ou se o item tiver sido alterado.
export async function decifrar(chave, { iv, dados }) {
  const aberto = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deBase64(iv) }, chave, deBase64(dados));
  return JSON.parse(decodificador.decode(aberto));
}
