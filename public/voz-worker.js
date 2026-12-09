// Roda o Whisper num processo à parte, para a tela não travar enquanto transcreve.
// Tudo vem do próprio servidor (/voz/): nenhuma chamada a serviços externos, e o
// áudio nunca sai do aparelho. Os arquivos são baixados com `npm run voz`.

import { env, pipeline } from '/voz/transformers.min.js';

env.allowRemoteModels = false;
env.allowLocalModels = true;
// Carrega o motor direto do servidor, sem copiá-lo para um blob: assim a política de
// segurança do site não precisa liberar scripts blob:.
env.useWasmCache = false;
env.localModelPath = '/voz/modelos/';
env.backends.onnx.wasm.wasmPaths = { mjs: '/voz/ort-wasm-simd-threaded.asyncify.mjs', wasm: '/voz/ort-wasm-simd-threaded.asyncify.wasm' };
// Sem threads: não exige cabeçalhos especiais do servidor e funciona em qualquer navegador.
env.backends.onnx.wasm.numThreads = 1;

let transcritor = null;

async function carregar() {
  transcritor ??= pipeline('automatic-speech-recognition', 'onnx-community/whisper-base', {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p) => postMessage({ tipo: 'progresso', arquivo: p.file, carregado: p.loaded, total: p.total, status: p.status }),
  });
  try {
    await transcritor;
  } catch (erro) {
    transcritor = null;
    throw erro;
  }
}

addEventListener('message', async ({ data }) => {
  try {
    await carregar();
    if (data.tipo === 'carregar') return postMessage({ tipo: 'pronto' });
    const saida = await (await transcritor)(data.audio, {
      language: 'portuguese', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5,
    });
    postMessage({ tipo: 'texto', id: data.id, texto: String(saida.text ?? '').trim() });
  } catch (erro) {
    postMessage({ tipo: 'erro', id: data.id, mensagem: String(erro?.message ?? erro) });
  }
});
