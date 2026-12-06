import {zoneDecision} from './zone-lessons.js';
import {aggregateM5} from "bys/smart-engine.js";

export const minute = 60_000;
export const pip = 0.1;
const start = Date.UTC(2026, 0, 5, 9);
const level = 3807.40;
const round = value => Math.round(value * 100) / 100;
export const price = value => value.toFixed(2);
export const clock = time => new Date(time).toISOString().slice(11, 16);

function bar(time, open, high, low, close) {
  return {time, open, high, low, close};
}

function mirror(rows) {
  const reflect = value => round(2 * level - value);
  return rows.map(b => bar(b.time, reflect(b.open), reflect(b.low), reflect(b.high), reflect(b.close)));
}

const structure = [
  [3805,3805.80,3804.75,3805.55], [3805.55,3806.70,3805.25,3806.35],
  [3806.35,3807.40,3806.10,3806.70], [3806.70,3806.90,3804.90,3805.10],
  [3805.10,3805.40,3803.80,3804.20], [3804.20,3806.10,3804.00,3805.90],
  [3805.90,3807.65,3805.70,3806.95], [3806.95,3807.22,3806.35,3806.60],
  [3806.60,3808.25,3806.54,3808.05],
];

const prefix = structure.flatMap(([open, high, low, close], group) => {
  const path = [open, low, high, round((high + close) / 2), round((high + close * 3) / 4), close];
  return path.slice(1).map((value, i) =>
    bar(start + (group * 5 + i) * minute, path[i], Math.max(path[i], value), Math.min(path[i], value), value));
});

function continuation(previous, values) {
  return values.map(([high, low, close], i) =>
    bar(start + (prefix.length + i) * minute, i ? values[i - 1][2] : previous, high, low, close));
}

const buy = [...prefix, ...continuation(3808.05, [
  [3808.15,3807.40,3807.57], [3808.15,3807.51,3808.03], [3808.47,3807.98,3808.33],
  [3808.41,3807.75,3807.85], [3807.92,3806.85,3807.01], [3807.20,3806.60,3806.92],
  [3807.05,3806.38,3806.80], [3807.70,3806.55,3807.45], [3808.03,3807.33,3807.75],
  [3808.18,3807.62,3808.07],
])];

function questions(side) {
  const buy = side === 'BUY';
  const pivot = buy ? 'massimo' : 'minimo';
  const opposite = buy ? 'minimo' : 'massimo';
  const outside = buy ? 'sopra' : 'sotto';
  const inside = buy ? 'sotto' : 'sopra';
  const action = 'Alla chiusura dell’ultima M1, scegli BUY, SELL o ATTENDERE.';
  return [
    [buy?'PIVOT_HIGH':'PIVOT_LOW','5',2,25,level,'Seleziona il primo swing '+pivot+' confermato.',
      'Due M5 a sinistra e due a destra hanno estremi meno pronunciati.'],
    [buy?'PIVOT_LOW':'PIVOT_HIGH','5',4,35,buy?3803.8:3811,'Seleziona il primo swing '+opposite+' confermato.',
      'L’estremo dello swing è confermato alla chiusura della seconda M5 a destra.'],
    ['FALSE_BREAK','5',6,35,level,'Quale M5 tenta di rompere lo swing '+pivot+' con la sola ombra?',
      'L’ombra passa '+outside+' il livello e la chiusura torna '+inside+'. La struttura resta intatta.'],
    ['BREAK','5',8,45,level,'Quale M5 conferma per prima la rottura dello swing '+pivot+'?',
      'Il corpo attraversa il livello e chiude '+outside+'. Da questa chiusura M5 si cerca il retest.'],
    ['RETEST','1',45,46,level,'Seleziona la prima M1 che ritesta il livello dopo la rottura M5.',
      'L’ombra tocca il livello rotto e la chiusura resta '+outside+'. Serve una M1 successiva per la reazione.'],
    ['ACTION','1',45,46,level,action,'Rottura e retest sono visibili. La candela di reazione deve ancora chiudere.','WAIT'],
    ['READY','1',46,48,level,'Seleziona la prima M1 di reazione valida dopo il retest.',
      'La M1 successiva al retest chiude in direzione '+side+', oltre il livello e oltre la chiusura del retest.'],
    ['ACTION','1',46,48,level,action,
      'Rottura M5, retest e reazione M1 sono confermati. L’ultima chiusura è ancora vicina alla prima reazione.',side],
    ['INVALIDATED','1',49,50,level,'Quale M1 invalida per prima il setup?',
      'La M1 chiude chiaramente '+inside+' il livello ritestato. L’invalidazione annulla il setup precedente.'],
    ['ACTION','1',49,50,level,action,'Il setup precedente è invalidato. Mancano le tre conferme per il verso opposto.','WAIT'],
  ].map(([kind, tf, at, end, level, prompt, reason, answer]) =>
    ({kind, tf, end, level, prompt, reason, answer, time:start + at * minute * Number(tf)}));
}

