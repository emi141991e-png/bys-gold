import {zoneQuizzes,zoneReplays,lessonZone} from './zone-lessons.js';
import {normalizeAcademyProfiles, requireIdleAcademy, switchAcademyProfile, createAcademyProfile} from "bys/academy-store.js";
import {SmartBook, compareTradeExits} from "bys/smart-paper.js";
import {AcademyChart} from './zone-chart.js';
import {quizzes as originalQuizzes, replays as originalReplays, frames, price, ohlc, clock, minute, pip, replayDecision} from './zone-data.js';

const quizzes=[...originalQuizzes,...zoneQuizzes],replays=[...originalReplays,...zoneReplays];
const storageKey = 'bys-academy-profiles-v1';
const demo = {
  pipSize:pip, tickSize:0.01, tpPips:20, spread:0, slippage:0, commissionPerLot:0,
  contractSize:100, usdToEur:1, rrFilter:false, trailMode:'CLOSE',
};
const answerLabel = value => value === 'WAIT' ? 'ATTENDERE' : value;
const pips = (trade, end) => ((trade.side === 'BUY' ? 1 : -1) * (end - trade.entry) / pip).toFixed(1);
const choices = [['BUY','BUY'], ['SELL','SELL'], ['WAIT','ATTENDERE']];
const buttons = prefix => choices.map(([value, name]) =>
  '<button type="button" data-'+prefix+'="'+value+'">'+name+'</button>').join('');
const linesFor = pos => !pos ? [] : [
  {id:'entry', label:'Ingresso', value:pos.entry, color:'#a9c8fd'},
  {id:'sl', label:'SL', value:pos.sl, color:'#ff9089'},
  {id:'tp', label:pos.tp === null ? 'TP20 indicativo' : 'TP20',
    value:pos.tp ?? pos.entry + (pos.side === 'BUY' ? 1 : -1) * 20 * pip, color:'#81f3b4'},
].filter(line => Number.isFinite(line.value));

