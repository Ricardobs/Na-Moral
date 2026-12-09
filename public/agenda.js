// Leitura de agendas (.ics) e cálculo de horas fora do expediente.
// Tudo roda no navegador: o arquivo nunca é enviado. O resultado mostra o que estava
// MARCADO na agenda, não as horas realmente trabalhadas: é um indício, não uma prova.

import ICAL from './vendor/ical/ical.min.js';

const MAX_OCORRENCIAS = 20_000;
export const DESCANSO_MINIMO = 11 * 60; // CLT, art. 66: 11 horas entre duas jornadas

export const EXPEDIENTE_PADRAO = { dias: [1, 2, 3, 4, 5], inicio: '09:00', fim: '18:00', almocoInicio: '12:00', almocoFim: '13:00' };

const NOMES_DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

const doisDigitos = (n) => String(n).padStart(2, '0');
export const chaveDoDia = (d) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
const minutosDoDia = (d) => d.getHours() * 60 + d.getMinutes();
export const paraMinutos = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
export const hhmm = (minutos) => `${doisDigitos(Math.floor(minutos / 60))}:${doisDigitos(minutos % 60)}`;
export function duracao(minutos) {
  const m = Math.round(minutos);
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? doisDigitos(m % 60) : ''}` : `${m} min`;
}

export function expedienteValido(e) {
  const t = [e?.inicio, e?.fim, e?.almocoInicio, e?.almocoFim].map(paraMinutos);
  return Array.isArray(e?.dias) && e.dias.length > 0 && e.dias.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    && t.every(Number.isFinite) && t[0] < t[1] && t[2] <= t[3] && t[0] <= t[2] && t[3] <= t[1];
}

// Lê um ou mais textos .ics e devolve os compromissos que acontecem entre `de` e `ate`
// (objetos Date), já com as repetições ("toda segunda") expandidas. Não guarda títulos.
export function lerCompromissos(textos, de, ate) {
  const compromissos = [];
  let ignorados = 0;
  for (const texto of textos) {
    let raiz;
    try {
      raiz = new ICAL.Component(ICAL.parse(texto));
    } catch {
      throw new Error('Um dos arquivos não parece ser uma agenda (.ics).');
    }
    ICAL.TimezoneService.reset();
    for (const tz of raiz.getAllSubcomponents('vtimezone')) {
      try { ICAL.TimezoneService.register(new ICAL.Timezone(tz)); } catch { /* usa o fuso do aparelho */ }
    }
    // Repetições e suas exceções compartilham o mesmo UID.
    const porUid = new Map();
    for (const comp of raiz.getAllSubcomponents('vevent')) {
      const uid = comp.getFirstPropertyValue('uid') ?? Math.random().toString(36);
      porUid.set(uid, [...(porUid.get(uid) ?? []), comp]);
    }
    for (const comps of porUid.values()) {
      try {
        const mestre = comps.find((c) => !c.hasProperty('recurrence-id')) ?? comps[0];
        const evento = new ICAL.Event(mestre);
        for (const c of comps) if (c !== mestre && c.hasProperty('recurrence-id')) evento.relateException(c);
        const ocorrencias = [];
        if (evento.isRecurring()) {
          const it = evento.iterator();
          for (let n = 0, prox = it.next(); prox && n < MAX_OCORRENCIAS; n++, prox = it.next()) {
            if (prox.toJSDate() > ate) break;
            const det = evento.getOccurrenceDetails(prox);
            ocorrencias.push({ inicio: det.startDate, fim: det.endDate, item: det.item });
          }
        } else {
          ocorrencias.push({ inicio: evento.startDate, fim: evento.endDate, item: evento });
        }
        for (const o of ocorrencias) {
          const status = String(o.item.component.getFirstPropertyValue('status') ?? '').toUpperCase();
          const transp = String(o.item.component.getFirstPropertyValue('transp') ?? '').toUpperCase();
          if (o.inicio.isDate || status === 'CANCELLED' || transp === 'TRANSPARENT') { ignorados++; continue; }
          const inicio = o.inicio.toJSDate();
          const fim = o.fim.toJSDate();
          if (!(fim > inicio) || fim < de || inicio > ate) continue;
          compromissos.push({ inicio, fim });
        }
      } catch { ignorados++; }
    }
  }
  return { compromissos, ignorados };
}

// Divide cada compromisso por dia (um que passa da meia-noite vira dois) e junta os que se sobrepõem.
function agruparPorDia(compromissos) {
  const dias = new Map();
  for (const { inicio, fim } of compromissos) {
    for (let cursor = new Date(inicio); cursor < fim;) {
      const proximaMeiaNoite = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
      const parteFim = fim < proximaMeiaNoite ? fim : proximaMeiaNoite;
      const chave = chaveDoDia(cursor);
      const faixa = [minutosDoDia(cursor), parteFim === proximaMeiaNoite ? 1440 : minutosDoDia(parteFim)];
      dias.set(chave, [...(dias.get(chave) ?? []), faixa]);
      cursor = proximaMeiaNoite;
    }
  }
  for (const [chave, faixas] of dias) {
    const unidas = [];
    for (const f of faixas.sort((a, b) => a[0] - b[0])) {
      const ultima = unidas.at(-1);
      if (ultima && f[0] <= ultima[1]) ultima[1] = Math.max(ultima[1], f[1]);
      else unidas.push([...f]);
    }
    dias.set(chave, unidas);
  }
  return dias;
}

const sobreposicao = (faixas, a, b) => faixas.reduce((s, [x, y]) => s + Math.max(0, Math.min(y, b) - Math.max(x, a)), 0);

export function analisar(compromissos, expediente) {
  const inicio = paraMinutos(expediente.inicio);
  const fim = paraMinutos(expediente.fim);
  const almocoI = paraMinutos(expediente.almocoInicio);
  const almocoF = paraMinutos(expediente.almocoFim);
  const dias = agruparPorDia(compromissos);
  const chaves = [...dias.keys()].sort();
  const lista = [];
  const resumo = { diasComCompromisso: chaves.length, diasForaDoExpediente: 0, diasDeFolga: 0, diasSemAlmoco: 0, diasDescansoCurto: 0, minutosFora: 0, maiorDia: null };

  for (const chave of chaves) {
    const faixas = dias.get(chave);
    const [ano, mes, dia] = chave.split('-').map(Number);
    const semana = new Date(ano, mes - 1, dia).getDay();
    const trabalha = expediente.dias.includes(semana);
    const total = sobreposicao(faixas, 0, 1440);
    const motivos = [];
    let fora = 0;

    if (!trabalha) {
      fora = total;
      motivos.push(`Dia de folga: ${duracao(total)} de compromissos (${faixas.map(([a, b]) => `${hhmm(a)}–${hhmm(b === 1440 ? 1439 : b)}`).join(', ')})`);
      resumo.diasDeFolga++;
    } else {
      const antes = sobreposicao(faixas, 0, inicio);
      const depois = sobreposicao(faixas, fim, 1440);
      const almoco = sobreposicao(faixas, almocoI, almocoF);
      fora = antes + depois;
      if (antes) motivos.push(`Antes do expediente: ${duracao(antes)} (começa às ${hhmm(faixas[0][0])})`);
      if (depois) motivos.push(`Depois do expediente: ${duracao(depois)} (termina às ${hhmm(Math.min(faixas.at(-1)[1], 1439))})`);
      if (antes || depois) resumo.diasForaDoExpediente++;
      // Só conta como "sem almoço" se mais da metade do intervalo estava ocupada.
      if (almocoF > almocoI && almoco * 2 > almocoF - almocoI) {
        motivos.push(`Almoço ocupado: ${duracao(almoco)} dos ${duracao(almocoF - almocoI)} de intervalo`);
        resumo.diasSemAlmoco++;
      }
    }

    // Descanso até o primeiro compromisso do dia seguinte (só dias seguidos no calendário).
    const [a2, m2, d2] = chave.split('-').map(Number);
    const seguinte = chaveDoDia(new Date(a2, m2 - 1, d2 + 1));
    if (dias.has(seguinte)) {
      const descanso = 1440 - faixas.at(-1)[1] + dias.get(seguinte)[0][0];
      if (descanso < DESCANSO_MINIMO) {
        motivos.push(`Descanso curto: ${duracao(descanso)} entre o último compromisso e o primeiro do dia seguinte (o mínimo costuma ser 11h)`);
        resumo.diasDescansoCurto++;
      }
    }

    resumo.minutosFora += fora;
    const duracaoDoDia = faixas.at(-1)[1] - faixas[0][0];
    if (!resumo.maiorDia || duracaoDoDia > resumo.maiorDia.minutos) resumo.maiorDia = { chave, minutos: duracaoDoDia, de: faixas[0][0], ate: faixas.at(-1)[1] };
    if (motivos.length) lista.push({ chave, semana: NOMES_DIAS[semana], motivos, fora });
  }
  return { resumo, dias: lista };
}

export const dataBr = (chave) => chave.split('-').reverse().join('/');

// Texto para guardar no diário (cabe no limite de um registro).
export function textoDoResumo({ resumo, dias }, de, ate, limite = 3800) {
  const cabecalho = `Resumo da agenda de ${dataBr(de)} a ${dataBr(ate)}. Mostra compromissos marcados, não as horas realmente trabalhadas. ${resumo.diasComCompromisso} dia(s) com compromissos: ${resumo.diasForaDoExpediente} fora do expediente, ${resumo.diasDeFolga} em dia de folga, ${resumo.diasSemAlmoco} com o almoço ocupado, ${resumo.diasDescansoCurto} com descanso curto. Total fora do expediente: ${duracao(resumo.minutosFora)}.`;
  let texto = cabecalho;
  let incluidos = 0;
  for (const d of dias) {
    const bloco = `\n\n${dataBr(d.chave)} (${d.semana})\n- ${d.motivos.join('\n- ')}`;
    if ((texto + bloco).length > limite - 60) break;
    texto += bloco;
    incluidos++;
  }
  if (incluidos < dias.length) texto += `\n\n… e mais ${dias.length - incluidos} dias (veja a agenda original).`;
  return texto;
}
