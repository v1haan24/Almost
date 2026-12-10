const $ = id => document.getElementById(id);
let words, dim, vec, index, secrets, secret, scores, sorted, key, mode, state, order;
let kind = 'daily';
let view = 'game';

const ZONES = { 'Correct': 'correct', 'Very hot': 'very-hot', 'Hot': 'hot', 'Warm': 'warm', 'Cold': 'cold' };
let toastTimer;

function setBootProgress(percent) {
  $('boot-percent').textContent = percent + '%';
  $('boot-bar').style.width = percent + '%';
  $('boot-bar-wrap').setAttribute('aria-valuenow', String(percent));
}

function showToast(text, ms = 2600) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

const say = (text, tone = 'info') => {
  $('status').textContent = text;
  $('status').dataset.tone = tone;
  const loading = /^Loading words… (\d+)%$/.exec(text);
  if (loading) setBootProgress(Number(loading[1]));
};

const encode = w => btoa([...w].map(c => String.fromCharCode(c.charCodeAt(0) ^ 42)).join(''))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
function decode(code) {
  try {
    return [...atob(code.replace(/-/g, '+').replace(/_/g, '/'))]
      .map(c => String.fromCharCode(c.charCodeAt(0) ^ 42)).join('');
  } catch { return ''; }
}

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url);
  return res;
}

async function load() {
  const data = await (await get('assets/data/words.json')).json();
  ({ words, dim } = data);
  index = new Map(words.map((w, i) => [w, i]));
  secrets = (await (await get('assets/data/secrets.json')).json()).filter(w => index.has(w));
  const total = words.length * dim;
  const reader = (await get('assets/data/vectors.bin')).body.getReader();
  const bytes = new Uint8Array(total);
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes.set(value, got);
    got += value.length;
    say(`Loading words… ${Math.round(100 * got / total)}%`);
  }
  if (got !== total) throw new Error('vectors.bin size');
  vec = new Int8Array(bytes.buffer);
}

