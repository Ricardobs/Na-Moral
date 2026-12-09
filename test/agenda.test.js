// Os horários abaixo são do fuso de São Paulo, como a pessoa os vê na agenda.
process.env.TZ = 'America/Sao_Paulo';

import test from 'node:test';
import assert from 'node:assert/strict';
import { analisar, expedienteValido, EXPEDIENTE_PADRAO, lerCompromissos, textoDoResumo } from '../public/agenda.js';

const FUSO = `BEGIN:VTIMEZONE
TZID:America/Sao_Paulo
BEGIN:STANDARD
DTSTART:19700101T000000
TZOFFSETFROM:-0300
TZOFFSETTO:-0300
TZNAME:-03
END:STANDARD
END:VTIMEZONE`;

const evento = (uid, linhas) => `BEGIN:VEVENT\nUID:${uid}\n${linhas}\nEND:VEVENT`;
const AGENDA = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//teste//
${FUSO}
${evento('semanal', `DTSTART;TZID=America/Sao_Paulo:20261207T090000
DTEND;TZID=America/Sao_Paulo:20261207T100000
RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3
EXDATE;TZID=America/Sao_Paulo:20261214T090000
SUMMARY:Reunião semanal`)}
${evento('noite', `DTSTART;TZID=America/Sao_Paulo:20261208T193000
DTEND;TZID=America/Sao_Paulo:20261208T210000
SUMMARY:Reunião tarde`)}
${evento('almoco', `DTSTART;TZID=America/Sao_Paulo:20261209T120000
DTEND;TZID=America/Sao_Paulo:20261209T130000
SUMMARY:Almoço de trabalho`)}
${evento('quarta-noite', `DTSTART:20261210T000000Z
DTEND:20261210T010000Z
SUMMARY:Fechamento (UTC, é 21h de quarta em SP)`)}
${evento('quinta-cedo', `DTSTART;TZID=America/Sao_Paulo:20261210T070000
DTEND;TZID=America/Sao_Paulo:20261210T080000
SUMMARY:Alinhamento cedo`)}
${evento('sabado', `DTSTART;TZID=America/Sao_Paulo:20261212T100000
DTEND;TZID=America/Sao_Paulo:20261212T113000
SUMMARY:Plantão`)}
${evento('dia-inteiro', `DTSTART;VALUE=DATE:20261211
DTEND;VALUE=DATE:20261212
SUMMARY:Feriado interno`)}
${evento('cancelado', `DTSTART;TZID=America/Sao_Paulo:20261211T200000
DTEND;TZID=America/Sao_Paulo:20261211T210000
STATUS:CANCELLED
SUMMARY:Cancelada`)}
${evento('livre', `DTSTART;TZID=America/Sao_Paulo:20261211T220000
DTEND;TZID=America/Sao_Paulo:20261211T230000
TRANSP:TRANSPARENT
SUMMARY:Lembrete`)}
END:VCALENDAR`;

const de = new Date(2026, 11, 1);
const ate = new Date(2026, 11, 31, 23, 59);

test('agenda: expande repetições, respeita exceções e ignora o que não conta', () => {
  const { compromissos, ignorados } = lerCompromissos([AGENDA], de, ate);
  // semanal: 3 segundas (07, 14, 21) menos a exceção do dia 14 = 2; mais 5 avulsos.
  assert.equal(compromissos.length, 2 + 5);
  assert.equal(ignorados, 3); // dia inteiro, cancelado e "livre"
  assert.ok(!compromissos.some((c) => c.inicio.getDate() === 14 && c.inicio.getHours() === 9));
});

test('agenda: converte horários UTC para o fuso do aparelho', () => {
  const { compromissos } = lerCompromissos([AGENDA], de, ate);
  const fechamento = compromissos.find((c) => c.inicio.getDate() === 9 && c.inicio.getHours() === 21);
  assert.ok(fechamento, 'o evento em UTC deve cair às 21h de quarta (dia 9)');
});

test('agenda: aponta horas fora do expediente, folgas, almoço e descanso curto', () => {
  const { compromissos } = lerCompromissos([AGENDA], de, ate);
  const { resumo, dias } = analisar(compromissos, EXPEDIENTE_PADRAO);
  const por = Object.fromEntries(dias.map((d) => [d.chave, d]));

  assert.match(por['2026-12-08'].motivos.join(), /Depois do expediente: 1h30 \(termina às 21:00\)/);
  assert.match(por['2026-12-09'].motivos.join(), /Almoço ocupado: 1h/);
  assert.match(por['2026-12-10'].motivos.join(), /Antes do expediente: 1h/);
  assert.match(por['2026-12-12'].motivos.join(), /Dia de folga: 1h30/);
  assert.ok(!por['2026-12-07'], 'a reunião das 9h é dentro do expediente');

  // quarta termina 22h (21h–22h) e quinta começa 7h: 9h de descanso.
  assert.match(por['2026-12-09'].motivos.join(), /Descanso curto: 9h/);
  assert.equal(resumo.diasDeFolga, 1);
  assert.equal(resumo.diasSemAlmoco, 1);
  assert.equal(resumo.diasDescansoCurto, 1);
});

test('agenda: compromisso que passa da meia-noite conta nos dois dias', () => {
  const noite = `BEGIN:VCALENDAR\nVERSION:2.0\n${evento('virada', 'DTSTART:20261209T230000\nDTEND:20261210T010000')}\nEND:VCALENDAR`;
  const { compromissos } = lerCompromissos([noite], de, ate);
  const { dias } = analisar(compromissos, EXPEDIENTE_PADRAO);
  assert.deepEqual(dias.map((d) => d.chave), ['2026-12-09', '2026-12-10']);
});

test('agenda: valida o expediente e recusa arquivo que não é agenda', () => {
  assert.ok(expedienteValido(EXPEDIENTE_PADRAO));
  assert.ok(!expedienteValido({ ...EXPEDIENTE_PADRAO, fim: '08:00' }));
  assert.ok(!expedienteValido({ ...EXPEDIENTE_PADRAO, dias: [] }));
  assert.ok(!expedienteValido({ ...EXPEDIENTE_PADRAO, almocoFim: '19:00' }));
  assert.throws(() => lerCompromissos(['isto não é uma agenda'], de, ate), /agenda/);
});

test('agenda: o texto do resumo cabe em um registro do diário', () => {
  const { compromissos } = lerCompromissos([AGENDA], de, ate);
  const texto = textoDoResumo(analisar(compromissos, EXPEDIENTE_PADRAO), '2026-12-01', '2026-12-31');
  assert.ok(texto.length <= 4000);
  assert.match(texto, /não as horas realmente trabalhadas/);
  const muitos = { resumo: analisar([], EXPEDIENTE_PADRAO).resumo, dias: Array.from({ length: 300 }, (_, i) => ({ chave: `2026-01-${String(i % 28 + 1).padStart(2, '0')}`, semana: 'segunda-feira', motivos: ['Depois do expediente: 2h (termina às 20:00)'], fora: 120 })) };
  const longo = textoDoResumo(muitos, '2026-01-01', '2026-12-31');
  assert.ok(longo.length <= 4000);
  assert.match(longo, /e mais \d+ dias/);
});
