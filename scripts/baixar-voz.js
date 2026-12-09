// Baixa para public/voz/ tudo o que o ditado por voz precisa: a biblioteca
// Transformers.js, o motor WebAssembly e o modelo Whisper. Depois disso o
// áudio é transcrito no navegador da pessoa, sem chamar nenhum serviço externo.
// Uso: npm run voz   (roda uma vez; pode repetir, o que já existe é conferido)

import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const PASTA = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'voz');
const TRANSFORMERS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist';
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist';
const MODELO = 'https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c';
const DESTINO_MODELO = 'modelos/onnx-community/whisper-base';

// sha256 é conferido quando preenchido: protege contra arquivo trocado no caminho.
const ARQUIVOS = [
  [`${TRANSFORMERS}/transformers.min.js`, 'transformers.min.js'],
  [`${ORT}/ort-wasm-simd-threaded.asyncify.mjs`, 'ort-wasm-simd-threaded.asyncify.mjs'],
  [`${ORT}/ort-wasm-simd-threaded.asyncify.wasm`, 'ort-wasm-simd-threaded.asyncify.wasm'],
  ...['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
    'special_tokens_map.json', 'added_tokens.json', 'vocab.json', 'merges.txt', 'normalizer.json',
    'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']
    .map((f) => [`${MODELO}/${f}`, `${DESTINO_MODELO}/${f}`]),
];

const HASHES = {
  'transformers.min.js': '8b5a3171f8876bab2b1820a7d65eb87628e3d30bb5ea85b9dd398e76eb34decb',
  'ort-wasm-simd-threaded.asyncify.mjs': '0966b6105cd936744498aa60df7a22cbd47af3374dbc64a9ab561c08a71e3611',
  'ort-wasm-simd-threaded.asyncify.wasm': '49871f5a4409519797e127440868a6d1923339d9185907f301a5b2a1d90af082',
  'modelos/onnx-community/whisper-base/config.json': 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b',
  'modelos/onnx-community/whisper-base/generation_config.json': '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0',
  'modelos/onnx-community/whisper-base/preprocessor_config.json': 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d',
  'modelos/onnx-community/whisper-base/tokenizer.json': '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566',
  'modelos/onnx-community/whisper-base/tokenizer_config.json': '2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573',
  'modelos/onnx-community/whisper-base/special_tokens_map.json': 'e67ae3a0aaa99abcd9f187138e12db1f65c16a14761c50ef10eef2c174a7a691',
  'modelos/onnx-community/whisper-base/added_tokens.json': '9715fd2243b6f06a5858b5e32950d2853f73dd5bc201aafcf76f5082a2d8acd1',
  'modelos/onnx-community/whisper-base/vocab.json': '50d6a919f0a0601d56a04eb583c780d18553aa388254ba3158eb6a00f13e2c1a',
  'modelos/onnx-community/whisper-base/merges.txt': '2df2990a395e35e8dfbc7511e08c12d56018d8d04691e0133e5d63b21e154dc6',
  'modelos/onnx-community/whisper-base/normalizer.json': 'bf1c507dc8724ca9cf9903640dacfb69dae2f00edee4f21ceba106a7392f26dd',
  'modelos/onnx-community/whisper-base/onnx/encoder_model_quantized.onnx': '5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46',
  'modelos/onnx-community/whisper-base/onnx/decoder_model_merged_quantized.onnx': 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b',
};

const hashDe = async (caminho) => createHash('sha256').update(await readFile(caminho)).digest('hex');

async function baixar(url, relativo) {
  const destino = join(PASTA, relativo);
  if (existsSync(destino) && (!HASHES[relativo] || (await hashDe(destino)) === HASHES[relativo])) {
    console.log(`já existe  ${relativo}`);
    return;
  }
  await mkdir(dirname(destino), { recursive: true });
  const resposta = await fetch(url, { redirect: 'follow' });
  if (!resposta.ok) throw new Error(`${url} respondeu ${resposta.status}`);
  const temporario = `${destino}.parte`;
  await pipeline(Readable.fromWeb(resposta.body), createWriteStream(temporario));
  const hash = await hashDe(temporario);
  if (HASHES[relativo] && hash !== HASHES[relativo]) {
    await rm(temporario);
    throw new Error(`${relativo}: o arquivo baixado não confere com o esperado.`);
  }
  await rename(temporario, destino);
  console.log(`baixado    ${relativo}  sha256=${hash}`);
}

for (const [url, relativo] of ARQUIVOS) await baixar(url, relativo);
await writeFile(join(PASTA, 'pronto.json'), JSON.stringify({ modelo: 'onnx-community/whisper-base' }));
console.log('\nPronto. O ditado por voz está disponível.');