function start() {
  for (const id of ['giveup-ask', 'hint-ask']) if ($(id).open) $(id).close();
  if ($('share-sheet').open) $('share-sheet').close();
  const practice = location.hash.startsWith('#r=');
  const code = /^#[cr]=/.test(location.hash) ? location.hash.slice(3) : '';
  let word = decode(code);
  let note = '';
  kind = 'daily';
  if (code && index.has(word)) {
    mode = practice ? 'Random word' : 'Friend’s challenge';
    key = (practice ? 'wc:r:' : 'wc:c:') + code;
    kind = practice ? 'random' : 'challenge';
  } else {
    if (code) note = 'That challenge link is broken, so here is today’s word. ';
    const asked = Number(/^#d=(\d+)$/.exec(location.hash)?.[1]);
    const past = asked >= 20454 && asked < today();   // a day picked in the calendar
    const day = past ? asked : today();
    const date = new Date(day * 86400000);
    word = secrets[day % secrets.length];
    mode = (past ? 'Word of ' : 'Daily word, ') + date.getUTCDate() + ' ' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[date.getUTCMonth()];
    key = 'wc:daily:' + day;
  }
  secret = index.get(word);
  scores = new Int32Array(words.length);
  for (let i = 0; i < words.length; i++) {
    let sum = 0;
    for (let d = 0; d < dim; d++) sum += vec[i * dim + d] * vec[secret * dim + d];
    scores[i] = sum;
  }
  sorted = Int32Array.from(scores).sort();
  order = [...words.keys()].filter(i => i !== secret).sort((a, b) => scores[b] - scores[a]);
  state = { guesses: [], over: false };
  try { state = JSON.parse(localStorage.getItem(key)) || state; } catch {}

  for (const id of ['guess', 'secret', 'open-link']) {
    $(id).classList.remove('is-invalid');
    $(id).removeAttribute('aria-invalid');
  }
  setNote($('make-note'), '');
  setNote($('open-note'), '');
  $('make-fallback').hidden = true;

  if (state.over) {
    const solved = state.guesses.length > 0 && rank(index.get(state.guesses.at(-1))) === 0;
    say(note + (solved
      ? `Solved in ${plural(state.guesses.length - hintCount(), 'guess', 'guesses')}${hintNote()}.`
      : `The word was “${words[secret]}”.`), solved ? 'win' : 'info');
  } else {
    say(note + 'Make a guess.');
  }
  view = 'game';
  draw();
  showStats();
  paintMode();
  focusGuess();
}

function today() {
  const now = new Date();
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
}

function readStats() {
  try { return JSON.parse(localStorage.getItem('wc:stats')) || { won: 0, total: 0, streak: 0, day: 0 }; }
  catch { return { won: 0, total: 0, streak: 0, day: 0 }; }
}

function statsView() {
  const s = readStats();
  const won = Math.max(0, Number(s.won) || 0);
  const total = Math.max(0, Number(s.total) || 0);
  const played = Math.max(won, s.played == null ? 0 : Number(s.played) || 0);
  const streak = s.day >= today() - 1 ? Math.max(0, Number(s.streak) || 0) : 0;
  const best = Math.max(streak, Number(s.best) || 0, Number(s.streak) || 0);
  return {
    won, total, played, streak, best,
    rate: played ? Math.round(100 * won / played) + '%' : '0%',
    avg: won ? (total / won).toFixed(1) : '—'
  };
}

function showStats() {
  const v = statsView();
  const rows = [
    ['Games played', String(v.played)],
    ['Games won', String(v.won)],
    ['Win rate', v.rate],
    ['Avg guesses', v.avg],
    ['Current streak', String(v.streak)],
    ['Best streak', String(v.best)]
  ];
  $('stats').replaceChildren(...rows.map(([label, value]) => {
    const wrap = document.createElement('div');
    wrap.className = 'stat';
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    wrap.append(dt, dd);
    return wrap;
  }));
}

const isDaily = () => key.startsWith('wc:daily:') && !location.hash.startsWith('#d=');
const hintCount = () => state.guesses.filter(w => state.hints?.includes(w)).length;
const hintNote = () => hintCount() ? ` · ${plural(hintCount(), 'hint', 'hints')}` : '';

function recordWin() {
  if (!isDaily()) return;
  const s = readStats();
  s.won = (Number(s.won) || 0) + 1;
  s.total = (Number(s.total) || 0) + state.guesses.length - hintCount();
  s.played = (s.played == null ? s.won - 1 : Number(s.played) || 0) + 1;
  const day = Number(key.slice(9));
  s.streak = s.day === day - 1 ? (Number(s.streak) || 0) + 1 : 1;
  s.day = day;
  s.best = Math.max(Number(s.best) || 0, Number(s.streak) || 0);
  try { localStorage.setItem('wc:stats', JSON.stringify(s)); } catch {}
  showStats();
}

function recordLoss() {
  if (!isDaily()) return;
  const s = readStats();
  s.played = (s.played == null ? Number(s.won) || 0 : Number(s.played) || 0) + 1;
  s.best = Math.max(Number(s.best) || 0, Number(s.streak) || 0);
  const day = Number(key.slice(9));
  if (!(s.day > day)) {
    s.streak = 0;
    s.day = day;
  }
  try { localStorage.setItem('wc:stats', JSON.stringify(s)); } catch {}
  showStats();
}

function confetti() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#e4453a', '#f08a24', '#e9c229', '#4a90d9', '#2fa866'];
  for (let n = 0; n < 32; n++) {
    const bit = document.createElement('b');
    bit.className = 'confetti';
    bit.style.left = Math.random() * 100 + 'vw';
    bit.style.background = colors[n % colors.length];
    bit.style.width = 5 + Math.round(Math.random() * 3) + 'px';
    bit.style.height = 8 + Math.round(Math.random() * 4) + 'px';
    bit.style.animationDelay = Math.random() * .45 + 's';
    bit.style.animationDuration = 2.5 + Math.random() * .7 + 's';
    document.body.append(bit);
    setTimeout(() => bit.remove(), 3900);
  }
}