export function mountAcademy(host) {
  let stored;
  try {stored = JSON.parse(localStorage.getItem(storageKey));} catch {}
  let profiles = normalizeAcademyProfiles(stored);
  let lesson, questionIndex, selected, scored, positionIndex, book, decisions, savedTrades;
  let timer = null, reviewed = false, reportIndex = 0;
  let pane = 'quiz';

  host.classList.add('academy-workspace');
  host.innerHTML = `
    <h2>BYS Trading Academy</h2>
    <details class="academy-profiles">
      <summary>Profilo e progressi</summary>
      <div class="smart-toolbar">
        <label>Profilo <select id="academy-profile"></select></label>
        <label>Nuovo profilo <input id="academy-name" maxlength="40"></label>
        <button id="academy-create">Crea profilo</button>
        <button id="academy-export">Esporta progressi</button>
      </div>
      <p id="academy-progress"></p>
    </details>
    <div class="smart-toolbar academy-session">
      <label>Esercizio <select id="academy-exercise">
        <optgroup label="Quiz sul grafico">${quizzes.map(q => '<option value="'+q.id+'">'+q.title+'</option>').join('')}</optgroup>
        <optgroup label="Simulazioni progressive">${replays.map(r => '<option value="'+r.id+'">'+r.title+'</option>').join('')}</optgroup>
      </select></label>
      <button id="academy-start">Ricomincia</button>
    </div>
    <p id="academy-step"></p>
    <h3 id="academy-question" class="academy-question"></h3>
    <div class="smart-charts" id="academy-charts">
      <section><h3 id="academy-main-tf"></h3><div id="academy-chart" class="smart-chart"></div></section>
      <section id="academy-context-pane"><h3>M5 · candele chiuse</h3><div id="academy-context" class="smart-chart"></div></section>
    </div>
    <div id="academy-quiz">
      <p id="academy-selection" aria-live="polite"></p>
      <div class="smart-toolbar" id="academy-answer-actions">${buttons('answer')}</div>
      <div class="smart-toolbar" id="academy-confirm-actions">
        <button id="academy-check">Conferma risposta</button>
        <button id="academy-next-question" hidden>Domanda successiva</button>
      </div>
      <div id="academy-correction" class="academy-coach" aria-live="polite" hidden></div>
      <div id="academy-score" aria-live="polite"></div>
    </div>
    <div id="academy-replay">
      <div class="smart-toolbar" id="academy-replay-actions">
        ${buttons('trade')}
        <button id="academy-next">Una candela</button>
        <button id="academy-play" aria-pressed="false">Avvio automatico</button>
        <label>Velocità <select id="academy-speed"><option value="1">1×</option><option value="2">2×</option><option value="5">5×</option><option value="10">10×</option></select></label>
      </div>
      <div id="academy-entry" class="smart-toolbar">
        <label>Lotto <input id="academy-lot" type="number" min="0.01" max="1" step="0.01" value="0.10"></label>
        <label>Stop iniziale (pip) <input id="academy-initial-sl" type="number" min="1" max="100" step="1" value="20"></label>
        <label>Uscita <select id="academy-mode"><option value="FIXED">TP20 fisso</option><option value="MANUAL">Manuale · TP20 come riferimento</option></select></label>
      </div>
      <div id="academy-manage" class="smart-toolbar" hidden>
        <label>Prezzo SL <input id="academy-stop" type="number" min="0.01" step="0.01"></label>
        <button id="academy-move-stop">Sposta SL</button>
        <label>Trailing <select id="academy-trailing"><option value="FIXED">Fisso</option><option value="STRUCTURE">Strutturale</option><option value="SMART">Smart</option></select></label>
        <button id="academy-toggle-trail" aria-pressed="false">Attiva trailing</button>
        <button id="academy-close">Chiudi posizione</button>
      </div>
      <p id="academy-paper" aria-live="polite"></p>
      <button id="academy-finish">Termina e correggi</button>
      <p>Simulazione con dati sintetici e fill alla chiusura M1 visibile. 1 pip = 0,10 USD di movimento. Costi e spread pari a zero. Il trailing aggiorna lo SL a candela chiusa, con effetto dalla M1 successiva. Se una M1 tocca SL e TP, si applica prima lo SL.</p>
      <div id="academy-report" class="academy-coach" hidden></div>
    </div>
    <p id="academy-status" role="status"></p>`;

  const $ = id => host.querySelector('#academy-' + id);
  const primary = new AcademyChart($('chart'), 'Grafico XAUUSD dell’esercizio');
  const context = new AcademyChart($('context'), 'Grafico XAUUSD M5 sincronizzato');
  const user = () => profiles.users[profiles.active];
  const status = text => {$('status').textContent = text;};
  const actionButtons = kind => host.querySelectorAll('[data-' + kind + ']');

  function save() {
    try {localStorage.setItem(storageKey, JSON.stringify(profiles));}
    catch {status('Memoria del browser indisponibile. Puoi esportare i progressi.');}
    const {attempts, trades} = user();
    const right = attempts.filter(item => item.correct).length;
    $('progress').textContent = attempts.length+' risposte salvate · '+right+' corrette · '+trades.length+' operazioni salvate.';
  }

  function profileOptions() {
    $('profile').replaceChildren(...profiles.users.map((account, i) => new Option(account.name, i)));
    $('profile').value = profiles.active;
    $('speed').value = user().preferences.speed;
    $('trailing').value = user().preferences.trailingStyle;
    save();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    $('play').setAttribute('aria-pressed', 'false');
    $('play').textContent = 'Avvio automatico';
  }

  function begin(id) {
    requireIdleAcademy(book);
    stop();
    lesson = [...quizzes, ...replays].find(item => item.id === id) ?? quizzes[0];
    pane = lesson.questions ? 'quiz' : 'replay';
    $('exercise').value = lesson.id;
    $('quiz').hidden = pane !== 'quiz';
    $('replay').hidden = pane !== 'replay';
    $('context-pane').hidden = pane !== 'replay';
    $('charts').classList.toggle('academy-single-chart', pane === 'quiz');
    questionIndex = 0;
    scored = [];
    selected = null;
    positionIndex = lesson.initial;
    decisions = [];
    savedTrades = 0;
    reviewed = false;
    reportIndex = 0;
    book = null;
    status('');
    if (pane === 'quiz') paintQuiz();
    else {
      $('mode').value = lesson.mode;
      $('initial-sl').value = 20;
      $('report').replaceChildren();
      $('report').hidden = true;
      paintReplay();
    }
  }

  function select(value) {
    selected = value;
    paintQuiz();
  }

  function paintQuiz() {
    const q = lesson.questions[questionIndex], graded = scored[questionIndex];
    const visible = frames(lesson.rows, q.end);
    const rows = q.tf === '5' ? visible.m5 : visible.m1;
    const complete = scored.length === lesson.questions.length;
    $('step').textContent = 'Domanda '+(questionIndex + 1)+' di '+lesson.questions.length;
    $('question').textContent = q.prompt;
    $('main-tf').textContent = 'XAUUSD · M'+q.tf+' · UTC';
    $('answer-actions').hidden = !q.answer;
    for (const button of actionButtons('answer')) {
      button.disabled = !!graded;
      button.setAttribute('aria-pressed', String(button.dataset.answer === selected));
    }
    $('selection').textContent = q.answer ? (selected ? 'Scelta: '+answerLabel(selected) : 'Seleziona una decisione.')
      : (selected ? 'Candela scelta: '+ohlc(selected) : 'Tocca una candela o usa le frecce sulla tastiera.');
    $('check').disabled = !selected;
    $('check').hidden = !!graded;
    $('next-question').hidden = !graded || complete;
    $('correction').hidden = !graded;
    $('correction').replaceChildren();
    $('score').textContent = complete ? 'Punteggio finale '+scored.filter(item => item.correct).length+'/'+scored.length : '';
    primary.update(rows, {
      smartZone:lesson.smartZone?lessonZone(visible.m1,!!graded):null,
      selected:q.answer ? undefined : selected?.time,
      correct:graded ? q.time : undefined,
      level:graded && !lesson.smartZone ? q.level : undefined,
      select:!q.answer && !graded ? select : undefined,
    });
    if (!graded) return;
    const expected = rows.find(row => row.time === q.time);
    addText($('correction'), graded.correct ? 'Risposta corretta.' : 'Risposta da rivedere.');
    if (q.answer) addText($('correction'), 'Tua scelta: '+answerLabel(selected)+' · Decisione corretta: '+answerLabel(q.answer)+'.');
    else addText($('correction'), 'Giallo · Tua candela '+ohlc(selected));
    addText($('correction'), 'Verde · '+(q.answer ? 'Candela di riferimento ' : 'Candela corretta ')+ohlc(expected));
    addText($('correction'), 'Livello '+price(q.level)+'. '+q.reason);
  }

  function addText(parent, text) {
    const p = document.createElement('p');
    p.textContent = text;
    parent.append(p);
    return p;
  }

  function saveAttempt(attempt) {
    user().attempts.push({...attempt, at:Date.now(), exercise:lesson.id});
    user().attempts = user().attempts.slice(-1000);
  }

  function confirm() {
    if (!selected || scored[questionIndex]) return;
    const q = lesson.questions[questionIndex];
    const correct = q.answer ? selected === q.answer : selected.time === q.time;
    const attempt = {kind:q.kind, correct, selectedTime:q.answer ? null : selected.time,
      correctTime:q.time, answer:q.answer ? selected : null, explanation:q.reason};
    scored.push(attempt);
    saveAttempt(attempt);
    save();
    paintQuiz();
    if (!$('next-question').hidden) $('next-question').focus();
  }

  function quote() {
    const row = lesson.rows[positionIndex - 1];
    return {bid:row.close, ask:row.close, timestampMs:row.time + minute};
  }

  function paperBook(mode) {
    return new SmartBook({...demo, operationMode:mode, trailingStyle:$('trailing').value}, user().preferences.capital);
  }

  function persistTrades() {
    if (!book || savedTrades === book.trades.length) return;
    for (const trade of book.trades.slice(savedTrades)) {
      user().trades.push({...trade, source:lesson.title, synthetic:true});
    }
    savedTrades = book.trades.length;
    user().trades = user().trades.slice(-500);
    save();
  }

  function paintReplay() {
    const chart = frames(lesson.rows, positionIndex);
    const pos = book?.position;
    const end = positionIndex >= lesson.rows.length;
    const trade = reviewed ? book?.trades[reportIndex] : null;
    const currentCount = positionIndex - lesson.initial;
    $('step').textContent = 'XAUUSD · dati sintetici · M1 rivelate '+currentCount+(lesson.id === 'replay-04' ? '/20' : '');
    $('question').textContent = reviewed ? 'Correzione del replay' : lesson.title;
    $('main-tf').textContent = 'M1 · '+clock(quote().timestampMs)+' UTC';
    const reference = reviewed && positionIndex >= lesson.ready
      ? [{time:lesson.rows[lesson.ready-1].time, color:'#81f3b4', edge:'top'}] : [];
    const marks = [...reference];
    if (trade) marks.push(
      {time:trade.openedAt - minute, color:'#ffd166', edge:'bottom'},
      {time:trade.closedAt - minute, color:'#f8a6ce', edge:'bottom'},
    );
    const smartZone=lesson.smartZone?lessonZone(chart.m1,true):null;
    primary.update(chart.m1, {
      smartZone,
      window:27, marks, level:reviewed && !lesson.smartZone ? lesson.level : undefined,
      lines:linesFor(pos || trade),
      moveStop:pos && !reviewed ? changeStop : undefined,
    });
    context.update(chart.m5, {smartZone,level:reviewed && !lesson.smartZone ? lesson.level : undefined});
    $('entry').hidden = !!pos || reviewed || end;
    $('manage').hidden = !pos || reviewed;
    $('replay-actions').hidden = reviewed;
    $('finish').hidden = reviewed;
    $('next').disabled = end;
    $('play').disabled = end;
    $('finish').disabled = !!pos;
    for (const button of actionButtons('trade')) button.disabled = !!pos || end;
    $('toggle-trail').setAttribute('aria-pressed', String(!!pos?.trailing));
    $('toggle-trail').textContent = pos?.trailing ? 'Disattiva trailing' : 'Attiva trailing';
    if (pos && document.activeElement !== $('stop')) $('stop').value = price(pos.sl);
    const last = book?.trades.at(-1);
    $('paper').textContent = pos
      ? pos.side+' a '+price(pos.entry)+' · SL iniziale '+price(pos.initialSl)+' · SL '+price(pos.sl)+' · '+(pos.tp === null ? 'TP20 indicativo' : 'TP '+price(pos.tp))+' · '+pips(pos, quote().bid)+' pip'
      : last ? 'Ultima operazione: '+last.reason+' a '+price(last.exit)+' · '+pips(last, last.exit)+' pip'
      : 'Prezzo '+price(quote().bid)+' · nessuna posizione aperta.';
  }

  function step() {
    if (reviewed || positionIndex >= lesson.rows.length) {stop(); return;}
    const before = book?.trades.length ?? 0;
    const row = lesson.rows[positionIndex++];
    book?.onBar(row);
    if ((book?.trades.length ?? 0) > before || positionIndex === lesson.rows.length) stop();
    persistTrades();
    paintReplay();
  }

  function play() {
    if (timer !== null) {stop(); return;}
    if (reviewed || positionIndex >= lesson.rows.length) return;
    timer = setInterval(step, 1000 / Number($('speed').value));
    $('play').setAttribute('aria-pressed', 'true');
    $('play').textContent = 'Pausa';
  }

  function decide(side) {
    if (reviewed || book?.position || positionIndex >= lesson.rows.length) return;
    stop();
    if (side !== 'WAIT') {
      const mode = $('mode').value;
      if (!book) book = paperBook(mode);
      book.c.operationMode = mode;
      book.c.trailingStyle = $('trailing').value;
      const q = quote(), lot = $('lot').valueAsNumber, stopPips = $('initial-sl').valueAsNumber;
      if (!Number.isFinite(stopPips) || stopPips < 1 || stopPips > 100 || !Number.isInteger(stopPips)) {
        throw Error('Indica uno stop iniziale da 1 a 100 pip.');
      }
      if (!Number.isFinite(lot) || lot < 0.01 || lot > 1) throw Error('Indica un lotto da 0,01 a 1.');
      const sign = side === 'BUY' ? 1 : -1;
      book.contextBars = lesson.rows.slice(0, positionIndex);
      book.open(side, q, {lot, sl:Number(price(q.bid - sign * stopPips * pip)),
        tp:mode === 'FIXED' ? Number(price(q.bid + sign * 20 * pip)) : null, dynamic:false});
      decisions.push({side, count:positionIndex, time:q.timestampMs});
      status('Posizione virtuale aperta a '+price(q.bid)+'.');
      paintReplay();
      return;
    }
    decisions.push({side, count:positionIndex, time:quote().timestampMs});
    step();
  }

  function changeStop(value) {
    attempt(() => {
      if (reviewed || !book?.position || !Number.isFinite(value) || value <= 0) throw Error('Indica un prezzo SL valido.');
      stop();
      book.moveStop(value, quote());
      $('stop').value = price(book.position.sl);
      status('Stop aggiornato a '+price(book.position.sl)+'.');
      paintReplay();
    });
  }

  function paintReport() {
    const report = $('report');
    report.hidden = false;
    report.replaceChildren();
    const trades = book?.trades ?? [];
    const good = decisions.filter(d => d.side === replayDecision(lesson, d.count).answer).length;
    addText(report, decisions.length
      ? 'Decisioni coerenti con il setup al momento della scelta: '+good+'/'+decisions.length+'.'
      : 'Nessuna decisione registrata.');
    if (positionIndex >= lesson.ready) {
      addText(report, 'Livello '+price(lesson.level)+' · Retest '+ohlc(lesson.rows[lesson.retest-1]));
      addText(report, 'Verde · Prima reazione valida '+ohlc(lesson.rows[lesson.ready-1]));
    }
    for (const d of decisions) {
      const expected = replayDecision(lesson, d.count);
      addText(report, clock(d.time)+' UTC · '+answerLabel(d.side)+' → '+answerLabel(expected.answer)+'. '+expected.explanation);
    }
    if (!trades.length) return;
    if (trades.length > 1) {
      const label = document.createElement('label');
      label.textContent = 'Operazione sul grafico ';
      const pick = document.createElement('select');
      trades.forEach((t, i) => pick.add(new Option(t.side+' · '+clock(t.openedAt), i)));
      pick.value = reportIndex;
      pick.onchange = () => {reportIndex = Number(pick.value); paintReplay(); paintReport(); report.querySelector('select')?.focus();};
      label.append(pick);
      report.append(label);
    }
    const trade = trades[reportIndex];
    addText(report, 'Giallo · Ingresso '+trade.side+' a '+price(trade.entry)+' alle '+clock(trade.openedAt)+' UTC. Rosa · Uscita '+trade.reason+' a '+price(trade.exit)+' alle '+clock(trade.closedAt)+' UTC. Risultato '+pips(trade, trade.exit)+' pip.');
    addText(report, 'SL iniziale '+price(trade.initialSl)+' · SL finale '+price(trade.sl)+'.');
    const readyAt = lesson.rows[lesson.ready-1].time + minute;
    if (trade.openedAt >= readyAt && trade.side === lesson.side) {
      const first = lesson.rows[lesson.ready-1].close;
      addText(report, 'Prima reazione a '+price(first)+' · ingresso dopo '+((trade.openedAt-readyAt)/minute)+' min.');
    }
    const sign = trade.side === 'BUY' ? 1 : -1;
    const beforeExit = lesson.rows.filter(row => row.time >= trade.openedAt && row.time + minute < trade.closedAt);
    const favorable = Math.max(0, ...beforeExit.map(row => sign * (row.close - trade.entry) / pip));
    if (favorable >= 20 - 1e-8 && sign * (trade.sl - trade.initialSl) < 0.00001) {
      addText(report, 'Prima dell’uscita avevi già visto una chiusura M1 a +'+favorable.toFixed(1)+' pip. Lo SL finale lasciava ancora il rischio iniziale di '+Math.abs(Number(pips(trade, trade.initialSl))).toFixed(1)+' pip.');
    }
    addText(report, 'Confronto a posteriori dallo stesso ingresso, sulle sole candele rivelate. Il punteggio dipende dai dati disponibili quando hai deciso.');
    // A counterfactual starts after the user's closing-price fill, never inside its entry candle.
    const filledAtClose = lesson.rows.slice(0, positionIndex);
    const alternatives = compareTradeExits(trade, filledAtClose, demo).filter(a => a.mode !== 'HYBRID');
    for (const alt of alternatives) addText(report, alt.mode+' · '+(alt.trade
      ? alt.trade.reason+' a '+price(alt.trade.exit)+' · '+pips(trade, alt.trade.exit)+' pip'
      : 'Posizione ancora aperta all’ultima candela visibile'));
  }

  function finish() {
    if (reviewed) return;
    requireIdleAcademy(book);
    stop();
    reviewed = true;
    for (const d of decisions) {
      const expected = replayDecision(lesson, d.count);
      saveAttempt({kind:'FREE', correct:d.side === expected.answer, answer:d.side,
        decisionTime:d.time, explanation:expected.explanation});
    }
    save();
    status('');
    paintReplay();
    paintReport();
  }

  function attempt(fn) {
    try {fn();} catch (error) {status(error.message);}
  }

  $('exercise').onchange = () => {
    const id = $('exercise').value;
    $('exercise').value = lesson.id;
    attempt(() => begin(id));
  };
  $('start').onclick = () => attempt(() => begin(lesson.id));
  $('check').onclick = confirm;
  $('next-question').onclick = () => {
    questionIndex++;
    selected = null;
    paintQuiz();
    if (lesson.questions[questionIndex].answer) actionButtons('answer')[0].focus();
    else primary.canvas.focus();
  };
  for (const button of actionButtons('answer')) button.onclick = () => select(button.dataset.answer);
  for (const button of actionButtons('trade')) button.onclick = () => attempt(() => decide(button.dataset.trade));
  $('next').onclick = () => {stop(); step();};
  $('play').onclick = play;
  $('speed').onchange = () => {
    user().preferences.speed = Number($('speed').value);
    save();
    if (timer !== null) {stop(); play();}
  };
  $('trailing').onchange = () => {
    user().preferences.trailingStyle = $('trailing').value;
    if (book) book.c.trailingStyle = $('trailing').value;
    save();
  };
  $('move-stop').onclick = () => changeStop($('stop').valueAsNumber);
  $('toggle-trail').onclick = () => {
    if (!book?.position || reviewed) return;
    stop();
    book.position.trailing = !book.position.trailing;
    paintReplay();
  };
  $('close').onclick = () => attempt(() => {
    if (!book?.position || reviewed) return;
    stop();
    book.close(quote());
    persistTrades();
    status('Posizione virtuale chiusa.');
    paintReplay();
  });
  $('finish').onclick = () => attempt(finish);
  $('profile').onchange = () => {
    const index = Number($('profile').value);
    $('profile').value = profiles.active;
    attempt(() => {profiles = switchAcademyProfile(profiles, index, book); profileOptions(); begin(lesson.id);});
  };
  $('create').onclick = () => attempt(() => {
    profiles = createAcademyProfile(profiles, $('name').value, book);
    $('name').value = '';
    profileOptions();
    begin(lesson.id);
  });
  $('export').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(user(), null, 2)], {type:'application/json'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bys-academy-progressi.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const visibility = new MutationObserver(() => {if (host.hidden) stop();});
  visibility.observe(host, {attributes:true, attributeFilter:['hidden']});
  profileOptions();
  return {
    show() {
      if (!lesson) begin(quizzes[0].id);
      else if (pane === 'quiz') paintQuiz();
      else paintReplay();
    },
    destroy() {stop(); visibility.disconnect(); primary.destroy(); context.destroy();},
  };
}
