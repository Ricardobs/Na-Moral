import { existsSync } from 'node:fs';
import { criarServidor } from './servidor.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const { GROQ_API_KEY, GROQ_MODEL, PORT, TRUST_PROXY } = process.env;
const porta = Number(PORT) || 3000;

criarServidor({
  chave: GROQ_API_KEY,
  modelo: GROQ_MODEL || undefined,
  confiarNoProxy: TRUST_PROXY === '1',
}).listen(porta, () => {
  console.log(`Na Moral em http://localhost:${porta} (${GROQ_API_KEY ? 'IA disponível' : 'só roteiro guiado, sem GROQ_API_KEY'})`);
});