function drawMap(latest) {
  const node = (tag, attrs, text) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text) n.textContent = text;
    return n;
  };
  const parts = [node('circle', { r: 100, class: 'map-boundary' })];
  for (const r of [30, 60, 90]) parts.push(node('circle', { r, class: 'map-ring' }));
  for (const [x1, y1, x2, y2] of [[-100, 0, 100, 0], [0, -100, 0, 100]]) {
    parts.push(node('line', { x1, y1, x2, y2, class: 'map-axis' }));
  }
  parts.push(node('circle', { r: 10, class: 'map-center-halo' }));
  parts.push(node('circle', { r: 4.5, class: 'map-center' }));

  const points = [];
  for (const word of state.guesses) {
    const i = index.get(word), r = rank(i);
    if (!r) continue;
    const angle = Math.atan2(vec[i * dim + dim - 2], vec[i * dim + dim - 3]);
    const far = 12 + (100 - heat(r).width) * .85;
    points.push({ word, r, isLatest: word === latest, x: far * Math.cos(angle), y: far * Math.sin(angle), color: heat(r).color });
  }
  const latestPoint = points.find(p => p.isLatest);
  if (latestPoint) {
    parts.push(node('line', { x1: 0, y1: 0, x2: latestPoint.x, y2: latestPoint.y, stroke: latestPoint.color, class: 'map-ray' }));
  }

  const ordered = [...points].sort((a, b) => Number(a.isLatest) - Number(b.isLatest));
  for (const p of ordered) {
    const g = node('g', { class: p.isLatest ? 'map-point map-point-latest' : 'map-point' });
    g.append(node('title', {}, p.word));
    if (p.isLatest) g.append(node('circle', { cx: p.x, cy: p.y, r: 9, class: 'map-latest-halo' }));
    g.append(node('circle', { cx: p.x, cy: p.y, r: p.isLatest ? 5.5 : 3.3, fill: p.color, class: 'map-dot' }));
    parts.push(g);
  }

  const boxes = [];
  const dots = points.map(p => ({ word: p.word, x: p.x, y: p.y, r: p.isLatest ? 11 : 6 }));
  const labelOrder = [...points].sort((a, b) => Number(b.isLatest) - Number(a.isLatest) || a.r - b.r);
  for (const p of labelOrder) {
    const size = p.isLatest ? 8.2 : 7.2;
    const width = [...p.word].length * size * 0.56 + 1;
    const x = Math.min(120 - width / 2, Math.max(-120 + width / 2, p.x));
    const bottom = p.y - (p.isLatest ? 9.5 : 8);
    const box = { l: x - width / 2, r: x + width / 2, t: bottom - size - 1, b: bottom + 1 };
    if (box.t < -122) continue;
    if (boxes.some(b => box.l < b.r + 1.5 && box.r > b.l - 1.5 && box.t < b.b + 1.5 && box.b > b.t - 1.5)) continue;
    if (dots.some(c => c.word !== p.word && box.l < c.x + c.r && box.r > c.x - c.r && box.t < c.y + c.r && box.b > c.y - c.r)) continue;
    boxes.push(box);
    parts.push(node('text', {
      x, y: bottom, class: p.isLatest ? 'map-label map-label-latest' : 'map-label', 'text-anchor': 'middle'
    }, p.word));
  }

  $('map').replaceChildren(...parts);
  $('map').classList.toggle('is-won', !!(latest && rank(index.get(latest)) === 0));
}

function rank(i) {
  if (i === secret) return 0;
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= scores[i]) lo = mid + 1; else hi = mid;
  }
  const higher = sorted.length - lo - (scores[secret] > scores[i] ? 1 : 0);
  return higher + 1;
}

function heat(r) {
  if (r === 0) return { label: 'Correct', color: '#2fa866', square: '🟩', width: 100 };
  const width = Math.max(3, 100 * (1 - Math.log(r) / Math.log(words.length)));
  if (r <= 100) return { label: 'Very hot', color: '#e4453a', square: '🟥', width };
  if (r <= 1000) return { label: 'Hot', color: '#f08a24', square: '🟧', width };
  if (r <= 10000) return { label: 'Warm', color: '#e9c229', square: '🟨', width };
  return { label: 'Cold', color: '#4a90d9', square: '🟦', width };
}

const places = n => n === 1 ? '1 place' : `${n.toLocaleString()} places`;
const plural = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function setTrend(kind, title, detail) {
  const t = $('trend');
  t.hidden = !kind;
  if (!kind) return;
  t.dataset.trend = kind;
  $('trend-title').textContent = title;
  $('trend-detail').textContent = detail;
}

function updateGauge(width, color, label) {
  const thermo = $('thermo');
  thermo.style.setProperty('--heat-pct', width + '%');
  thermo.style.setProperty('--heat-color', color || 'var(--ink)');
  thermo.classList.toggle('is-empty', !(width > 0));
  const fill = thermo.firstElementChild;
  fill.style.width = width + '%';
  fill.style.background = color || 'transparent';
  thermo.setAttribute('aria-valuenow', String(Math.round(width)));
  thermo.setAttribute('aria-valuetext', label);
}