export const quizzes = [
  {id:'structure-1', title:'Struttura BUY', rows:buy, questions:questions('BUY')},
  {id:'structure-2', title:'Struttura SELL', rows:mirror(buy), questions:questions('SELL')},
];

export function frames(rows, count) {
  const m1 = rows.slice(0, count);
  return {m1, m5:aggregateM5(m1)};
}

// The simulator preserves the documented Test 04 prices. Other OHLC values are synthetic.
const advanced = [...mirror(prefix), ...continuation(3806.75, [
  [3807.09,3806.42,3806.81], [3807.22,3806.68,3807.12], [3807.40,3806.90,3807.02],
  [3807.14,3806.04,3806.20], [3806.30,3804.95,3805.15], [3805.25,3803.85,3804.00],
  [3804.48,3803.10,3803.42], [3804.18,3802.30,3802.66], [3802.92,3801.61,3801.80],
  [3802.29,3801.21,3801.56], [3801.68,3800.75,3800.90], [3801.11,3799.43,3799.70],
  [3800.04,3799.08,3799.26], [3799.48,3798.61,3798.80], [3800.62,3798.64,3800.36],
  [3801.54,3800.25,3801.23], [3801.38,3799.92,3800.19], [3800.36,3798.49,3798.70],
  [3799.06,3797.55,3797.88], [3798.23,3797.26,3797.62],
])];

const risingReplay = [...prefix, ...continuation(3808.05, [
  [3808.18,3807.78,3808.06], [3808.10,3807.40,3807.63], [3808.20,3807.53,3808.12],
  [3809.24,3808.03,3809.05], [3810.40,3808.97,3810.26], [3810.65,3810.03,3810.54],
  [3810.73,3809.78,3809.86], [3810.12,3809.31,3809.58], [3810.20,3809.44,3810.08],
  [3810.49,3809.87,3810.41],
])];
const failedReplay = [...prefix, ...continuation(3808.05, [
  [3808.20,3807.65,3807.91], [3808.08,3807.52,3807.68], [3807.86,3807.40,3807.59],
  [3807.98,3807.49,3807.89], [3807.95,3807.62,3807.78], [3807.89,3806.90,3807.05],
  [3807.11,3805.41,3805.60], [3805.85,3805.01,3805.52], [3806.23,3805.24,3806.10],
  [3806.59,3805.93,3806.44],
])];

export const replays = [
  {id:'replay-1', title:'Replay 01 · Struttura', rows:risingReplay, initial:45,
    side:'BUY', level, retest:47, ready:48, invalid:null, mode:'FIXED'},
  {id:'replay-2', title:'Replay 02 · Gestione', rows:mirror(failedReplay), initial:45,
    side:'SELL', level, retest:48, ready:49, invalid:51, mode:'FIXED'},
  {id:'replay-04', title:'SMART SCALPING PRO 04', rows:advanced, initial:45,
    side:'SELL', level, retest:48, ready:49, invalid:null, mode:'MANUAL'},
];

export function replayDecision(scenario, count) {
  if(scenario.smartZone)return zoneDecision(scenario,count);
  if (scenario.invalid !== null && count >= scenario.invalid) {
    return {answer:'WAIT', explanation:'Setup invalidato dalla chiusura M1 oltre il livello.'};
  }
  if (count < scenario.retest) return {answer:'WAIT', explanation:'Il retest M1 deve ancora avvenire.'};
  if (count < scenario.ready) return {answer:'WAIT', explanation:'Il retest è visibile. Manca la reazione M1 chiusa.'};
  const reference = scenario.rows[scenario.ready - 1].close;
  const current = scenario.rows[count - 1].close;
  if (count > scenario.ready + 2 || Math.abs(current - reference) > 0.8 + 1e-8) {
    return {answer:'WAIT', explanation:'La prima reazione è passata e l’ingresso è fuori dalla finestra del test.'};
  }
  return {answer:scenario.side, explanation:'Rottura M5, retest e reazione M1 sono già confermati.'};
}

export function ohlc(row) {
  return row ? clock(row.time)+' UTC · O '+price(row.open)+' · H '+price(row.high)+' · L '+price(row.low)+' · C '+price(row.close) : '—';
}
