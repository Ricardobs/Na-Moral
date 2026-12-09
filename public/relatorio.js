// Funções puras do diário (sem tela), para poderem ser testadas.

export const TIPOS = {
  moral: 'Assédio moral',
  sexual: 'Assédio sexual',
  discriminacao: 'Discriminação',
  horario: 'Horário, jornada ou intervalo',
  outro: 'Outro',
};

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

// "quando" vem como "2026-12-09T14:30" (campo datetime-local). Não usamos fuso:
// a data é a que a pessoa viveu, do jeito que ela digitou.
export function formatarQuando(quando) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(quando ?? '');
  if (!m) return 'Data não informada';
  const [, ano, mes, dia, hora, minuto] = m;
  const semana = DIAS[new Date(Number(ano), Number(mes) - 1, Number(dia)).getDay()];
  return `${dia}/${mes}/${ano}${hora ? `, ${hora}h${minuto}` : ''} (${semana})`;
}

// Do mais antigo para o mais novo, como uma linha do tempo. Sem data vão para o fim.
export const ordenarPorData = (registros) =>
  [...registros].sort((a, b) => (a.quando || '9999').localeCompare(b.quando || '9999') || a.criadoEm - b.criadoEm);

export function limparRegistro(entrada) {
  const texto = (v, max) => String(v ?? '').trim().slice(0, max);
  return {
    quando: texto(entrada.quando, 16),
    tipo: Object.hasOwn(TIPOS, entrada.tipo) ? entrada.tipo : 'outro',
    local: texto(entrada.local, 200),
    aconteceu: texto(entrada.aconteceu, 4000),
    quem: texto(entrada.quem, 500),
    testemunhas: texto(entrada.testemunhas, 500),
    provas: texto(entrada.provas, 1000),
    senti: texto(entrada.senti, 1000),
  };
}