function renderReading(latest) {
  const reading = $('reading');
  const wordEl = $('latest-word');
  const metaEl = $('latest-meta');

  if (!latest) {
    reading.dataset.zone = 'none';
    $('reading-label').textContent = 'Latest reading';
    wordEl.textContent = 'No guesses yet';
    wordEl.classList.add('is-empty');
    wordEl.classList.remove('is-fresh');
    delete wordEl.dataset.word;
    metaEl.textContent = 'Start with any word you like. Your first reading appears here.';
    setTrend(null);
    updateGauge(0, null, 'No guesses yet');
    return;
  }

  const r = rank(index.get(latest));
  const h = heat(r);
  reading.dataset.zone = ZONES[h.label];
  wordEl.classList.remove('is-empty');
  wordEl.textContent = latest;
  if (wordEl.dataset.word !== latest) {
    wordEl.dataset.word = latest;
    wordEl.classList.remove('is-fresh');
    void wordEl.offsetWidth;
    wordEl.classList.add('is-fresh');
  }
  const isHint = !!state.hints?.includes(latest);
  $('reading-label').textContent = r === 0 ? 'Solved' : isHint ? 'Hint word' : 'Latest guess';

  const chip = document.createElement('span');
  chip.className = 'zone-chip';
  chip.textContent = h.label;
  const rankText = document.createElement('span');
  rankText.className = 'reading-rank';
  if (r === 0) {
    rankText.textContent = 'The secret word';
  } else {
    const strong = document.createElement('strong');
    strong.textContent = '#' + r.toLocaleString();
    rankText.append(strong, ' of ' + words.length.toLocaleString());
  }
  const heatText = document.createElement('span');
  heatText.className = 'reading-heat';
  const heatValue = document.createElement('strong');
  heatValue.textContent = Math.round(h.width) + '%';
  heatText.append('Heat ', heatValue);
  metaEl.replaceChildren(chip, rankText, heatText);

  if (r === 0) {
    setTrend('solved', 'Solved', `Found in ${plural(state.guesses.length - hintCount(), 'guess', 'guesses')}${hintNote()}`);
  } else if (state.guesses.length < 2) {
    setTrend('first', 'First guess', 'Baseline set');
  } else {
    const before = rank(index.get(state.guesses.at(-2)));
    const diff = before - r;
    if (diff > 0) setTrend('warmer', 'Warmer', `${places(diff)} closer`);
    else if (diff < 0) setTrend('cooler', 'Cooler', `${places(-diff)} farther`);
    else setTrend('same', 'Same rank', 'No change');
  }

  updateGauge(h.width, h.color, r === 0
    ? 'Correct, the secret word'
    : `${h.label}, ${Math.round(h.width)} percent of the heat scale`);
}

function renderHistory(latest) {
  const items = state.guesses.map(w => ({ w, r: rank(index.get(w)) })).sort((a, b) => a.r - b.r);
  const list = $('list');
  list.replaceChildren(...items.map(({ w, r }) => {
    const h = heat(r);
    const li = $('guess-template').content.firstElementChild.cloneNode(true);
    li.dataset.zone = ZONES[h.label];
    li.style.setProperty('--heat', h.color);
    li.style.setProperty('--w', h.width + '%');
    if (w === latest) li.classList.add('latest');
    li.querySelector('.guess-word').textContent = w;

    const flags = li.querySelector('.guess-flags');
    const addFlag = (text, cls) => {
      const flag = document.createElement('span');
      flag.className = 'flag ' + cls;
      flag.textContent = text;
      flags.append(flag);
    };
    if (state.hints?.includes(w)) addFlag('Hint', 'flag-hint');
    if (w === latest) addFlag('Latest', 'flag-latest');

    li.querySelector('.guess-zone').textContent = h.label;
    li.querySelector('.guess-rank').textContent = r ? '#' + r.toLocaleString() : '';
    return li;
  }));
  $('guess-count').textContent = plural(items.length, 'guess', 'guesses');
  $('history-empty').hidden = items.length > 0;
  list.hidden = items.length === 0;
}

function renderReveal() {
  const reveal = $('reveal');
  reveal.hidden = !state.over;
  if (!state.over) {
    $('reveal-outcome').textContent = '';
    $('reveal-detail').textContent = '';
    $('top').replaceChildren();
    return;
  }
  const last = state.guesses.at(-1);
  const solved = !!last && rank(index.get(last)) === 0;
  reveal.dataset.result = solved ? 'won' : 'gaveup';
  $('reveal-outcome').textContent = solved
    ? `You found “${words[secret]}” in ${plural(state.guesses.length - hintCount(), 'guess', 'guesses')}${hintNote()}.`
    : `The word was “${words[secret]}”.`;
  const v = statsView();
  const streakBit = key.startsWith('wc:daily:') && v.streak ? `Daily streak ${v.streak} · ` : '';
  $('reveal-detail').textContent = streakBit + (solved
    ? `${v.rate} win rate · ${v.avg} avg guesses`
    : `${v.rate} win rate`);
  $('top').replaceChildren(...order.slice(0, 20).map((i, n) => {
    const li = document.createElement('li');
    const number = document.createElement('span');
    number.className = 'closest-rank';
    number.textContent = String(n + 1);
    const word = document.createElement('span');
    word.className = 'closest-word';
    word.textContent = words[i];
    li.append(number, word);
    return li;
  }));
}

