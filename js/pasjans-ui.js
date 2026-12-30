/*
 * Pasjans (Klondike) — ekrany: menu, wybór poziomu, plansza (dotknięcie albo przeciągnięcie karty),
 * cofanie, podpowiedź, automatyczne kończenie, rekordy, statystyki, zasady.
 * Wspólne elementy (okna, profile, ustawienia) bierze z PAN.Kit (ui.js).
 */
(function (G) {
  'use strict';
  const PS = G.PAN.PS, S = G.PAN.Store;
  const K = () => G.PAN.Kit;
  const { rank, suit } = PS;
  const RK = PS.RANKS, SU = PS.SUITS;

  const LEVEL_DESC = {
    easy: 'Dobierasz po 1 karcie, talię możesz przeglądać bez końca, w talii jest joker 🃏. Każde rozdanie da się ułożyć – sprawdza to komputer.',
    medium: 'Dobierasz po 3 karty, talię możesz przeglądać bez końca, w talii jest joker 🃏. Każde rozdanie da się ułożyć – sprawdza to komputer.',
    hard: 'Dobierasz po 3 karty i możesz przejść przez talię najwyżej 3 razy. Bez jokera. Rozdanie jest losowe – nie zawsze da się je ułożyć.',
  };
  const HIST_MAX = 400, HIST_SAVE = 80;

  let pg = null; // bieżąca gra: { s, hist, elapsed, t0, hint, paused, busy, done }
  let timerId = 0;
  const data = () => K().data();
  const pd = () => data().pasjans;
  const prof = () => S.profile(data());

  function cardHTML(c, cls, style) {
    if (PS.isJ(c)) {
      return '<div class="card joker ' + (cls || '') + '" data-c="' + c + '"' + (style ? ' style="' + style + '"' : '') + '>' +
        '<span class="idx tl">★</span><span class="jk">🃏</span><span class="idx br">★</span></div>';
    }
    const r = rank(c), R = RK[r], Su = SU[suit(c)];
    const center = r >= 10 ? '<span class="face">' + R + '<i>' + Su + '</i></span>' : '<span class="pip">' + Su + '</span>';
    return '<div class="card ' + (PS.red(c) ? 'red' : 'black') + ' ' + (cls || '') + '" data-c="' + c + '"' + (style ? ' style="' + style + '"' : '') + '>' +
      '<span class="idx tl">' + R + '<i>' + Su + '</i></span>' + center + '<span class="idx br">' + R + '<i>' + Su + '</i></span></div>';
  }
  const cardLabel = (c) => (PS.isJ(c) ? '<b>🃏 jokera</b>' : '<b class="' + (PS.red(c) ? 'red' : '') + '">' + PS.label(c) + '</b>');
  const fmtTime = (ms) => { const t = Math.floor(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

  function savedGame() {
    const s = pd().saved;
    return s && s.name === prof().name ? s : null;
  }

  function stop() {
    if (pg) saveGame();
    clearInterval(timerId);
    pg = null;
  }

  /* ---------------- menu ---------------- */
  function menu() {
    const k = K();
    k.stopAll();
    k.view.name = 'pmenu';
    k.view.settingsBack = 'pMenu';
    const saved = savedGame();
    k.show(
      '<button class="back to-home" data-act="home" aria-label="Wybór gry">‹</button>' +
      '<div class="menu">' +
        '<div class="logo big p-logo"><div class="logo-cards">' + cardHTML(12 * 4 + 3, 'l') + cardHTML(0, 'm') + cardHTML(11 * 4, 'r') + '</div>' +
        '<h1>Pasjans</h1><p>gra w karty</p></div>' +
        '<nav class="menu-btns">' +
          (saved ? '<button class="btn primary" data-act="pResume">▶ Kontynuuj<small>' + PS.LEVEL_NAMES[saved.s.level] + ' · ' + saved.s.moves + ' ' + k.plural(saved.s.moves, 'ruch', 'ruchy', 'ruchów') + ' · ' + fmtTime(saved.elapsed) + '</small></button>' : '') +
          '<button class="btn ' + (saved ? '' : 'primary') + '" data-act="pSetup">Nowa gra</button>' +
          '<div class="row2"><button class="btn" data-act="pRecords">🏆 Rekordy</button><button class="btn" data-act="pStats">📊 Statystyki</button></div>' +
          '<div class="row2"><button class="btn" data-act="pRules">📖 Zasady</button><button class="btn" data-act="settings">⚙️ Ustawienia</button></div>' +
        '</nav>' +
      '</div>'
    );
  }

  function setup() {
    const k = K();
    k.view.name = 'psetup';
    const st = pd().settings;
    const seg = '<div class="seg">' + [['easy', 'Łatwy'], ['medium', 'Średni'], ['hard', 'Trudny']].map(([v, l]) =>
      '<button class="' + (st.level === v ? 'on' : '') + '" data-act="pSet" data-val="' + v + '">' + l + '</button>').join('') + '</div>';
    k.show(
      '<div class="page">' + k.header('Nowa gra', 'pMenu') +
      '<div class="scroll">' +
        '<div class="field"><span class="label">Poziom trudności</span>' + seg + '<small>' + LEVEL_DESC[st.level] + '</small></div>' +
        (savedGame() && savedGame().s.moves > 0 ? '<div class="field"><small>⚠️ Masz rozpoczętą grę – nowe rozdanie policzy ją jako nieułożoną.</small></div>' : '') +
        '<div class="field"><small>Grasz sam, bez przeciwników. Liczą się czas i liczba ruchów. Ruchy możesz cofać, a 💡 podpowiada następny krok.</small></div>' +
      '</div>' +
      '<div class="start"><button class="btn primary big" data-act="pStart">Rozdaj karty</button></div>' +
      '</div>'
    );
  }

  /* ---------------- gra ---------------- */
  /** Kończy (jako przegraną) poprzednią grę, jeśli ktoś w niej coś zrobił. */
  function abandonSaved() {
    const sv = savedGame();
    if (sv && sv.s.moves > 0) S.recordPasjans(data(), { level: sv.s.level, won: false, time: sv.elapsed, moves: sv.s.moves });
    pd().saved = null;
  }

  function startNew() {
    const k = K();
    const level = pd().settings.level;
    if (pg && pg.s.moves > 0 && !pg.done) S.recordPasjans(data(), { level: pg.s.level, won: false, time: elapsed(), moves: pg.s.moves });
    else if (!pg) abandonSaved();
    clearInterval(timerId);
    pg = null;
    k.closeOverlay();
    k.view.name = 'pgame';
    k.app.innerHTML = '<div class="game sol"><div class="shuffling">Tasuję karty…</div></div>';
    setTimeout(() => {
      const seed = (Date.now() ^ Math.floor(Math.random() * 4294967296)) >>> 0;
      const s = PS.newGame({ level, seed, maxNodes: 5000, tries: 60 });
      run({ s, hist: [], elapsed: 0 });
    }, 30);
  }

  function resume() {
    const sv = savedGame();
    if (!sv) return menu();
    run({ s: sv.s, hist: sv.hist || [], elapsed: sv.elapsed || 0 });
  }

  function run(st) {
    const k = K();
    k.stopAll();
    k.closeOverlay();
    k.view.name = 'pgame';
    pg = { s: st.s, hist: st.hist, elapsed: st.elapsed, t0: 0, hint: null, paused: false, busy: false, done: false };
    saveGame();
    render();
    clearInterval(timerId);
    timerId = setInterval(tick, 1000);
  }

  const running = () => pg && pg.t0 && !pg.paused && !pg.done && !document.hidden;
  const elapsed = () => (pg ? pg.elapsed + (pg.t0 ? Date.now() - pg.t0 : 0) : 0);
  function pauseClock() { if (pg && pg.t0) { pg.elapsed += Date.now() - pg.t0; pg.t0 = 0; } }
  function resumeClock() { if (pg && !pg.t0 && !pg.done && pg.s.moves > 0) pg.t0 = Date.now(); }
  function tick() {
    if (!pg) return;
    if (!running()) return;
    const el = K().$('.ptime');
    if (el) el.textContent = fmtTime(elapsed());
  }

  function saveGame() {
    if (!pg || pg.done) return;
    pd().saved = { name: prof().name, s: pg.s, hist: pg.hist.slice(-HIST_SAVE), elapsed: elapsed() };
    K().save();
  }

  /** Wykonuje ruch gracza (z zapisem do cofania). Zwraca true, gdy ruch był dozwolony. */
  function doMove(a, opts) {
    const g = pg;
    if (!g || g.done || !PS.canMove(g.s, a)) return false;
    g.hist.push(PS.clone(g.s));
    if (g.hist.length > HIST_MAX) g.hist.shift();
    const ev = PS.apply(g.s, a);
    g.hint = null; g.msg = null; g.dead = false;
    if (!g.t0) g.t0 = Date.now();
    // po odwróceniu talii sprawdź, czy z tej pozycji da się jeszcze wygrać
    if (ev.recycled) { const r = PS.solve(g.s, { maxNodes: 3000 }); g.dead = !r.solved && !r.limit; }
    render(opts);
    if (PS.won(g.s)) win();
    else saveGame();
    return true;
  }

  function undo() {
    const g = pg;
    if (!g || g.done || g.busy || !g.hist.length) return;
    const moves = g.s.moves;
    g.s = g.hist.pop();
    g.s.moves = moves + 1; // cofnięcie też liczy się jako ruch
    g.hint = null; g.msg = null; g.dead = false;
    render();
    saveGame();
  }

  async function autoFinish() {
    const g = pg, k = K();
    if (!g || g.busy || !PS.canAutoFinish(g.s)) return;
    g.busy = true;
    let a;
    while (pg === g && !g.done && (a = PS.autoFinishMove(g.s))) {
      doMove(a);
      await k.sleep(70);
    }
    g.busy = false;
  }

  function win() {
    const g = pg, k = K();
    pauseClock();
    g.done = true;
    clearInterval(timerId);
    const time = g.elapsed;
    const res = S.recordPasjans(data(), { level: g.s.level, won: true, time, moves: g.s.moves });
    pd().saved = null;
    k.save();
    k.confetti();
    setTimeout(() => {
      if (pg !== g) return;
      k.overlay('<div class="result-emoji">🏆</div><h3>Ułożone!</h3>' +
        '<p>Poziom ' + PS.LEVEL_NAMES[g.s.level] + ' · czas <b>' + fmtTime(time) + '</b> · ' + g.s.moves + ' ' + k.plural(g.s.moves, 'ruch', 'ruchy', 'ruchów') + '</p>' +
        res.news.map((t) => '<div class="newrec">⭐ ' + k.esc(t) + '</div>').join('') +
        '<div class="btns2"><button class="btn" data-act="pMenu">Menu</button><button class="btn primary" data-act="pStart">Nowe rozdanie</button></div>', true);
    }, 500);
  }

  /* --- podpowiedź --- */
  function findHint(s) {
    const r = PS.solve(s, { maxNodes: 6000 });
    if (r.solved && r.moves.length) return { a: r.moves[0], sure: true };
    // solver przejrzał wszystkie możliwości i nie znalazł wygranej – gra utknęła
    if (!r.solved && !r.limit) return { dead: true };
    // bez pewnego rozwiązania: prosta kolejność ruchów
    const moves = PS.legalMoves(s);
    let best = null, bs = -1;
    for (const a of moves) {
      let sc = 0;
      if (a.t === 'draw') sc = 10;
      else if (PS.isJ(PS.takeCards(s, a.from)[0])) continue; // jokera zostawiamy decyzji gracza
      else if (a.to.k === 'f') sc = a.from.k === 't' && s.tab[a.from.i].up.length === 1 && s.tab[a.from.i].down.length ? 90 : 60;
      else if (a.from.k === 't') {
        const t = s.tab[a.from.i];
        if (a.from.n === t.up.length && t.down.length) sc = 80;
        else continue; // przekładanie bez odsłaniania nic nie daje
      } else if (a.from.k === 'w') sc = 50;
      else continue;
      if (sc > bs) { bs = sc; best = a; }
    }
    return best ? { a: best, sure: false } : null;
  }

  function hintText(h) {
    if (!h || h.none) return 'Nie ma już żadnego ruchu. Cofnij albo zacznij nowe rozdanie.';
    if (h.dead) return DEAD;
    const a = h.a, s = pg.s;
    const unsure = h.sure ? '' : ' – ale nie widzę pewnej drogi do końca. Może trzeba cofnąć kilka ruchów.';
    if (a.t === 'draw') return (s.stock.length ? 'Dobierz z talii' : 'Odwróć talię') + unsure;
    const c = PS.takeCards(s, a.from)[0];
    if (PS.isJ(c) && a.to.k === 'f') return 'Odłóż jokera na stos bazowy – nie jest już potrzebny' + unsure;
    let where;
    if (a.to.k === 'f') where = 'na stos bazowy';
    else {
      const t = s.tab[a.to.i];
      where = t.up.length ? 'na ' + cardLabel(t.up[t.up.length - 1]) : 'na wolne miejsce';
    }
    return 'Przełóż ' + cardLabel(c) + (a.from.n > 1 ? ' (z kartami na niej)' : '') + ' ' + where + unsure;
  }
  const DEAD = 'Z tej pozycji nie da się już ułożyć pasjansa. Cofnij kilka ruchów albo zacznij nowe rozdanie.';

  /* --- rysowanie --- */
  function layout() {
    const k = K();
    const W = Math.min(k.app.clientWidth, 640);
    const gap = W < 400 ? 5 : 7;
    const cw = Math.min(72, Math.floor((W - 12 - gap * 6) / 7));
    const ch = Math.round(cw * 1.42);
    const H = k.app.clientHeight || window.innerHeight;
    const tabH = Math.max(ch * 2, H - 48 - 30 - ch - 18 - 74);
    return { W, gap, cw, ch, tabH, x0: Math.round((W - (cw * 7 + gap * 6)) / 2) };
  }

  function rects() {
    const m = new Map();
    for (const el of K().$$('.sol .card[data-c]')) m.set(el.dataset.c, el.getBoundingClientRect());
    return m;
  }

  function render(opts) {
    const g = pg, k = K();
    if (!g) return;
    const before = opts && opts.noAnim ? null : rects();
    const s = g.s, L = layout();
    const { cw, ch, gap, x0 } = L;
    const col = (i) => x0 + i * (cw + gap);
    const hint = g.hint && g.hint.a;
    const hintFrom = hint && hint.t === 'move' ? hint.from : null;
    const hintTo = hint && hint.t === 'move' ? hint.to : null;

    // górny rząd: talia, odkryte, stosy bazowe
    const stockCls = hint && hint.t === 'draw' ? ' hinted' : '';
    let top = '<div class="pslot stock' + stockCls + '" data-act="pDraw" style="left:' + col(0) + 'px">' +
      (s.stock.length ? k.backHTML() : '<span class="recyc">' + (PS.canRecycle(s) ? '↻' : '✕') + '</span>') + '</div>';
    const show = s.waste.slice(-Math.min(s.draw, s.waste.length));
    let wasteHTML = '';
    show.forEach((c, i) => {
      const isTop = i === show.length - 1;
      const cls = (isTop ? 'drag' : '') + (isTop && hintFrom && hintFrom.k === 'w' ? ' hinted' : '');
      wasteHTML += cardHTML(c, cls, 'left:' + Math.round(i * cw * 0.3) + 'px;z-index:' + (i + 1) + (isTop ? '' : ';pointer-events:none'));
    });
    top += '<div class="pslot waste" data-pile="w" style="left:' + col(1) + 'px">' + wasteHTML + '</div>';
    for (let f = 0; f < 4; f++) {
      const pile = s.found[f];
      const c = pile.length ? pile[pile.length - 1] : -1;
      const hl = (hintTo && hintTo.k === 'f' && hintTo.i === f) ? ' target' : '';
      top += '<div class="pslot found' + hl + '" data-pile="f' + f + '" style="left:' + col(3 + f) + 'px">' +
        '<span class="fs ' + (f < 2 ? 'red' : '') + '">' + SU[f] + '</span>' +
        (pile.length > 1 ? cardHTML(pile[pile.length - 2], '', 'pointer-events:none') : '') +
        (c >= 0 ? cardHTML(c, 'drag' + (hintFrom && hintFrom.k === 'f' && hintFrom.i === f ? ' hinted' : '')) : '') + '</div>';
    }

    // kolumny
    let tab = '';
    for (let i = 0; i < 7; i++) {
      const t = s.tab[i];
      const nUp = t.up.length, nDown = t.down.length;
      let dDown = Math.round(cw * 0.2), dUp = Math.round(cw * 0.56);
      const need = nDown * dDown + Math.max(0, nUp - 1) * dUp + ch;
      if (need > L.tabH) {
        const f = Math.max(0.25, (L.tabH - ch - nDown * dDown) / Math.max(1, (nUp - 1) * dUp));
        if (f < 1) dUp = Math.max(Math.round(cw * 0.2), Math.floor(dUp * f));
        const need2 = nDown * dDown + Math.max(0, nUp - 1) * dUp + ch;
        if (need2 > L.tabH) dDown = Math.max(3, Math.floor((L.tabH - ch - Math.max(0, nUp - 1) * dUp) / Math.max(1, nDown)));
      }
      const hl = hintTo && hintTo.k === 't' && hintTo.i === i ? ' target' : '';
      let cards = '';
      let y = 0;
      for (let j = 0; j < nDown; j++) { cards += '<div class="card back" style="top:' + y + 'px"></div>'; y += dDown; }
      for (let j = 0; j < nUp; j++) {
        const n = nUp - j;
        const hinted = hintFrom && hintFrom.k === 't' && hintFrom.i === i && n <= hintFrom.n;
        cards += cardHTML(t.up[j], 'drag' + (hinted ? ' hinted' : ''), 'top:' + y + 'px;z-index:' + (j + 2)).replace('<div class="card', '<div data-n="' + n + '" class="card');
        y += dUp;
      }
      tab += '<div class="pcol' + hl + '" data-pile="t' + i + '" style="left:' + col(i) + 'px;height:' + L.tabH + 'px">' +
        (!nDown && !nUp ? '<span class="empty-k">K</span>' : '') + cards + '</div>';
    }

    const moves = PS.legalMoves(s);
    let status = '';
    if (g.hint) status = '<span class="hint-text">💡 ' + hintText(g.hint) + '</span>';
    else if (g.msg) status = g.msg;
    else if (g.dead) status = '<span class="warn">⚠️ ' + DEAD + '</span>';
    else if (!moves.length && !g.done) status = 'Nie ma już ruchów. Cofnij albo zacznij nowe rozdanie.';
    else if (!s.jout && s.stock.concat(s.waste).includes(PS.JOKER)) status = 'W talii jest joker 🃏 – pasuje na każdą kartę.';
    else if (s.passesMax) status = 'Przejście przez talię ' + Math.min(s.passes + 1, s.passesMax) + ' z ' + s.passesMax;
    const actions =
      '<button class="btn" data-act="pUndo" ' + (g.hist.length && !g.done ? '' : 'disabled') + '>↶ Cofnij</button>' +
      '<button class="btn ic" data-act="pHint" aria-label="Podpowiedź" ' + (g.done ? 'disabled' : '') + '>💡</button>' +
      (PS.canAutoFinish(s) ? '<button class="btn primary" data-act="pAuto">Dokończ ✨</button>' : '<button class="btn" data-act="pNew">Nowe</button>');

    k.app.innerHTML =
      '<div class="game sol" style="--cw:' + cw + 'px">' +
        '<header class="g-top">' +
          '<button class="ic" data-act="pPause" aria-label="Menu">☰</button>' +
          '<div class="g-title">Pasjans · ' + PS.LEVEL_NAMES[s.level] + '</div>' +
          '<div class="pinfo"><span class="ptime">' + fmtTime(elapsed()) + '</span><small>' + s.moves + ' ' + k.plural(s.moves, 'ruch', 'ruchy', 'ruchów') + '</small></div>' +
        '</header>' +
        '<section class="ptop" style="height:' + (ch + 8) + 'px">' + top + '</section>' +
        '<section class="ptab">' + tab + '</section>' +
        '<div class="status">' + status + '</div>' +
        '<div class="actions">' + actions + '</div>' +
      '</div>';

    if (before && Element.prototype.animate) {
      const dur = (K().speed().anim || 300) * 0.6;
      for (const el of k.$$('.sol .card[data-c]')) {
        const r0 = before.get(el.dataset.c);
        if (!r0) continue;
        const r1 = el.getBoundingClientRect();
        const dx = r0.left - r1.left, dy = r0.top - r1.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        const z = el.style.zIndex;
        el.style.zIndex = 200 + (+z || 0);
        el.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: dur, easing: 'cubic-bezier(.25,.8,.3,1)' })
          .finished.then(() => { el.style.zIndex = z; }).catch(() => { el.style.zIndex = z; });
      }
    }
  }

  /* --- dotyk i przeciąganie --- */
  let drag = null;

  function sourceOf(el) {
    const pile = el.closest('[data-pile]');
    if (!pile) return null;
    const p = pile.dataset.pile;
    if (p === 'w') return { k: 'w' };
    if (p[0] === 'f') return { k: 'f', i: +p.slice(1) };
    return { k: 't', i: +p.slice(1), n: +el.dataset.n || 1 };
  }

  function targetAt(x, y) {
    const el = document.elementFromPoint(x, y);
    let pile = el && el.closest('.sol [data-pile]');
    if (!pile) {
      // obok kolumny: najbliższa w poziomie
      const cols = K().$$('.sol .pcol');
      for (const c of cols) { const r = c.getBoundingClientRect(); if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 20) { pile = c; break; } }
    }
    if (!pile) return null;
    const p = pile.dataset.pile;
    if (p[0] === 'f') return { k: 'f', i: +p.slice(1) };
    if (p[0] === 't') return { k: 't', i: +p.slice(1) };
    return null;
  }

  function onDown(e) {
    const g = pg;
    if (!g || g.done || g.busy || K().$('.overlay')) return;
    const el = e.target.closest('.sol .card.drag');
    if (!el) return;
    const from = sourceOf(el);
    if (!from) return;
    const cards = PS.takeCards(g.s, from);
    if (!cards.length) return;
    const els = cards.map((c) => K().$('.sol .card[data-c="' + c + '"]')).filter(Boolean);
    drag = { from, cards, els, x: e.clientX, y: e.clientY, moved: false, ghost: null, id: e.pointerId };
    e.preventDefault();
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (dx * dx + dy * dy < 49) return;
      drag.moved = true;
      const ghost = document.createElement('div');
      ghost.className = 'pghost';
      const r0 = drag.els[0].getBoundingClientRect();
      drag.gx = r0.left; drag.gy = r0.top;
      ghost.style.setProperty('--cw', K().$('.sol').style.getPropertyValue('--cw'));
      for (const el of drag.els) {
        const r = el.getBoundingClientRect();
        const c = el.cloneNode(true);
        c.style.left = (r.left - r0.left) + 'px';
        c.style.top = (r.top - r0.top) + 'px';
        c.style.zIndex = '';
        ghost.appendChild(c);
        el.classList.add('lifted');
      }
      document.body.appendChild(ghost);
      drag.ghost = ghost;
    }
    drag.ghost.style.transform = 'translate(' + (drag.gx + dx) + 'px,' + (drag.gy + dy) + 'px)';
    e.preventDefault();
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (d.ghost) d.ghost.remove();
    const g = pg;
    if (!g) return;
    if (!d.moved) {
      // dotknięcie: najlepsze miejsce
      if (PS.isJ(d.cards[0])) {
        g.msg = '🃏 Joker pasuje wszędzie – przeciągnij go na wybraną kolumnę albo na stos bazowy, żeby go odłożyć.';
        render({ noAnim: true });
        return;
      }
      const to = PS.autoTarget(g.s, d.from);
      if (!to || !doMove({ t: 'move', from: d.from, to })) shake(d.els);
      return;
    }
    let to = targetAt(e.clientX, e.clientY);
    if (to && to.k === 'f') to = { k: 'f', i: suit(d.cards[0]) };
    if (!to || !doMove({ t: 'move', from: d.from, to }, { noAnim: true })) {
      for (const el of d.els) el.classList.remove('lifted');
      render({ noAnim: true });
    }
  }

  function shake(els) {
    for (const el of els) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
  }

  document.addEventListener('pointerdown', onDown, { passive: false });
  document.addEventListener('pointermove', onMove, { passive: false });
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) { if (drag.ghost) drag.ghost.remove(); drag = null; render({ noAnim: true }); } });
  document.addEventListener('visibilitychange', () => {
    if (!pg) return;
    if (document.hidden) { pauseClock(); saveGame(); } else if (!pg.paused) resumeClock();
  });

  /* ---------------- rekordy i statystyki ---------------- */
  function records() {
    const k = K();
    k.view.name = 'precords';
    const tab = k.view.ptab || 'easy';
    const t = pd();
    let body;
    if (tab !== 'players') {
      const top = t.top[tab].slice(0, 10);
      body = top.length ? '<div class="list">' + top.map((e, i) =>
        '<div class="li ' + (i < 3 ? 'gold' : '') + '"><span class="n">' + (['🥇', '🥈', '🥉'][i] || i + 1) + '</span>' +
        '<span class="who"><b>' + k.esc(e.avatar) + ' ' + k.esc(e.name) + '</b><small>' + e.moves + ' ' + k.plural(e.moves, 'ruch', 'ruchy', 'ruchów') + ' · ' + k.fmtDate(e.date) + '</small></span>' +
        '<span class="sc">' + fmtTime(e.time) + '<small>czas</small></span></div>').join('') + '</div>' : '<div class="empty">Nie ma jeszcze ułożonych pasjansów na tym poziomie.</div>';
    } else {
      const ps = Object.entries(t.stats).filter(([, s]) => s.games > 0).sort((a, b) => b[1].wins - a[1].wins || a[1].games - b[1].games);
      const av = (name) => (data().profiles[name] || {}).avatar || '🙂';
      body = ps.length ? '<div class="list">' + ps.map(([name, s], i) =>
        '<div class="li ' + (i === 0 ? 'gold' : '') + '"><span class="n">' + (i + 1) + '</span>' +
        '<span class="who"><b>' + k.esc(av(name)) + ' ' + k.esc(name) + '</b><small>' + s.games + ' ' + k.plural(s.games, 'gra', 'gry', 'gier') + ' · ' + Math.round(100 * s.wins / s.games) + '% ułożonych</small></span>' +
        '<span class="sc">' + s.wins + '<small>' + k.plural(s.wins, 'ułożony', 'ułożone', 'ułożonych') + '</small></span></div>').join('') + '</div>' : '<div class="empty">Ranking pojawi się po pierwszej grze.</div>';
    }
    k.show('<div class="page">' + k.header('Rekordy – pasjans', 'pMenu') +
      '<div class="tabs">' + [['easy', 'Łatwy'], ['medium', 'Średni'], ['hard', 'Trudny'], ['players', 'Gracze']].map(([v, l]) => '<button class="' + (v === tab ? 'on' : '') + '" data-act="pTab" data-tab="' + v + '">' + l + '</button>').join('') + '</div>' +
      '<div class="scroll">' + body + '</div></div>');
  }

  function stats() {
    const k = K();
    k.view.name = 'pstats';
    const p = prof();
    const s = S.pStats(data(), p.name);
    const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '–');
    const tile = (v, l) => '<div class="tile"><b>' + v + '</b><span>' + l + '</span></div>';
    const hist = pd().history.filter((h) => h.name === p.name).slice(0, 20);
    k.show('<div class="page">' + k.header(k.esc(p.avatar) + ' ' + k.esc(p.name) + ' – pasjans', 'pMenu') + '<div class="scroll">' +
      '<div class="section-t">Gry</div>' +
      '<div class="tiles">' + tile(s.games, 'rozegrane') + tile(s.wins, 'ułożone 🏆') + tile(pct(s.wins, s.games), 'skuteczność') +
        tile(s.streak, 'obecna seria') + tile(s.bestStreak, 'najlepsza seria') + tile(fmtTime(s.time), 'czas gry') + '</div>' +
      '<div class="section-t">Według poziomu</div>' +
      '<div class="field"><table class="lv"><tr><th>Poziom</th><th>Gry</th><th>Ułożone</th><th>Czas</th><th>Ruchy</th></tr>' +
        ['easy', 'medium', 'hard'].map((l) => { const b = s.byLevel[l]; return '<tr><td>' + PS.LEVEL_NAMES[l] + '</td><td>' + b.m + '</td><td>' + b.w + ' (' + pct(b.w, b.m) + ')</td><td>' + (b.best === null ? '–' : fmtTime(b.best)) + '</td><td>' + (b.bestMoves === null ? '–' : b.bestMoves) + '</td></tr>'; }).join('') +
      '</table><small>Czas i ruchy – najlepsze ułożone gry.</small></div>' +
      '<div class="section-t">Ostatnie gry</div>' +
      (hist.length ? '<div class="list">' + hist.map((h) =>
        '<div class="li"><span class="n">' + (h.won ? '🏆' : '✗') + '</span><span class="who"><b>' + (h.won ? 'Ułożony' : 'Nieułożony') + '</b><small>' +
        PS.LEVEL_NAMES[h.level] + ' · ' + h.moves + ' ' + k.plural(h.moves, 'ruch', 'ruchy', 'ruchów') + ' · ' + k.fmtDate(h.date) + '</small></span><span class="sc">' + fmtTime(h.time) + '<small>czas</small></span></div>').join('') + '</div>'
        : '<div class="empty">Brak rozegranych gier.</div>') +
      '</div></div>');
  }

  function rulesHTML() {
    return '<div class="rules">' +
      '<h3>Cel gry</h3><p>Ułożyć wszystkie 52 karty na czterech <b>stosach bazowych</b> (prawy górny róg): każdy kolor osobno, od asa do króla.</p>' +
      '<h3>Plansza</h3><ul><li>Siedem <b>kolumn</b>: w kolejnych 1–7 kart, wierzchnia odkryta.</li>' +
        '<li><b>Talia</b> (lewy górny róg): dotknij jej, żeby odkryć kartę (na średnim i trudnym – trzy karty, grać można wierzchnią).</li>' +
        '<li>Gdy talia się skończy, dotknij pustego miejsca – odkryte karty wrócą do talii.</li></ul>' +
      '<h3>Ruchy</h3><ul><li>W kolumnach karty układa się <b>malejąco i na przemian kolorami</b> (czerwona na czarnej): np. 9♥ na 10♠.</li>' +
        '<li>Można przenosić całe ułożone ciągi kart.</li><li>Na puste miejsce w kolumnach można położyć tylko <b>króla</b> (z kartami na nim).</li>' +
        '<li>Gdy w kolumnie zostaną same zakryte karty, wierzchnia sama się odkrywa.</li>' +
        '<li>Kartę ze stosu bazowego można zdjąć z powrotem do kolumny.</li></ul>' +
      '<h3>Sterowanie</h3><ul><li><b>Dotknij</b> karty – sama trafi w najlepsze miejsce (najpierw stos bazowy).</li>' +
        '<li>Albo <b>przeciągnij</b> ją palcem tam, gdzie chcesz.</li><li><b>↶ Cofnij</b> cofa ruch, <b>💡</b> podpowiada następny, <b>Dokończ ✨</b> układa resztę, gdy wszystko jest odkryte.</li></ul>' +
      '<h3>Joker 🃏</h3><p>Na łatwym i średnim poziomie w talii jest jeden joker. Można go położyć na <b>dowolnej</b> odkrytej karcie albo na wolnym miejscu w kolumnach, a na niego – dowolną kartę. Gdy nie jest już potrzebny, przeciągnij go na stos bazowy – zniknie z gry. Jokera się przeciąga (dotknięcie go nie przenosi).</p>' +
      '<h3>Poziomy</h3><ul><li><b>Łatwy:</b> po 1 karcie z talii, bez limitu przejść, z jokerem, każde rozdanie da się ułożyć.</li>' +
        '<li><b>Średni:</b> po 3 karty, bez limitu przejść, z jokerem, każde rozdanie da się ułożyć.</li>' +
        '<li><b>Trudny:</b> po 3 karty, najwyżej 3 przejścia przez talię, bez jokera, rozdanie losowe – nie zawsze da się je ułożyć.</li></ul>' +
      '<h3>Gdy utkniesz</h3><p>Rozdanie, które da się ułożyć, może utknąć po niefortunnych ruchach. Po odwróceniu talii gra sprawdza, czy z danej pozycji da się jeszcze wygrać, i ostrzega, jeśli nie. Wtedy cofnij kilka ruchów – 💡 też to wykrywa.</p>' +
      '<h3>Wynik</h3><p>Liczą się czas (zegar rusza po pierwszym ruchu) i liczba ruchów; cofnięcie też jest ruchem. Gra przerwana nowym rozdaniem albo poddana liczy się jako nieułożona. Wyjście do menu zapisuje grę.</p>' +
      '</div>';
  }

  function rules() {
    const k = K();
    k.view.name = 'prules';
    k.show('<div class="page">' + k.header('Zasady – pasjans', 'pMenu') + '<div class="scroll">' + rulesHTML() + '</div></div>');
  }

  /* ---------------- akcje ---------------- */
  const actions = {
    pMenu() { menu(); },
    pSetup: setup,
    pStart: startNew,
    pResume: resume,
    pRecords: records,
    pStats: stats,
    pRules: rules,
    pTab(el) { K().view.ptab = el.dataset.tab; records(); },
    pSet(el) { pd().settings.level = el.dataset.val; K().save(); setup(); },
    pDraw() { if (pg && !pg.busy && !doMove({ t: 'draw' })) { const el = K().$('.stock'); if (el) shake([el]); } },
    pUndo: undo,
    pAuto: autoFinish,
    pHint() {
      const g = pg;
      if (!g || g.done) return;
      g.hint = findHint(g.s) || { none: true };
      render({ noAnim: true });
    },
    pNew() {
      if (!pg) return startNew();
      if (pg.s.moves === 0) return startNew();
      pauseClock(); pg.paused = true;
      K().confirmBox('Zacząć nowe rozdanie? Obecna gra policzy się jako nieułożona.', 'pStart', 'Nowe rozdanie');
    },
    pPause() {
      if (!pg) return;
      pauseClock(); pg.paused = true;
      K().overlay('<h3>Pauza</h3>' +
        '<button class="btn primary" data-act="pClosePause">Wróć do gry</button>' +
        '<button class="btn" data-act="pRulesIn">📖 Zasady</button>' +
        '<button class="btn" data-act="pStartNew">Nowe rozdanie<small>obecna gra liczy się jako nieułożona</small></button>' +
        '<button class="btn" data-act="pMenu">Wyjdź do menu<small>gra zostanie zapisana</small></button>');
    },
    pStartNew() { startNew(); },
    pClosePause() { K().closeOverlay(); unpause(); },
    pRulesIn() { K().overlay(rulesHTML() + '<button class="btn primary" data-act="pClosePause">Wróć do gry</button>'); },
  };

  function unpause() { if (pg) { pg.paused = false; resumeClock(); } }

  G.PAN.PUI = { menu, stop, render: () => render({ noAnim: true }), actions, savedMatch: savedGame, cardHTML, isPlaying: () => !!pg, unpause,
    _debug: { state: () => pg && pg.s, move: (a) => doMove(a) } }; // _debug – do testów w przeglądarce
})(window);
