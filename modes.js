// Bridge and Reverse modes. Same data as the main game, separate saved state.
(() => {
  let LIMIT = 300;        // Bridge: each word must be in the previous word's closest 300
  let PICKS = 5;          // Reverse: number of words to give
  let puzzle = null;      // { type, key, seed, daily, a, b, route, secret, state }

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const dot = (i, j) => {
    let s = 0;
    for (let d = 0; d < dim; d++) s += vec[i * dim + d] * vec[j * dim + d];
    return s;
  };
  // Scores of every word against one word, cached for the last few words.
  const cache = new Map();
  function scoresFor(i) {
    let s = cache.get(i);
    if (!s) {
      s = new Int32Array(words.length);
      for (let j = 0; j < words.length; j++) s[j] = dot(i, j);
      cache.set(i, s);
      if (cache.size > 8) cache.delete(cache.keys().next().value);
    }
    return s;
  }
  function rankFrom(from, to) {
    if (from === to) return 0;
    const s = scoresFor(from), mine = s[to];
    let r = 1;
    for (let j = 0; j < s.length; j++) if (s[j] > mine && j !== from) r++;
    return r;
  }

  // Find a route through common words, so every pair is known to be solvable.
  function findRoute(a, b) {
    const common = Math.min(20000, words.length);
    const seen = new Set([a, b]);
    let beam = [[a]];
    for (let depth = 1; depth <= 7; depth++) {
      const next = [];
      for (const path of beam) {
        const from = path.at(-1);
        if (rankFrom(from, b) <= LIMIT) return [...path, b];
        const s = scoresFor(from);
        const cut = Int32Array.from(s).sort()[s.length - 1 - LIMIT];
        for (let j = 0; j < common; j++) if (j !== from && s[j] > cut) next.push({ j, path, near: dot(j, b) });
      }
      next.sort((x, y) => y.near - x.near);
      beam = [];
      for (const c of next) {
        if (seen.has(c.j)) continue;
        seen.add(c.j);
        beam.push([...c.path, c.j]);
        if (beam.length === 6) break;
      }
    }
    return null;
  }

  // Fewest words from a to b. One-word bridges are checked exhaustively (common words);
  // longer ones are the shortest this search finds.
  function shortestRoute(a, b) {
    const reaches = x => {
      const mine = dot(x, b);
      for (let j = 0, r = 1; j < words.length; j++) if (j !== x && dot(x, j) > mine && ++r > LIMIT) return false;
      return true;
    };
    const common = Math.min(30000, words.length), seen = new Set([a, b]);
    let frontier = [[a]];
    for (let depth = 1; depth <= 6 && frontier.length; depth++) {
      const found = new Map();
      for (const path of frontier) {
        const from = path.at(-1), s = scoresFor(from);
        const cut = Int32Array.from(s).sort()[s.length - 1 - LIMIT];
        for (let j = 0; j < common; j++) if (s[j] > cut && !seen.has(j) && !found.has(j)) found.set(j, [...path, j]);
      }
      const ordered = [...found.keys()].sort((x, y) => dot(y, b) - dot(x, b));
      const last = ordered.slice(0, 2000).find(reaches);
      if (last != null) return [...found.get(last), b];
      ordered.forEach(j => seen.add(j));
      frontier = ordered.slice(0, 30).map(j => found.get(j));
    }
    return null;
  }

  // Reverse: the highest-scoring words you were allowed to give.
  function bestAnswers() {
    const s = scoresFor(puzzle.secret), secret = words[puzzle.secret];
    return [...s.keys()].sort((x, y) => s[y] - s[x])
      .filter(i => i !== puzzle.secret && !tooSimilar(words[i], secret)).slice(0, PICKS).map(i => words[i]);
  }

  function random(seed) {
    let t = seed >>> 0;
    return () => {
      t = (t + 0x6D2B79F5) | 0;
      let x = Math.imul(t ^ (t >>> 15), 1 | t);
      x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  // custom = the parts of a friend's link: [word, word, limit] or [word, picks]
  function build(type, seed, daily, custom) {
    const next = random(seed * (type === 'bridge' ? 7919 : 104729));
    const pick = () => index.get(secrets[Math.floor(next() * secrets.length)]);
    const p = { type, seed, daily, custom, key: `wc:${type}:${custom ? '~' + custom.join('~') : seed}` };
    const given = custom && (type === 'bridge' ? custom.slice(0, 2) : custom.slice(0, 1)).map(c => index.get(decode(c)));
    if (given?.includes(undefined)) return null;
    LIMIT = custom && type === 'bridge' ? Math.min(1000, Math.max(50, Number(custom[2]) || 300)) : 300;
    PICKS = custom && type === 'reverse' ? Math.min(10, Math.max(1, Number(custom[1]) || 5)) : 5;
    if (type === 'reverse') p.secret = given ? given[0] : pick();
    else if (given) {
      const [a, b] = given;
      const route = a !== b && findRoute(a, b);
      if (!route || route.length < 3) return null;
      Object.assign(p, { a, b, route });
    } else {
      for (let n = 0; n < 40 && !p.route; n++) {
        const a = pick(), b = pick();
        if (a === b || rankFrom(a, b) <= 3000) continue;
        const route = findRoute(a, b);
        if (route && route.length >= 4) Object.assign(p, { a, b, route });
      }
      if (!p.route) return null;
    }
    p.state = { list: [], hints: [], shown: [], over: false };
    try {
      const saved = JSON.parse(localStorage.getItem(p.key));
      if (saved?.list.every(w => index.has(w))) p.state = { ...p.state, ...saved };
    } catch {}
    return p;
  }

  const save = () => { try { localStorage.setItem(puzzle.key, JSON.stringify(puzzle.state)); } catch {} };
  const note = (text, tone = 'info') => { $('x-status').textContent = text; $('x-status').dataset.tone = tone; };
  const solved = () => puzzle.state.over && !puzzle.state.gaveUp;
  const points = r => r >= 1000 ? 0 : Math.round(100 * (1 - Math.log(r) / Math.log(1000)));
  const tooSimilar = (w, s) => w.includes(s) || s.includes(w) || w.slice(0, Math.max(4, s.length - 2)) === s.slice(0, Math.max(4, s.length - 2));

  function row(word, r, tag) {
    const h = heat(r);
    const li = $('guess-template').content.firstElementChild.cloneNode(true);
    li.dataset.zone = ZONES[h.label];
    li.style.setProperty('--heat', h.color);
    li.style.setProperty('--w', h.width + '%');
    li.querySelector('.guess-word').textContent = word;
    li.querySelector('.guess-zone').textContent = h.label;
    li.querySelector('.guess-rank').textContent = tag;
    return li;
  }

  // Same heat gauge as the classic card, placed under each puzzle.
  const latest = el('p', 'reading-meta x-latest');
  const gauge = $('reading').querySelector('.gauge').cloneNode(true);
  const track = gauge.firstElementChild;
  track.removeAttribute('id');
  $('x-meta').closest('.reading').append(latest, gauge);
  const answer = el('div', 'answer');
  $('x-meta').after(answer);
  // After a round: the best solution, drawn as a path (Bridge) or a set of words (Reverse).
  function paintAnswer() {
    const { type, state } = puzzle, bridge = type === 'bridge';
    const list = !state.over ? null : bridge ? state.solution : bestAnswers();
    answer.replaceChildren();
    gauge.hidden = latest.hidden = state.over;
    if (!state.over) return;
    if (!list) return answer.append(el('p', 'answer-title', 'Finding the best route…'));
    const extra = list.length - 2;
    answer.append(el('p', 'answer-title', bridge ? `Best route found, ${plural(extra, 'word', 'words')} in between` : 'Best words you could have picked'));
    const ol = el('ol', bridge ? 'route' : 'picks');
    ol.append(...list.map(w => el('li', null, w)));
    answer.append(ol);
  }

  function paintGaugeFor(word) {
    const r = word && rankFrom(puzzle.type === 'bridge' ? puzzle.b : puzzle.secret, index.get(word));
    const h = word ? heat(r) : null;
    $('x-meta').closest('.reading').dataset.zone = h ? ZONES[h.label] : 'none';
    latest.replaceChildren();
    if (word) latest.append(el('strong', null, word), el('span', 'zone-chip', h.label),
      el('span', null, `#${r.toLocaleString()} from ${puzzle.type === 'bridge' ? 'target' : 'the word'}`));
    track.classList.toggle('is-empty', !h);
    track.style.setProperty('--heat-pct', (h?.width || 0) + '%');
    track.style.setProperty('--heat-color', h?.color || 'var(--ink)');
    track.setAttribute('aria-valuenow', String(Math.round(h?.width || 0)));
    track.setAttribute('aria-valuetext', h ? h.label : 'No words yet');
  }

  function draw() {
    const { type, state, daily } = puzzle;
    const bridge = type === 'bridge';
    const meta = $('x-meta');
    let title, text, rows, total = 0;

    if (bridge) {
      title = `${words[puzzle.a]} to ${words[puzzle.b]}`;
      const last = state.list.length ? state.list.at(-1) : words[puzzle.a];
      if (state.over && !state.solution) {
        const current = puzzle;
        setTimeout(() => {
          if (puzzle !== current) return;
          state.solution = (shortestRoute(current.a, current.b) || current.route).map(i => words[i]);
          save();
          draw();
        }, 400);
      }
      text = state.over
        ? (solved() ? `Bridged in ${plural(state.list.length, 'word', 'words')}.` : 'Here is how they connect.')
        : `Next word must be in the ${LIMIT} closest to “${last}”. Keep going until “${words[puzzle.b]}” is that close.`;
      rows = state.list.map((w, n) => row(w, rankFrom(puzzle.b, index.get(w)), `Step ${n + 1}`));
    } else {
      title = words[puzzle.secret];
      const ranks = state.list.map(w => rankFrom(puzzle.secret, index.get(w)));
      total = ranks.reduce((sum, r) => sum + points(r), 0);
      text = state.over ? `You scored ${total} out of ${PICKS * 100}.`
        : `This time you see the word. Give ${PICKS} words as close to it as you can. ${state.list.length} of ${PICKS} used, ${total} points.`;
      rows = state.list.map((w, n) => row(w, ranks[n], `#${ranks[n].toLocaleString()}, ${points(ranks[n])} pts`));
    }

    $('x-label').textContent = bridge ? 'Build a bridge' : 'Name the neighbours';
    $('x-word').textContent = title;
    meta.textContent = text;
    paintAnswer();
    paintGaugeFor(state.list.at(-1));
    // Reverse lists closest first, like the classic log. Bridge keeps its step order.
    if (!bridge) rows.sort((x, y) => parseInt(x.querySelector('.guess-rank').textContent.slice(1).replace(/,/g, '')) - parseInt(y.querySelector('.guess-rank').textContent.slice(1).replace(/,/g, '')));
    $('x-list').replaceChildren(...rows);
    $('x-count').textContent = plural(state.list.length, 'word', 'words');
    $('x-empty').hidden = rows.length > 0;
    $('x-input').disabled = $('x-go').disabled = state.over;
    $('x-input').placeholder = state.over ? 'Round finished' : 'Type a word…';
    $('x-undo').hidden = !bridge;
    $('x-undo').disabled = state.over || !state.list.length;
    $('x-giveup').disabled = state.over;
    $('x-share').disabled = $('x-copy').disabled = !state.list.length && !state.over;
    $('x-hint').disabled = state.over;
    $('x-new').textContent = bridge ? 'New pair' : 'New word';
    $('x-daily').hidden = daily && puzzle.seed === today();

    $('x-reveal').hidden = !(state.over && !bridge);
    if (state.over && !bridge) {
      const s = scoresFor(puzzle.secret);
      const best = [...s.keys()].filter(i => i !== puzzle.secret).sort((a, b) => s[b] - s[a]).slice(0, 20);
      $('x-top').replaceChildren(...best.map((i, n) => {
        const li = el('li');
        li.append(el('span', 'closest-rank', n + 1), el('span', 'closest-word', words[i]));
        return li;
      }));
    }
    $('mode').textContent = `${puzzle.custom ? 'Friend’s' : !daily ? 'Random' : puzzle.seed === today() ? 'Daily' : new Date(puzzle.seed * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} ${bridge ? 'bridge' : 'reverse'}`;
  }

  function submit(e) {
    e.preventDefault();
    const word = $('x-input').value.trim().toLowerCase();
    const { state } = puzzle;
    if (!word || state.over) return;
    const fail = msg => { note(msg, 'error'); markInvalid($('x-input')); };
    if (!index.has(word)) return fail('That word is not in my list. Try another.');
    if (state.list.includes(word)) return fail('You already used that.');
    if (puzzle.type === 'reverse' && state.shown.includes(word)) return fail('That was your hint. Think of another.');
    const i = index.get(word);
    if (puzzle.type === 'bridge') {
      const last = state.list.length ? index.get(state.list.at(-1)) : puzzle.a;
      const r = rankFrom(last, i);
      if (r === 0) return fail('You are already on that word.');
      if (r > LIMIT && i !== puzzle.b) return fail(`Too far: “${word}” is #${r.toLocaleString()} from “${words[last]}”.`);
      if (i === puzzle.b && r > LIMIT) return fail(`“${word}” is still too far from “${words[last]}”. Get closer first.`);
      state.list.push(word);
      state.over = i === puzzle.b || rankFrom(i, puzzle.b) <= LIMIT;
      note(state.over ? 'You built the bridge.' : 'Step added.', state.over ? 'win' : 'trend');
    } else {
      if (tooSimilar(word, words[puzzle.secret])) return fail('Too similar to the word itself. Think of a different one.');
      state.list.push(word);
      state.over = state.list.length === PICKS;
      note(`${points(rankFrom(puzzle.secret, i))} points.`, 'trend');
    }
    $('x-input').value = '';
    save();
    draw();
    if (solved()) confetti();
  }

  // Hint: Bridge adds the next step of a route; Reverse shows a related word you can't use.
  function hint() {
    const { state } = puzzle;
    if (puzzle.type === 'bridge') {
      const from = state.list.length ? index.get(state.list.at(-1)) : puzzle.a;
      const step = findRoute(from, puzzle.b)?.[1];
      if (step == null || step === puzzle.b) return note('No hint from here. Try Undo.', 'error');
      state.list.push(words[step]);
      state.hints.push(words[step]);
      state.over = rankFrom(step, puzzle.b) <= LIMIT;
      note(`Hint added: ${words[step]}.`, state.over ? 'win' : 'trend');
    } else {
      const s = scoresFor(puzzle.secret), secret = words[puzzle.secret];
      const near = [...s.keys()].sort((a, b) => s[b] - s[a]).slice(20, 200).map(i => words[i])
        .find(w => !state.list.includes(w) && !state.shown.includes(w) && !tooSimilar(w, secret));
      if (!near) return note('No more hints.', 'error');
      state.shown.push(near);
      note(`Think along the lines of “${near}”. You can’t use it itself.`, 'trend');
    }
    save();
    draw();
    return puzzle.type === 'bridge' ? puzzle.state.hints.at(-1) : puzzle.state.shown.at(-1);
  }

  const link = (type, parts) => `${ALMOST_DISCORD.pageUrl()}#${type}~${parts.join('~')}`;

  // The share sheet and Copy result use these, so they work in every mode.
  const mainParts = resultParts, mainUrl = shareUrl, mainShare = openShare;
  shareUrl = () => !puzzle ? mainUrl()
    : puzzle.custom ? link(puzzle.type, puzzle.custom)
      : `${ALMOST_DISCORD.pageUrl()}#${puzzle.type}=${puzzle.seed}`;
  resultParts = () => {
    if (!puzzle) return mainParts();
    const { type, state } = puzzle, bridge = type === 'bridge';
    const squares = state.list.map(w => state.hints.includes(w) ? '💡' : heat(rankFrom(bridge ? puzzle.b : puzzle.secret, index.get(w))).square);
    const score = state.list.reduce((n, w) => n + (bridge ? 0 : points(rankFrom(puzzle.secret, index.get(w)))), 0);
    const outcome = state.gaveUp ? 'Gave up'
      : bridge ? `${words[puzzle.a]} to ${words[puzzle.b]}${state.over ? '' : ', in progress'}`
        : `${score} of ${PICKS * 100} points`;
    const hints = bridge ? state.hints.length : state.shown.length;
    return {
      label: `ALMOST ${bridge ? 'Bridge' : 'Reverse'}${puzzle.custom ? ' Challenge' : ''}`,
      rows: [squares.join(' ')], outcome, hints, count: state.list.length + (bridge ? 0 : hints)
    };
  };
  // game.js reads its own `state` while writing share text, so lend it this puzzle's.
  const withState = fn => () => {
    if (!puzzle) return fn();
    const main = state, used = puzzle.type === 'bridge' ? puzzle.state.hints : puzzle.state.shown;
    state = { over: puzzle.state.over, guesses: used, hints: used };
    try { return fn(); } finally { state = main; }
  };
  openShare = withState(mainShare);
  resultText = withState(resultText);

  const newSeed = () => 1 + Math.floor(Math.random() * 1e9);

  // Show the mode named in the URL (#bridge, #reverse, or with =number), else hide it.
  function route() {
    const m = /^#(bridge|reverse)(?:=(\d+)|~([\w~-]+)|@(\d+))?$/.exec(location.hash);
    $('extra-view').hidden = !m;
    for (const t of ['bridge', 'reverse']) $(t).setAttribute('aria-pressed', String(m?.[1] === t));
    if (!m) { puzzle = null; return; }
    for (const id of ['daily', 'random', 'challenge']) $(id).setAttribute('aria-pressed', 'false');
    $('play-view').hidden = $('challenge-view').hidden = $('challenge-strip').hidden = true;
    const custom = m[3]?.split('~');
    const daily = !m[2] && !custom;
    puzzle = build(m[1], daily ? Number(m[4]) || today() : Number(m[2] || 1), daily, custom);
    if (!puzzle) { location.hash = `${m[1]}=${newSeed()}`; return; }
    $('x-input').value = '';
    $('x-input').classList.remove('is-invalid');
    note('');
    draw();
  }

  const mainStart = start;
  start = () => {
    mainStart();
    route();
    $('today-word').hidden = !/^#[rd]=/.test(location.hash);
  };
  $('today-word').onclick = () => $('daily').click();

  for (const t of ['bridge', 'reverse']) $(t).onclick = () => { if (index) location.hash = t; };
  // Leave an extra mode before the challenge lobby opens.
  $('challenge').addEventListener('click', () => {
    if (!puzzle) return;
    $('make-mode').value = puzzle.type;   // open the lobby on the game you were playing
    paintLobby();
    history.replaceState(null, '', location.pathname + location.search);
    start();
  }, true);
  $('x-form').onsubmit = submit;
  $('x-undo').onclick = () => { puzzle.state.list.pop(); save(); note('Last step removed.'); draw(); };
  $('x-new').onclick = () => { location.hash = `${puzzle.type}=${newSeed()}`; };
  $('x-daily').onclick = () => { location.hash = puzzle.type; };
  $('x-share').onclick = () => openShare();
  $('x-copy').onclick = async () => {
    if (await writeClipboard(resultText())) showToast('Copied!');
    else note('Clipboard access is blocked here.', 'error');
  };
  // Hint and Give up open the same dialogs as the classic game.
  const fine = document.querySelector('#giveup-ask .ask-fine'), classicFine = fine.textContent;
  $('giveup-ask').addEventListener('close', () => { fine.textContent = classicFine; });
  $('x-hint').onclick = () => {
    if (puzzle.state.over) return;
    $('hint-text').textContent = puzzle.type === 'bridge'
      ? 'I can add the next step for you. Sure you can’t find it yourself?'
      : 'I can show a related word. You won’t be able to use it. Still want it?';
    $('hint-ask').classList.remove('is-revealed');
    $('hint-word').textContent = '';
    $('hint-yes').disabled = $('hint-no').disabled = false;
    $('hint-ask').showModal();
  };
  $('x-giveup').onclick = () => {
    const { type, state } = puzzle, bridge = type === 'bridge';
    if (state.over) return;
    const last = state.list.at(-1);
    const r = last && rankFrom(bridge ? puzzle.b : puzzle.secret, index.get(last));
    $('giveup-text').textContent = last
      ? `Your last word is #${r.toLocaleString()} from ${bridge ? 'the target' : 'the word'}. You can keep going.`
      : 'You haven’t added a word yet. Try one, we believe in you.';
    fine.textContent = bridge ? 'Giving up shows one possible route and ends this round.' : 'Giving up shows the closest words and ends this round.';
    const h = r ? heat(r) : { width: 8, color: 'var(--cold)' };
    $('giveup-ask').style.setProperty('--best', h.width + '%');
    $('giveup-ask').style.setProperty('--best-color', h.color);
    $('giveup-ask').showModal();
  };
  const classicHint = $('hint-yes').onclick, classicGiveUp = $('giveup-yes').onclick;
  $('hint-yes').onclick = () => {
    if (!puzzle) return classicHint();
    $('hint-yes').disabled = $('hint-no').disabled = true;
    const word = hint();
    if (!word) return $('hint-ask').close();
    $('hint-word').textContent = word;
    $('hint-ask').classList.add('is-revealed');
    setTimeout(() => $('hint-ask').close(), 1600);
  };
  $('giveup-yes').onclick = () => {
    if (!puzzle) return classicGiveUp();
    $('giveup-ask').close();
    Object.assign(puzzle.state, { over: true, gaveUp: true });
    save();
    note('');
    draw();
    coldFront();
  };

  // Challenge lobby: pick the game, then set its words and rules.
  // Show each lobby <select> as a row of tappable choices; the select stays as the value store.
  const paintChoices = [];
  for (const [id, stacked] of [['make-mode', true], ['strict'], ['picks']]) {
    const select = $(id);
    const group = el('div', stacked ? 'choices choices-stacked' : 'choices');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', select.labels[0].textContent);
    for (const option of select.options) {
      const [name, detail] = option.text.split(/: | \(|\)/);
      const b = el('button');
      b.type = 'button';
      b.append(el('strong', null, name));
      if (detail) b.append(el('span', null, detail));
      b.onclick = () => { select.value = option.value; select.dispatchEvent(new Event('change')); paintChoices.forEach(paint => paint()); };
      group.append(b);
    }
    const paint = () => {
      [...group.children].forEach((b, n) => b.setAttribute('aria-pressed', String(n === select.selectedIndex)));
      current?.replaceChildren(...[...group.children[select.selectedIndex].children].map(n => n.cloneNode(true)));
    };
    paintChoices.push(paint);
    select.hidden = true;
    select.after(group);
    let current;
    if (stacked) {
      current = el('button', 'choice-current');
      current.type = 'button';
      group.hidden = true;
      group.before(current);
      const wrap = el('div', 'choice-wrap');
      current.before(wrap);
      wrap.append(current, group);
      const open = show => { group.hidden = !show; current.setAttribute('aria-expanded', String(show)); };
      open(false);
      current.onclick = () => open(group.hidden);
      group.addEventListener('click', () => { open(false); current.focus(); });
      document.addEventListener('click', e => { if (!group.contains(e.target) && !current.contains(e.target)) open(false); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
    }
    paint();
  }
  const paintLobby = () => {
    paintChoices.forEach(paint => paint());
    const type = $('make-mode').value;
    $('secret-label').textContent = type === 'bridge' ? 'Start word' : type === 'reverse' ? 'Word to show' : 'Secret word';
    $('bridge-extra').hidden = type !== 'bridge';
    $('reverse-extra').hidden = type !== 'reverse';
  };
  $('make-mode').onchange = () => { paintLobby(); setNote($('make-note'), '', 'ok'); $('make-fallback').hidden = true; };
  // Capture phase: handle Bridge and Reverse here, leave classic to game.js.
  $('challenge-view').addEventListener('submit', async e => {
    if (!index) return;
    const open = e.target.id === 'open-challenge';
    const found = open && /#((bridge|reverse)[=~][\w~-]+)/.exec($('open-link').value);
    const type = $('make-mode').value;
    if (open ? !found : type === 'classic') return;
    e.preventDefault();
    e.stopPropagation();
    if (open) { $('open-link').value = ''; location.hash = found[1]; return; }
    const fail = text => setNote($('make-note'), text, 'error');
    const a = $('secret').value.trim().toLowerCase(), b = $('target').value.trim().toLowerCase();
    if (!index.has(a) || (type === 'bridge' && !index.has(b))) return fail('Use words from the word list.');
    let parts = [encode(a), $('picks').value];
    if (type === 'bridge') {
      LIMIT = Number($('strict').value);
      const route = a !== b && findRoute(index.get(a), index.get(b));
      if (!route) return fail('I found no route. Try other words or an easier setting.');
      if (route.length < 3) return fail('Those two are already too close.');
      parts = [encode(a), encode(b), LIMIT];
    }
    const url = link(type, parts);
    $('make-link').value = url;
    $('make-fallback').hidden = false;
    setNote($('make-note'), await writeClipboard(url) ? 'Link copied. Send it to your friend.' : 'Copy the link below.', 'ok');
  }, true);
  // Mode dropdown: open, close on choice, outside click or Escape.
  const toggle = $('mode-toggle'), menu = $('mode-menu');
  const openMenu = open => { menu.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); };
  toggle.onclick = () => openMenu(menu.hidden);
  menu.addEventListener('click', e => { if (e.target.closest('button')) openMenu(false); });
  document.addEventListener('click', e => { if (!e.target.closest('.mode-bar')) openMenu(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden) { openMenu(false); toggle.focus(); }
  });
})();