function draw() {
  const latest = state.guesses.at(-1);
  renderReading(latest);
  renderHistory(latest);
  renderReveal();

  $('guess').disabled = $('go').disabled = $('giveup').disabled = $('hint').disabled = state.over;
  $('share').disabled = false;
  $('copy-result').disabled = !state.guesses.length;
  $('guess').placeholder = state.over ? 'Round finished' : 'Type a word…';
  if (state.over) {
    $('guess').classList.remove('is-invalid');
    $('guess').removeAttribute('aria-invalid');
  }
  drawMap(latest);
}

function save() {
  try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
}

async function writeClipboard(text) {
  if (typeof navigator.clipboard?.writeText !== 'function') return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { return false; }
}

function markInvalid(input) {
  input.classList.remove('is-invalid');
  void input.offsetWidth;
  input.classList.add('is-invalid');
  input.setAttribute('aria-invalid', 'true');
}

function focusGuess() {
  if (!state || state.over) return;
  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    $('guess').focus({ preventScroll: true });
  }
}

$('guess').addEventListener('input', () => {
  $('guess').classList.remove('is-invalid');
  $('guess').removeAttribute('aria-invalid');
});

$('secret').addEventListener('input', () => {
  $('secret').classList.remove('is-invalid');
  $('secret').removeAttribute('aria-invalid');
  setNote($('make-note'), '');
  $('make-fallback').hidden = true;
});

$('open-link').addEventListener('input', () => {
  $('open-link').classList.remove('is-invalid');
  $('open-link').removeAttribute('aria-invalid');
  setNote($('open-note'), '');
});

$('make-link').addEventListener('focus', e => e.target.select());
$('make-link').addEventListener('click', e => e.target.select());

$('form').onsubmit = e => {
  e.preventDefault();
  const word = $('guess').value.trim().toLowerCase();
  if (!word || state.over) return;
  if (!index.has(word)) {
    say('That word is not in my list. Try another.', 'error');
    markInvalid($('guess'));
    return;
  }
  if (state.guesses.includes(word)) {
    say('You already guessed that.', 'error');
    markInvalid($('guess'));
    return;
  }
  $('guess').classList.remove('is-invalid');
  $('guess').removeAttribute('aria-invalid');
  const previous = state.guesses.at(-1);
  const r = rank(index.get(word));
  state.guesses.push(word);
  state.over = r === 0;
  let message = 'First guess.';
  if (previous) {
    const before = rank(index.get(previous));
    message = r < before ? 'Warmer.' : r > before ? 'Cooler.' : 'Same.';
  }
  say(r === 0 ? `You got it in ${plural(state.guesses.length - hintCount(), 'guess', 'guesses')}${hintNote()}.` : message, r === 0 ? 'win' : 'trend');
  $('guess').value = '';
  save();
  if (r === 0) recordWin();
  draw();
  if (r === 0) confetti();
  focusGuess();
};

function nextHint() {
  const best = Math.min(...state.guesses.map(w => rank(index.get(w))), 2000);
  let r = Math.floor(best / 2);
  while (r > 0 && state.guesses.includes(words[order[r - 1]])) r--;
  return r;
}

let peekTimer;
$('hint').onclick = () => {
  if (state.over) return;
  const r = nextHint();
  if (r < 1) return say('No more hints. You are very close.');
  $('hint-text').textContent = `This one sits at #${r.toLocaleString()}. Sure you can’t get there on your own?`;
  $('hint-ask').classList.remove('is-revealed');
  $('hint-word').textContent = '';
  $('hint-yes').disabled = $('hint-no').disabled = false;
  $('hint-ask').showModal();
};

$('hint-yes').onclick = () => {
  const word = words[order[nextHint() - 1]];
  $('hint-yes').disabled = $('hint-no').disabled = true;
  $('hint-word').textContent = word;
  $('hint-ask').classList.add('is-revealed');
  state.guesses.push(word);
  (state.hints ||= []).push(word);
  say(`Hint: ${word}`, 'hint');
  save();
  draw();
  peekTimer = setTimeout(() => $('hint-ask').close(), 1600);
};

function setNote(el, text, tone = '') {
  el.textContent = text;
  if (tone) el.dataset.tone = tone; else delete el.dataset.tone;
}

function paintMode() {
  const inLobby = view === 'lobby';
  const active = inLobby ? 'challenge' : kind;
  $('daily').setAttribute('aria-pressed', String(active === 'daily'));
  $('random').setAttribute('aria-pressed', String(active === 'random'));
  $('challenge').setAttribute('aria-pressed', String(active === 'challenge'));
  $('game').dataset.mode = active;
  $('challenge-strip').hidden = inLobby || kind !== 'challenge';
  $('play-view').hidden = inLobby;
  $('challenge-view').hidden = !inLobby;
  $('lobby-back-row').hidden = kind !== 'challenge';
  $('mode').textContent = inLobby ? 'Friend’s challenge' : mode;
}

