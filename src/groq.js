import { PROMPT } from './conteudo.js';

const URL_PADRAO = 'https://api.groq.com/openai/v1/chat/completions';

// Remove identificadores comuns antes de o texto sair do servidor.
// Nomes próprios não são detectados; a tela avisa para não escrevê-los.
export const mascarar = (texto) =>
  texto
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail]')
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, '[CNPJ]')
    .replace(/\b\d{3}\.\d{3}\.\d{3}-?\d{2}\b|\b\d{9}-\d{2}\b/g, '[CPF]')
    .replace(/(?:\+?55\s?)?(?:\(\d{2}\)|\b\d{2})\s?9?\d{4}[-\s]?\d{4}\b/g, '[telefone]')
    .replace(/\b\d{11}\b/g, '[CPF]');

export async function perguntarGroq(mensagens, { chave, modelo, url = URL_PADRAO, buscar = fetch }) {
  const resposta = await buscar(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: modelo,
      messages: [
        { role: 'system', content: PROMPT },
        ...mensagens.map((m) => ({ role: m.role, content: mascarar(m.content) })),
      ],
      temperature: 0.4,
      max_completion_tokens: 1200,
      ...(modelo.startsWith('openai/gpt-oss') && { reasoning_effort: 'low' }),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!resposta.ok) throw new Error(`Groq respondeu ${resposta.status}`);
  const escolha = (await resposta.json()).choices?.[0];
  const texto = escolha?.message?.content?.trim();
  if (!texto || escolha.finish_reason === 'length') throw new Error('Groq devolveu resposta vazia ou cortada');
  return texto.replace(/\*\*/g, '');
}
