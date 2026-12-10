// Calendar: replay any past daily puzzle. Loaded after game.js and modes.js.
(() => {
  const FIRST = Date.UTC(2026, 0, 1) / 86400000;
  const MONTHS = 'January February March April May June July August September October November December'.split(' ');
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const button = (cls, text, label) => {
    const b = make('button', cls, text);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    return b;
  };
  const open = button('cal-open', null, 'Play another day');
  open.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4"/></svg>';
  $('mode-toggle').after(open);
    // Friend's puzzles and the challenge lobby have no date, so no calendar there.
  const sync = () => { open.hidden = $('mode').textContent.startsWith('Friend'); };
  new MutationObserver(sync).observe($('mode'), { childList: true, characterData: true, subtree: true });
  sync();

  const sheet = make('dialog', 'share-sheet cal');
  sheet.setAttribute('aria-label', 'Pick a day');
  const panel = make('div', 'share-panel');
  const head = make('div', 'cal-head'), title = make('h2');
  const prev = button('cal-nav', '‹', 'Previous month'), next = button('cal-nav', '›', 'Next month');
  const grid = make('div', 'cal-grid'), legend = make('p', 'cal-legend');
  for (const [cls, text] of [['won', 'Solved'], ['lost', 'Gave up'], ['open', 'Started']]) legend.append(make('span', cls, text));
  const close = button('button button-quiet cal-close', 'Close');
  head.append(prev, title, next);
  panel.append(head, grid, legend, close);
  sheet.append(panel);
  document.body.append(sheet);

  const type = () => /^#(bridge|reverse)/.exec(location.hash)?.[1];
  const shownDay = () => Number(/(?:#d=|@)(\d+)/.exec(location.hash)?.[1]) || today();

  function status(day, game) {
    try {
      const s = JSON.parse(localStorage.getItem(`wc:${game || 'daily'}:${day}`));
      const list = game ? s.list : s.guesses;
      if (!s.over) return list.length ? 'open' : '';
      const won = game ? !s.gaveUp : list.at(-1) === secrets[day % secrets.length];
      return won ? 'won' : 'lost';
    } catch { return ''; }
  }

  let month; // first day of the month on screen, UTC
  function paint() {
    const y = month.getUTCFullYear(), m = month.getUTCMonth(), now = today();
    const start = month.getTime() / 86400000, days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    title.textContent = `${MONTHS[m]} ${y}`;
    prev.disabled = start <= FIRST;
    next.disabled = start + days > now;
    grid.replaceChildren(...'MTWTFSS'.split('').map(d => make('span', 'cal-week', d)));
    for (let n = 0; n < (month.getUTCDay() + 6) % 7; n++) grid.append(make('span'));
    for (let d = 1; d <= days; d++) {
      const day = start + d - 1;
      const state = status(day, type());
      const b = button(`cal-day ${state}`, d, `${d} ${MONTHS[m]}${state ? ', ' + state : ''}`);
      b.disabled = day > now || day < FIRST;
      if (day === now) b.classList.add('is-today');
      if (day === shownDay()) b.setAttribute('aria-current', 'date');
      b.onclick = () => {
        sheet.close();
        const game = type();
        location.hash = day === now ? game || '' : game ? `${game}@${day}` : `d=${day}`;
      };
      grid.append(b);
    }
  }
  const move = step => { month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + step, 1)); paint(); };
  prev.onclick = () => move(-1);
  next.onclick = () => move(1);
  close.onclick = () => sheet.close();
  sheet.onclick = e => { if (e.target === sheet) sheet.close(); };
  open.onclick = () => {
    if (!index) return;
    const d = new Date(shownDay() * 86400000);
    month = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    paint();
    sheet.showModal();
  };
})();