function focusPlay() {
  if (state && !state.over) focusGuess();
  else $('play').focus({ preventScroll: true });
}

function openLobby(focus = true) {
  view = 'lobby';
  paintMode();
  if (focus && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    $('secret').focus({ preventScroll: true });
  }
}

function closeLobby(focus = true) {
  const wasLobby = view === 'lobby';
  view = 'game';
  paintMode();
  if (wasLobby && focus) focusPlay();
}

$('daily').onclick = () => {
  if (!index) return;
  if (location.hash) { location.hash = ''; return; }
  if (key !== 'wc:daily:' + today()) return start();
  closeLobby();
};

$('random').onclick = () => {
  if (!index) return;
  const next = 'r=' + encode(secrets[Math.floor(Math.random() * secrets.length)]);
  if (location.hash === '#' + next) { closeLobby(); return; }
  location.hash = next;
};

$('challenge').onclick = () => {
  if (!index) return;
  if (kind === 'challenge') closeLobby();
  else openLobby();
};

$('new-challenge').onclick = () => openLobby();
$('lobby-back').onclick = () => closeLobby();

function readChallenge(raw) {
  const text = raw.trim();
  if (!text) return { problem: 'empty' };
  const tag = /#([cr])=(.*)$/.exec(text);
  if (tag) return tag[1] === 'r' ? { problem: 'random' } : { code: tag[2].replace(/[?&].*$/, '').trim() };
  if (/^c=/i.test(text)) return { code: text.slice(2).trim() };
  if (/^r=/i.test(text)) return { problem: 'random' };
  if (/^[A-Za-z0-9_-]+$/.test(text)) return { code: text };
  return { problem: 'format' };
}

const CHALLENGE_NOTES = {
  empty: 'Paste a challenge link or code first.',
  random: 'That’s a random-word link. Challenge links contain #c=.',
  format: 'That doesn’t look like a challenge link or code. Check that the whole link was pasted.',
  invalid: 'That challenge code isn’t valid. The link may be incomplete or mistyped.'
};

$('open-challenge').onsubmit = e => {
  e.preventDefault();
  if (!index) return;
  const input = $('open-link');
  const parsed = readChallenge(input.value);
  const code = parsed.code || '';
  const problem = parsed.problem || (!code || !index.has(decode(code)) ? 'invalid' : '');
  if (problem) {
    setNote($('open-note'), CHALLENGE_NOTES[problem], 'error');
    markInvalid(input);
    return;
  }
  input.value = '';
  input.classList.remove('is-invalid');
  input.removeAttribute('aria-invalid');
  setNote($('open-note'), '');
  if (location.hash === '#c=' + code) { closeLobby(); return; }
  location.hash = 'c=' + code;
};

$('giveup').onclick = () => {
  if (state.over) return;
  const ranks = state.guesses.map(w => rank(index.get(w)));
  const best = ranks.length ? Math.min(...ranks) : 0;
  $('giveup-text').textContent = best
    ? `Your closest guess is #${best.toLocaleString()}. You can keep going, and we believe you’ll get there.`
    : 'You haven’t made a guess yet. Try one word, we believe in you.';
  const h = best ? heat(best) : { width: 8, color: 'var(--cold)' };
  $('giveup-ask').style.setProperty('--best', h.width + '%');
  $('giveup-ask').style.setProperty('--best-color', h.color);
  $('giveup-ask').showModal();
};

function coldFront() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const front = document.createElement('div');
  front.className = 'cold-front';
  front.setAttribute('aria-hidden', 'true');
  front.onanimationend = () => front.remove();
  document.body.append(front);
}

$('giveup-yes').onclick = () => {
  $('giveup-ask').close();
  if (state.over) return;
  state.over = true;
  recordLoss();
  say('The word was “' + words[secret] + '”.');
  save();
  draw();
  coldFront();
};

for (const name of ['giveup', 'hint']) {
  const box = $(name + '-ask');
  $(name + '-no').onclick = () => box.close();
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => { clearTimeout(peekTimer); focusGuess(); });
}

const RESULT_ROW = 5;

function shareUrl() {
  return ALMOST_DISCORD.pageUrl() + (kind === 'daily' && !location.hash.startsWith('#d=') ? '' : location.hash);
}

