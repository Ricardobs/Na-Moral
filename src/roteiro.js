import { TEMAS, CRISE, NAO_ENTENDI } from './conteudo.js';

export const normalizar = (texto) =>
  texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// A detecção erra de propósito para o lado do cuidado: mostrar o 188 a quem não
// precisava custa pouco; deixar de mostrar a quem precisava custa muito.
const RISCO_VIDA = [
  /\bsuicid/,
  /\b(me matar|me mato|me matando|tirar (a )?minha (propria )?vida|acabar com (a )?minha vida|dar fim (n|a )?a? ?minha vida)\b/,
  /\b(quero|queria|vou|vontade de|pensando em|penso em|pensei em|preferia|prefiro|melhor) (morrer|sumir do mundo|nao existir|nao acordar)\b/,
  /\b(nao quero|nao queria|nao aguento|cansei de|cansad[ao] de) (mais )?(viver|estar viv[ao]|existir)\b/,
  /\b(me machucar|me cortar|me cortando|me ferir|me enforcar|automutila\w*)\b/,
  /\b(queria|preferia) (estar|ter) (mort[ao]|morrido)\b/,
  /\bnao (vejo|tem|ha) (mais )?(sentido|razao|motivo) (em|para|pra) viver\b/,
];
const VIOLENCIA = [
  /\b(estupr\w*|violentad[ao]|abusou de mim|abusad[ao] sexualmente|me dopou|me dopar\w*)\b/,
  /\b(me (bateu|espancou|agrediu|esfaqueou|enforcou|esgan\w+)|(deu|levei) um (soco|tapa))\b/,
  /\b(me ameacou de morte|ameaca de morte|(vai|quer|disse que vai|ameacou) me matar|com uma (arma|faca))\b/,
  /\bme forcou a (transar|fazer sexo|ter relac\w+)\b/,
];

export function detectarCrise(texto) {
  const t = normalizar(texto);
  // "ele vai me matar" é ameaça de outra pessoa, não ideação.
  const ameacado = /\b(ele|ela|chefe|colega|patrao|gerente)( \w+){0,3} (vai|quer|ameacou) me matar\b/.test(t)
    || /\bameac\w+( \w+)? me matar\b/.test(t);
  const semAmeaca = ameacado ? t.replace(/\bme matar\b/g, '') : t;
  if (RISCO_VIDA.some((r) => r.test(semAmeaca))) return 'vida';
  if (ameacado || VIOLENCIA.some((r) => r.test(t))) return 'violencia';
  return null;
}

export function encontrarTema(texto) {
  const t = ` ${normalizar(texto)} `;
  let melhor = null;
  let maior = 0;
  for (const [id, tema] of Object.entries(TEMAS)) {
    const pontos = tema.termos.reduce((soma, termo) => soma + (t.includes(` ${termo}`) ? termo.length : 0), 0);
    if (pontos > maior) [melhor, maior] = [id, pontos];
  }
  return melhor;
}

const opcoes = (ids) => ids.map((id) => ({ id, titulo: TEMAS[id].titulo }));

const montar = (bloco, origem) => ({
  texto: bloco.texto,
  links: bloco.links,
  opcoes: opcoes(bloco.proximos),
  origem,
});

export const listarTemas = opcoes;
export const responderCrise = (tipo) => montar(CRISE[tipo], 'crise');
export const responderTema = (id) => montar(TEMAS[id], 'roteiro');
export function responderRoteiro(texto) {
  const id = encontrarTema(texto);
  return id ? responderTema(id) : montar(NAO_ENTENDI, 'roteiro');
}