function resultLabel() {
  if (kind === 'daily') return 'ALMOST #' + key.slice(9);
  let h = 2166136261;
  for (const ch of location.hash.slice(3)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const tag = (h >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(-5);
  return `ALMOST ${kind === 'challenge' ? 'Challenge' : 'Random'} ${tag}`;
}

function resultParts() {
  const ranks = state.guesses.map(w => rank(index.get(w)));
  const solved = state.over && ranks.length > 0 && ranks.at(-1) === 0;
  const tried = ranks.filter(r => r > 0);
  const closest = tried.length ? Math.min(...tried) : 0;
  const squares = ranks.map((r, i) => state.hints?.includes(state.guesses[i]) ? '💡' : heat(r).square);
  const rows = [];
  for (let i = 0; i < squares.length; i += RESULT_ROW) rows.push(squares.slice(i, i + RESULT_ROW).join(' '));
  const outcome = solved ? 'Solved'
    : !state.over ? (closest ? `In progress · closest #${closest.toLocaleString()}` : 'Not started')
      : closest ? `Gave up · closest #${closest.toLocaleString()}` : 'Gave up';
  const hints = hintCount();
  return { label: resultLabel(), rows, outcome, count: state.guesses.length, hints };
}

function resultText() {
  const { label, rows, outcome, count, hints } = resultParts();
  const progress = count ? [...rows, '', `Guesses: ${count - hints}`, ...(hints ? [`Hints: ${hints}`] : []), `${state.over ? 'Result' : 'Status'}: ${outcome}`] : [];
  return [label, ...progress, 'Every word brings you closer.', shareUrl()].join('\n');
}

const shareSheet = $('share-sheet');
let shareReturnFocus = null;

function shareNote(text = '', tone = 'ok', link) {
  const note = $('share-note');
  note.replaceChildren(text);
  note.dataset.tone = tone;
  if (!link) return;
  const a = document.createElement('a');
  [a.textContent, a.href] = link;
  a.target = '_blank';
  a.rel = 'noopener';
  note.append(' ', a);
}

function manualCopy(text) {
  const box = $('share-manual');
  box.value = text;
  box.hidden = false;
  box.focus();
  box.select();
  shareNote('Clipboard access is blocked. Copy the selected text.', 'error');
}

function openShare() {
  if (!state || shareSheet.open) return;
  const { label, rows, outcome, count, hints } = resultParts();
  shareReturnFocus = document.activeElement;
  const [title, message] = state.over ? ['Share your result', 'I just played ALMOST. Can you beat my result?']
    : count ? ['Share your progress', 'I’m playing ALMOST. Can you find the word before me?']
      : ['Share this game', 'Can you find the secret word in ALMOST?'];
  $('share-title').textContent = title;
  $('share-copy').textContent = message;
  $('share-result').hidden = !count;
  $('share-slip-title').textContent = label;
  $('share-result').textContent = rows.join('\n');
  $('share-slip-meta').textContent = count ? `${plural(count - hints, 'guess', 'guesses')}${hintNote()} · ${outcome}` : outcome;
  $('share-url').value = shareUrl();
  $('share-manual').hidden = true;
  $('share-copy-link').textContent = 'Copy link';
  shareNote();
  document.documentElement.style.setProperty('--scrollbar', window.innerWidth - document.documentElement.clientWidth + 'px');
  document.documentElement.classList.add('is-sharing');
  shareSheet.showModal();
}

function closeShare() {
  if (shareSheet.open) shareSheet.close();
}

shareSheet.addEventListener('close', () => {
  document.documentElement.classList.remove('is-sharing');
  window.getSelection()?.removeAllRanges();
  if (shareReturnFocus instanceof HTMLElement) shareReturnFocus.focus({ preventScroll: true });
  shareReturnFocus = null;
});

let pressedBackdrop = false;
shareSheet.addEventListener('pointerdown', e => { pressedBackdrop = e.target === shareSheet; });
shareSheet.addEventListener('click', e => { if (pressedBackdrop && e.target === shareSheet) closeShare(); });
$('share-close').onclick = closeShare;

$('copy-result').onclick = async () => {
  const text = resultText();
  if (await writeClipboard(text)) return showToast('Copied!');
  openShare();
  manualCopy(text);
};

$('share').onclick = openShare;

$('share-copy-link').onclick = async () => {
  const link = shareUrl();
  if (await writeClipboard(link)) {
    $('share-copy-link').textContent = 'Copied!';
    shareNote('Link copied.');
    setTimeout(() => { $('share-copy-link').textContent = 'Copy link'; }, 2000);
  } else {
    manualCopy(link);
  }
};

async function shareTo(target) {
  const text = resultText();
  $('share-manual').hidden = true;
  if (target === 'whatsapp' && ALMOST_DISCORD.active) {
    const opened = await ALMOST_DISCORD.openLink('https://wa.me/?text=' + encodeURIComponent(text));
    return shareNote(opened ? 'Opening WhatsApp. Choose a chat and send.' : 'WhatsApp wasn’t opened.', opened ? 'ok' : 'error');
  }
  if (target === 'discord' && ALMOST_DISCORD.active) {
    const sent = await ALMOST_DISCORD.share(text.replace(shareUrl(), '').trim(), location.hash);
    if (sent !== null) return shareNote(sent ? 'Shared on Discord.' : 'Nothing was shared.', sent ? 'ok' : 'error');
  }
  if (target === 'whatsapp') {
    const tab = window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
    if (tab) { tab.opener = null; return shareNote('Opening WhatsApp. Choose a chat and send.'); }
    if (await writeClipboard(text)) return shareNote('Pop-up blocked. Result copied, so paste it into WhatsApp.');
    return manualCopy(text);
  }
  if (target === 'discord' || target === 'instagram') {
    if (!await writeClipboard(text)) return manualCopy(text);
    return target === 'discord'
      ? shareNote('Result copied. Paste it into any Discord chat.', 'ok', ['Open Discord', 'https://discord.com/app'])
      : shareNote('Result copied. Paste it into an Instagram DM or story.', 'ok', ['Open Instagram', 'https://www.instagram.com/']);
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: 'ALMOST result', text });
      return shareNote('Shared.');
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  if (await writeClipboard(text)) return shareNote('Direct sharing isn’t available. Result copied instead.');
  manualCopy(text);
}

for (const button of document.querySelectorAll('[data-target]')) {
  button.onclick = () => shareTo(button.dataset.target);
}

$('make').onsubmit = async e => {
  e.preventDefault();
  if (!index) return;
  const input = $('secret');
  const note = $('make-note');
  const fallback = $('make-fallback');
  const word = input.value.trim().toLowerCase();
  if (!index.has(word)) {
    setNote(note, word ? 'That word isn’t in the list. Pick another.' : 'Choose a secret word first.', 'error');
    markInvalid(input);
    fallback.hidden = true;
    return;
  }
  const link = ALMOST_DISCORD.pageUrl() + '#c=' + encode(word);
  input.value = '';
  input.classList.remove('is-invalid');
  input.removeAttribute('aria-invalid');
  $('make-link').value = link;
  fallback.hidden = true;
  if (await writeClipboard(link)) {
    setNote(note, 'Link copied. Send it to a friend.', 'ok');
    showToast('Challenge link copied.');
  } else {
    setNote(note, 'Clipboard access is blocked here. Copy your link below instead.', 'error');
    fallback.hidden = false;
    $('make-link').focus();
    $('make-link').select();
  }
};

function paintTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('theme-label').textContent = dark ? 'Light' : 'Dark';
  $('theme-toggle').setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}

$('theme-toggle').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('wc:theme', next); } catch {}
  paintTheme();
};
paintTheme();

const statsSheet = $('stats-sheet');
$('stats-open').onclick = () => { showStats(); statsSheet.showModal(); };
$('stats-close').onclick = () => statsSheet.close();
statsSheet.addEventListener('click', e => { if (e.target === statsSheet) statsSheet.close(); });

let ftPick = 'beach';
function showFastText() {
  if (!vec || !$('how-works').open) return;
  const a = index.get('ocean'), b = index.get(ftPick);
  const stripes = i => [...vec.subarray(i * dim, (i + 1) * dim)].map(v => {
    const bit = document.createElement('i');
    bit.style.background = v < 0 ? 'var(--cold)' : 'var(--very-hot)';
    bit.style.opacity = Math.min(1, .08 + Math.abs(v) / 30);
    return bit;
  });
  $('ft-base').replaceChildren(...stripes(a));
  $('ft-other').replaceChildren(...stripes(b));
  const dot = i => {
    let sum = 0;
    for (let d = 0; d < dim; d++) sum += vec[i * dim + d] * vec[a * dim + d];
    return sum;
  };
  const mine = dot(b);
  let place = 1;
  for (let i = 0; i < words.length; i++) if (i !== a && dot(i) > mine) place++;
  $('ft-word').textContent = ftPick;
  $('ft-result').textContent = `“${ftPick}” ranks #${place.toLocaleString()} for “ocean”.`;
}
$('how-works').addEventListener('toggle', showFastText);
for (const button of document.querySelectorAll('[data-ft]')) {
  button.onclick = () => {
    ftPick = button.dataset.ft;
    for (const other of document.querySelectorAll('[data-ft]')) other.setAttribute('aria-pressed', String(other === button));
    showFastText();
  };
}

$('retry').onclick = () => location.reload();

function showBootError() {
  const boot = $('boot');
  boot.classList.add('is-error');
  $('boot-title').textContent = 'The word list didn’t load';
  $('boot-progress').hidden = true;
  $('boot-error').hidden = false;
}

load().then(() => {
  $('boot').hidden = true;
  showFastText();
  $('game').hidden = false;
  start();
  window.onhashchange = start;
}).catch(showBootError);
