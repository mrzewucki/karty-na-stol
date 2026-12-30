/*
 * Karty na stół — interfejs: ekrany, przebieg partii, animacje.
 */
(function (G) {
  'use strict';
  const P = G.PAN, M = P.Match, S = P.Store;
  const VERSION = '0.8.0';

  const app = document.getElementById('app');
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plural = (n, one, few, many) => {
    if (n === 1) return one;
    const d = n % 10, h = n % 100;
    return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  };
  const fmtDate = (t) => {
    const d = new Date(t);
    return d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  };

  const SPEEDS = {
    slow: { think: 1100, anim: 480, bubble: 2200, budget: 1.2 },
    normal: { think: 650, anim: 320, bubble: 1600, budget: 1 },
    fast: { think: 280, anim: 180, bubble: 1100, budget: 0.7 },
  };
  // Czas do namysłu komputera (ms) przy normalnym tempie.
  const AI_BUDGET = { easy: 0, medium: 220, hard: 700 };
  const LEVEL_DESC = {
    easy: 'Pozbywa się słabych kart, oszczędza mocne i w porę bierze ze stosu.',
    medium: 'Liczy karty i rozgrywa w myślach setki wariantów. Nie podgląda Twoich kart.',
    hard: 'Planuje kilka ruchów naprzód, przewiduje Twoje odpowiedzi i nie marnuje mocnych kart. Nie podgląda Twoich kart.',
  };
  const TIME_TITLE = { win: 'Wygrana na czas!', survived: 'Koniec czasu', loss: 'Koniec czasu – ostatnie miejsce' };
  const OUTCOME = {
    win: { emoji: '🏆', label: 'Wygrana', title: 'Wygrana!' },
    survived: { emoji: '👍', label: 'Bez PANA', title: 'Udało się uniknąć PANA' },
    loss: { emoji: '😵', label: 'PAN', title: 'Masz P‑A‑N…' },
  };

  let data = S.load();
  let game = null;   // bieżąca partia: { m, waiting, hint, bubbles, fast, toast }
  let view = { name: 'home', settingsBack: 'home', tab: 'top', newAvatar: S.AVATARS[0] };
  const sp = () => SPEEDS[data.settings.speed] || SPEEDS.normal;

  function applyTheme() {
    document.body.className = 'theme-' + data.settings.theme;
  }

  function show(html) {
    closeOverlay();
    app.innerHTML = html;
    app.scrollTop = 0;
  }

  /* ---------- karty ---------- */
  function cardHTML(c, cls, style) {
    const r = P.rank(c), s = P.suit(c);
    const R = P.RANKS[r], Su = P.SUITS[s];
    const center = r >= 2 && r <= 4 ? '<span class="face">' + R + '<i>' + Su + '</i></span>' : '<span class="pip">' + Su + '</span>';
    return '<div class="card ' + (P.isRed(c) ? 'red' : 'black') + ' ' + (cls || '') + '" data-c="' + c + '"' + (style ? ' style="' + style + '"' : '') + '>' +
      '<span class="idx tl">' + R + '<i>' + Su + '</i></span>' + center + '<span class="idx br">' + R + '<i>' + Su + '</i></span></div>';
  }
  const backHTML = () => '<div class="card back"></div>';

  let cardSize = null;
  function measure() {
    const probe = document.createElement('div');
    probe.className = 'card';
    probe.style.visibility = 'hidden';
    document.body.appendChild(probe);
    cardSize = { w: probe.offsetWidth, h: probe.offsetHeight };
    probe.remove();
  }
  addEventListener('resize', () => { cardSize = null; if (view.name === 'game' && game) renderGame(); });

  function jitter(c, j) {
    const rot = ((c * 37 + j * 11) % 17) - 8;
    const dx = ((c * 13 + j * 7) % 9) - 4;
    const dy = ((c * 5 + j * 3) % 7) - 3;
    return { rot, dx, dy };
  }

  /* ---------- wybór gry ---------- */
  const GAMES = [
    { id: 'pan', name: 'PAN', card: 0, players: '2–4 graczy', desc: 'Pozbądź się kart, zanim zbierzesz P‑A‑N.' },
  ];

  function savedMatch() {
    const prof = S.profile(data);
    return data.saved && !data.saved.over && data.saved.players[0].name === prof.name ? data.saved : null;
  }

  function home() {
    stopGame();
    view.name = 'home';
    view.settingsBack = 'home';
    const prof = S.profile(data);
    const saved = savedMatch();
    show(
      '<div class="menu">' +
        '<div class="logo"><div class="logo-cards">' + cardHTML(20, 'l') + cardHTML(0, 'm') + cardHTML(23, 'r') + '</div>' +
        '<h1>Karty na stół</h1><p>gry karciane</p></div>' +
        '<button class="profile-chip" data-act="settings">' + esc(prof.avatar) + ' ' + esc(prof.name) + ' ›</button>' +
        '<nav class="games"><span class="games-label">Wybierz grę</span>' +
          GAMES.map((gm) => '<button class="game-tile" data-act="openGame" data-game="' + gm.id + '">' +
            '<span class="gt-ico">' + cardHTML(gm.card) + '</span>' +
            '<span class="gt-txt"><b>' + gm.name + '</b><small>' + gm.desc + '</small>' +
            '<small class="gt-meta">' + gm.players + (gm.id === 'pan' && saved ? ' · <em>partia w toku</em>' : '') + '</small></span>' +
            '<span class="gt-go">›</span></button>').join('') +
          '<div class="game-tile soon"><span class="gt-ico">＋</span><span class="gt-txt"><b>Kolejne gry</b><small>wkrótce</small></span></div>' +
        '</nav>' +
        '<button class="btn" data-act="settings">⚙️ Ustawienia</button>' +
        '<div class="version">wersja ' + VERSION + '</div>' +
      '</div>'
    );
  }

  /* ---------- PAN: menu gry ---------- */
  function menu() {
    stopGame();
    view.name = 'menu';
    view.settingsBack = 'menu';
    const saved = savedMatch();
    show(
      '<button class="back to-home" data-act="home" aria-label="Wybór gry">‹</button>' +
      '<div class="menu">' +
        '<div class="logo big"><div class="logo-cards">' + cardHTML(20, 'l') + cardHTML(0, 'm') + cardHTML(23, 'r') + '</div>' +
        '<h1>PAN</h1><p>gra w karty</p></div>' +
        '<nav class="menu-btns">' +
          (saved ? '<button class="btn primary" data-act="resume">▶ Kontynuuj partię<small>' +
            saved.players.length + ' graczy · ' + M.LEVEL_NAMES[saved.level] + ' · rozdanie ' + saved.dealNo +
            (saved.timeLimit ? ' · ⏱ ' + (saved.timeUp ? 'ostatnie' : fmtClock(M.timeLeft(saved))) : '') + '</small></button>' : '') +
          '<button class="btn ' + (saved ? '' : 'primary') + '" data-act="setup">Nowa gra</button>' +
          '<div class="row2"><button class="btn" data-act="records">🏆 Rekordy</button>' +
          '<button class="btn" data-act="stats">📊 Statystyki</button></div>' +
          '<div class="row2"><button class="btn" data-act="rules">📖 Zasady</button>' +
          '<button class="btn" data-act="settings">⚙️ Ustawienia</button></div>' +
        '</nav>' +
        '<div class="version">wersja ' + VERSION + '</div>' +
      '</div>'
    );
  }

  function header(title, back) {
    return '<header class="bar"><button class="back" data-act="' + (back || 'menu') + '" aria-label="Wróć">‹</button><h2>' + title + '</h2></header>';
  }

  /* ---------- nowa gra ---------- */
  function setup() {
    view.name = 'setup';
    const st = data.settings;
    const n = st.players;
    const seg = (key, opts) => '<div class="seg">' + opts.map(([v, l]) =>
      '<button class="' + (String(st[key]) === String(v) ? 'on' : '') + '" data-act="set" data-key="' + key + '" data-val="' + v + '">' + l + '</button>').join('') + '</div>';
    show(
      '<div class="page">' + header('Nowa gra') +
      '<div class="scroll">' +
        '<div class="field"><span class="label">Liczba graczy</span>' + seg('players', [[2, '2'], [3, '3'], [4, '4']]) +
          '<div class="setup-preview">' + esc(S.profile(data).avatar) + ' ' + '🤖'.repeat(n - 1) + '</div>' +
          '<small>Ty i ' + (n - 1) + ' ' + plural(n - 1, 'komputer', 'komputery', 'komputerów') + '. Każdy dostaje ' + 24 / n + ' kart.</small></div>' +
        '<div class="field"><span class="label">Poziom komputera</span>' + seg('level', [['easy', 'Łatwy'], ['medium', 'Średni'], ['hard', 'Trudny']]) +
          '<small>' + LEVEL_DESC[st.level] + ' Punkty ×' + M.LEVEL_MULT[st.level] + '.</small></div>' +
        '<div class="field"><span class="label">Czas gry</span>' + seg('minutes', [[0, 'Bez limitu'], [7, '7 min'], [10, '10 min'], [15, '15 min']]) +
          '<small>' + (st.minutes ? 'Po ' + st.minutes + ' minutach bieżące rozdanie jest ostatnim. Wygrywa ten, kto ma najmniej literek. Zegar stoi w pauzie i między rozdaniami.' : 'Gra toczy się, aż ktoś zbierze P‑A‑N.') + '</small></div>' +
        '<div class="field row"><label>Wariant „piki cofane”<small>Gdy na wierzchu stosu wyląduje pik, kolejka wraca do poprzedniego gracza.</small></label>' +
          '<button class="toggle ' + (st.spadesBack ? 'on' : '') + '" data-act="toggle" data-key="spadesBack" aria-label="Piki cofane"></button></div>' +
      '</div>' +
      '<div class="start"><button class="btn primary big" data-act="start">Rozdaj karty</button></div>' +
      '</div>'
    );
  }

  /* ---------- partia ---------- */
  function stopGame() {
    if (game && game.waiting) game.waiting(null);
    if (game && game.clock) clearInterval(game.clock);
    game = null;
  }

  /* ---------- gra na czas ---------- */
  const fmtClock = (ms) => {
    const t = Math.ceil(ms / 1000);
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  };

  function clockHTML(m) {
    if (!m.timeLimit) return '<span class="ic"></span>';
    const left = M.timeLeft(m);
    return '<span class="clock' + (m.timeUp ? ' up' : left < 60000 ? ' low' : '') + '" id="clock">' + (m.timeUp ? '⏰ 0:00' : '⏱ ' + fmtClock(left)) + '</span>';
  }

  function startClock(g) {
    if (!g.m.timeLimit) return;
    let last = Date.now();
    g.clock = setInterval(() => {
      if (game !== g) { clearInterval(g.clock); return; }
      const t = Date.now();
      const dt = Math.min(t - last, 1000); // po uśpieniu telefonu nie doliczamy przerwy
      last = t;
      const s = g.m.state;
      if (g.paused || document.hidden || !s || s.done || g.m.over || view.name !== 'game') return;
      if (M.addTime(g.m, dt)) {
        g.toast = { text: '⏰ Czas minął! To rozdanie jest ostatnie.', until: Date.now() + 3500 };
        S.save(data);
        if (g.waiting) renderGame();
      }
      const el = $('#clock');
      if (el) {
        const html = clockHTML(g.m);
        if (el.outerHTML !== html) el.outerHTML = html;
      }
    }, 250);
  }

  function startNew() {
    const prof = S.profile(data);
    const st = data.settings;
    const m = M.create({ players: st.players, level: st.level, spadesBack: st.spadesBack, minutes: st.minutes, name: prof.name, avatar: prof.avatar });
    M.startDeal(m);
    data.saved = m;
    S.save(data);
    runGame(m);
  }

  function resume() {
    const m = data.saved;
    if (!m) return menu();
    if (m.state.done) {
      if (!m.state.closed) { m.state.closed = true; M.closeDeal(m); }
      if (m.over) { finishMatch(m); return; }
      M.startDeal(m);
    }
    runGame(m);
  }

  function runGame(m) {
    stopGame();
    closeOverlay();
    view.name = 'game';
    game = { m, waiting: null, hint: null, bubbles: {}, fast: false, toast: null };
    startClock(game);
    renderGame();
    loop(game);
  }

  async function loop(g) {
    while (game === g && !g.m.state.done) {
      const s = g.m.state;
      const p = s.turn;
      g.hint = null;
      renderGame();
      let move;
      if (p === 0) {
        move = await new Promise((res) => { g.waiting = res; });
        g.waiting = null;
        if (game !== g || !move) return;
      } else {
        const humanOut = s.out[0];
        const level = g.m.players[p].level;
        // Czas liczenia wlicza się w czas „namysłu”, żeby trudny komputer nie zwalniał gry.
        const budget = g.fast ? 6 : (AI_BUDGET[level] || 0) * sp().budget * (humanOut ? 0.5 : 1);
        if (!g.fast) await sleep(Math.max(0, sp().think * (humanOut ? 0.5 : 1) * (0.7 + Math.random() * 0.6) - budget));
        while (game === g && g.paused) await sleep(120);
        if (game !== g) return;
        move = P.AI.chooseMove(s, p, level, g.fast ? { budgetMs: 6, maxIter: 25 } : { budgetMs: budget });
      }
      await animateMove(g, p, move);
      if (game !== g) return;
      const ev = P.applyMove(s, move);
      onEvent(g, ev);
      S.save(data);
    }
    if (game !== g) return;
    renderGame();
    await sleep(g.fast ? 150 : 700);
    if (game !== g) return;
    endDeal(g);
  }

  function bubble(g, p, text, cls) {
    g.bubbles[p] = { text, cls: cls || '', until: Date.now() + sp().bubble * (g.fast ? 0.3 : 1) };
  }

  function onEvent(g, ev) {
    if (ev.t === 'draw') {
      bubble(g, ev.p, 'bierze ' + ev.cards.length);
    } else if (ev.cards.length > 1) {
      bubble(g, ev.p, ev.cards.length === 3 ? 'trzy dziewiątki!' : 'czwórka!');
    }
    if (ev.out) {
      bubble(g, ev.p, 'bez kart! 🎉');
    }
    if (ev.back) {
      const who = g.m.state.turn === 0 ? 'Ciebie' : esc(g.m.players[g.m.state.turn].name);
      g.toast = { text: '♠ Pik! Kolejka wraca: ' + who, until: Date.now() + 1500 };
    }
    if (ev.remis) {
      bubble(g, ev.remis.p, 'wykłada wszystko!');
    }
  }

  /* --- animacja lotu karty --- */
  async function animateMove(g, p, move) {
    if (g.fast || !Element.prototype.animate) return;
    const d = sp().anim;
    const pile = $('#pile');
    if (!pile) return;
    const pr = pile.getBoundingClientRect();
    const s = g.m.state;
    const flights = [];

    const fly = (c, fromRect, toRect, opts) => {
      const el = document.createElement('div');
      el.className = 'fly';
      el.innerHTML = cardHTML(c);
      document.body.appendChild(el);
      const w = pr.width, h = pr.height;
      const sx = fromRect.width / w;
      const x0 = fromRect.left + fromRect.width / 2 - w / 2, y0 = fromRect.top + fromRect.height / 2 - h / 2;
      const x1 = toRect.left + toRect.width / 2 - w / 2 + (opts.dx || 0), y1 = toRect.top + toRect.height / 2 - h / 2 + (opts.dy || 0);
      const s1 = opts.scale1 || 1;
      const anim = el.animate([
        { transform: 'translate(' + x0 + 'px,' + y0 + 'px) scale(' + sx + ') rotate(0deg)', opacity: opts.fadeIn ? 0.3 : 1 },
        { transform: 'translate(' + x1 + 'px,' + y1 + 'px) scale(' + s1 + ') rotate(' + (opts.rot || 0) + 'deg)', opacity: 1 },
      ], { duration: d, delay: opts.delay || 0, easing: 'cubic-bezier(.25,.8,.3,1)', fill: 'both' });
      // Limit czasu: wstrzymana animacja (np. aplikacja w tle) nie może zatrzymać gry.
      const limit = sleep(d + (opts.delay || 0) + 150);
      flights.push(Promise.race([anim.finished.catch(() => {}), limit]).then(() => el.remove()));
    };

    if (move.t === 'play') {
      const cards = P.playOrder(move);
      cards.forEach((c, i) => {
        let from;
        if (p === 0) {
          const el = $('.hand .card[data-c="' + c + '"]');
          from = el ? el.getBoundingClientRect() : pr;
          if (el) el.classList.add('gone');
        } else {
          const el = $('.opp[data-p="' + p + '"] .av');
          const r = el ? el.getBoundingClientRect() : pr;
          from = { left: r.left + r.width / 2 - pr.width * 0.2, top: r.top + r.height / 2 - pr.height * 0.2, width: pr.width * 0.4, height: pr.height * 0.4 };
        }
        const j = jitter(c, s.stack.length + i);
        fly(c, from, pr, { dx: j.dx, dy: j.dy, rot: j.rot, delay: i * 70 });
      });
    } else {
      const k = P.drawCount(s);
      const cards = s.stack.slice(s.stack.length - k);
      let to;
      if (p === 0) {
        const h = $('.hand');
        to = h ? h.getBoundingClientRect() : pr;
      } else {
        const el = $('.opp[data-p="' + p + '"]');
        to = el ? el.getBoundingClientRect() : pr;
      }
      // Zakryj na stosie zabierane karty.
      $$('#pile .card').slice(-k).forEach((el) => { el.style.visibility = 'hidden'; });
      cards.reverse().forEach((c, i) => {
        fly(c, pr, to, { scale1: p === 0 ? 0.8 : 0.35, delay: i * 80, rot: (i - 1) * 8 });
      });
    }
    await Promise.all(flights);
  }

  /* --- rysowanie stołu --- */
  function renderGame() {
    const g = game;
    if (!g) return;
    if (!cardSize) measure();
    const m = g.m, s = m.state, n = m.players.length;
    const now = Date.now();
    const myTurn = s.turn === 0 && !s.done && !s.out[0];
    const moves = myTurn ? P.legalMoves(s, 0) : [];
    const playable = new Set();
    for (const mv of moves) if (mv.t === 'play') for (const c of mv.cards) playable.add(c);
    const canDraw = moves.some((mv) => mv.t === 'draw');
    const mustDraw = myTurn && !playable.size;

    const lettersHTML = (pl) => '<span class="letters">' + M.LETTERS.map((L, i) => '<b class="' + (i < pl.letters ? 'on' : '') + '">' + L + '</b>').join('') + '</span>';

    // przeciwnicy
    let opps = '';
    for (let p = 1; p < n; p++) {
      const pl = m.players[p];
      const cnt = s.hands[p].length;
      const b = g.bubbles[p] && g.bubbles[p].until > now ? g.bubbles[p] : null;
      const thinking = s.turn === p && !s.done;
      opps += '<div class="opp ' + (thinking ? 'turn ' : '') + (s.out[p] ? 'out' : '') + '" data-p="' + p + '">' +
        '<div class="av">' + pl.avatar + '</div>' +
        '<div class="nm">' + esc(pl.name) + '</div>' +
        '<div class="backs">' + backHTML().repeat(Math.min(cnt, 9)) + '</div>' +
        '<div class="cnt">' + (s.out[p] ? 'bez kart' : thinking ? '<span class="thinking"><i></i><i></i><i></i></span>' : cnt + ' ' + plural(cnt, 'karta', 'karty', 'kart')) + '</div>' +
        lettersHTML(pl) +
        (b ? '<div class="bubble ' + b.cls + '">' + esc(b.text) + '</div>' : '') +
        '</div>';
    }

    // stos
    let pile = '<div class="slot"></div>';
    const from = Math.max(0, s.stack.length - 7);
    for (let j = from; j < s.stack.length; j++) {
      const c = s.stack[j];
      const jt = jitter(c, j);
      pile += cardHTML(c, '', 'transform: translate(' + jt.dx + 'px,' + jt.dy + 'px) rotate(' + jt.rot + 'deg)');
    }
    const top = P.topCard(s);
    const dirIcon = s.spadesBack ? '<span class="dir" title="Piki cofane">♠↺</span>' : '';

    // status
    let status;
    const humanOut = s.out[0];
    if (s.done) {
      status = s.remis ? 'Remis w tym rozdaniu!' : '<b>' + esc(m.players[s.loser].name) + '</b> zostaje z kartami';
    } else if (myTurn) {
      if (!s.stack.length) status = 'Masz <b>9♥</b>, zaczynasz! Dotknij jej.';
      else if (mustDraw) status = 'Nie masz czym przebić <b>' + P.cardLabel(top) + '</b>, weź karty.';
      else status = 'Twój ruch: karta od <b>' + P.RANKS[P.rank(top)] + '</b> w górę' + (canDraw ? ' albo weź karty' : '');
      if (g.hint && s.stack.length) status = '<span class="hint-text">💡 ' + hintText(g.hint) + '</span>';
    } else if (humanOut) {
      status = 'Jesteś bez kart 🎉 Czekamy, kto zostanie z kartami…';
    } else {
      status = esc(m.players[s.turn].name) + ' myśli…';
    }

    // przyciski
    let actions = '';
    if (myTurn) {
      const k = P.drawCount(s);
      const hintDraw = g.hint && g.hint.t === 'draw';
      actions += '<button class="btn draw ' + (mustDraw ? 'must primary ' : '') + (hintDraw ? 'hinted' : '') + '" data-act="draw" ' + (canDraw ? '' : 'disabled') + '>Weź ' + (k || 3) + ' ' + plural(k || 3, 'kartę', 'karty', 'kart') + '</button>';
      if (!mustDraw && s.stack.length) actions += '<button class="btn ic" data-act="hint" aria-label="Podpowiedź">💡</button>';
    } else if (humanOut && !s.done) {
      actions += '<button class="btn" data-act="skip">Pomiń dogrywkę ⏭</button>';
    }

    // ręka
    const hand = s.hands[0];
    const hintCards = g.hint && g.hint.t === 'play' ? new Set(g.hint.cards) : new Set();
    const W = Math.min(app.clientWidth - 16, 640);
    const cw = cardSize.w, ch = cardSize.h;
    let rows = [hand];
    let step = hand.length > 1 ? Math.min(cw * 0.78, (W - cw) / (hand.length - 1)) : 0;
    if (hand.length > 1 && step < cw * 0.34) {
      const half = Math.ceil(hand.length / 2);
      rows = [hand.slice(0, half), hand.slice(half)];
    }
    let handHTML = '';
    rows.forEach((row, ri) => {
      const st = row.length > 1 ? Math.min(cw * 0.78, (W - cw) / (row.length - 1)) : 0;
      const total = cw + st * (row.length - 1);
      const x0 = (W - total) / 2;
      row.forEach((c, i) => {
        const cls = [];
        if (myTurn) cls.push(playable.has(c) ? 'ok' : 'no');
        if (hintCards.has(c)) cls.push('hinted');
        const topPx = ri === 0 ? null : Math.round(16 + ch * 0.62);
        handHTML += cardHTML(c, cls.join(' '), 'left:' + Math.round(x0 + i * st) + 'px;' + (topPx !== null ? 'top:' + topPx + 'px;' : '') + 'z-index:' + (ri * 50 + i + 1));
      });
    });

    const me = m.players[0];
    const toast = g.toast && g.toast.until > now ? '<div class="toast">' + g.toast.text + '</div>' : '';

    app.innerHTML =
      '<div class="game">' +
        '<header class="g-top">' +
          '<button class="ic" data-act="pause" aria-label="Menu">☰</button>' +
          '<div class="g-title">Rozdanie <b>' + m.dealNo + '</b>' + (m.timeUp ? ' · <b class="last">ostatnie</b>' : '') + ' · ' + M.LEVEL_NAMES[m.level] + (m.spadesBack ? ' · piki cofane' : '') + '</div>' +
          clockHTML(m) +
        '</header>' +
        '<section class="opps">' + opps + '</section>' +
        '<section class="table">' + toast +
          '<div class="pile" id="pile">' + pile + '</div>' +
          '<div class="pile-info">Na stosie: <b>' + s.stack.length + '</b>' + dirIcon + '</div>' +
        '</section>' +
        '<div class="status">' + status + '</div>' +
        '<div class="actions">' + actions + '</div>' +
        '<section class="me ' + (myTurn ? 'turn ' : '') + (humanOut ? 'out' : '') + '">' +
          '<div class="me-bar"><span>' + esc(me.avatar) + '</span><span class="nm">' + esc(me.name) + '</span>' + lettersHTML(me) +
            '<span class="pts">' + me.points + ' pkt</span></div>' +
          '<div class="hand ' + (data.settings.hints ? 'hints ' : '') + (rows.length > 1 ? 'rows2' : '') + '" style="width:' + W + 'px">' + handHTML + '</div>' +
        '</section>' +
      '</div>';

    // odśwież dymki po ich wygaśnięciu
    clearTimeout(renderGame.t);
    const nextExpiry = Math.min(...Object.values(g.bubbles).map((b) => b.until).filter((u) => u > now), g.toast && g.toast.until > now ? g.toast.until : Infinity);
    if (isFinite(nextExpiry)) renderGame.t = setTimeout(() => { if (game === g && !$('.overlay')) renderGame(); }, nextExpiry - now + 30);
  }

  /* --- ruch gracza --- */
  function onCardTap(el) {
    const g = game;
    if (!g || !g.waiting) return;
    const c = +el.dataset.c;
    const s = g.m.state;
    const opts = P.legalMoves(s, 0).filter((mv) => mv.t === 'play' && mv.cards.includes(c));
    if (!opts.length) {
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      const st = $('.status');
      if (st && s.stack.length) st.innerHTML = P.cardLabel(c) + ' jest za słaba na <b>' + P.cardLabel(P.topCard(s)) + '</b>';
      return;
    }
    if (opts.length === 1 && opts[0].cards.length === 1) return submit(opts[0]);
    chooser(c, opts);
  }

  function submit(move) {
    const g = game;
    if (!g || !g.waiting) return;
    closeOverlay();
    g.waiting(move);
  }

  function moveLabel(mv) {
    if (mv.cards.length === 1) return 'Tylko ' + P.cardLabel(mv.cards[0]);
    const base = mv.cards.length === 3 ? 'Trzy dziewiątki' : 'Wszystkie cztery';
    if (mv.spadeTop === true) return base + ', pik na wierzchu<small>kolejka się cofa</small>';
    if (mv.spadeTop === false) {
      const top = P.playOrder(mv);
      return base + ', ' + P.cardLabel(top[top.length - 1]) + ' na wierzchu<small>bez cofania</small>';
    }
    return base + ': ' + mv.cards.map(P.cardLabel).join(' ');
  }

  function chooser(c, opts) {
    const g = game;
    g.choices = opts;
    overlay(
      '<h3>Co kładziesz?</h3>' +
      '<div class="chooser-cards">' + opts[opts.length - 1].cards.slice().sort((a, b) => a - b).map((x) => cardHTML(x)).join('') + '</div>' +
      opts.map((mv, i) => '<button class="btn ' + (mv.cards.length > 1 ? 'primary' : '') + '" data-act="choose" data-i="' + i + '">' + moveLabel(mv) + '</button>').join('') +
      '<button class="btn" data-act="close">Anuluj</button>'
    );
  }

  /** Podpowiedź słowami, np. „połóż 10♠”, „weź karty”, „połóż czwórkę, D♣ na wierzchu (bez cofania)”. */
  function hintText(mv) {
    if (mv.t === 'draw') return 'Weź karty';
    if (mv.cards.length === 1) return 'Połóż <b>' + P.cardLabel(mv.cards[0]) + '</b>';
    const what = mv.cards.length === 3 ? 'trzy dziewiątki' : 'czwórkę';
    if (mv.spadeTop === undefined) return 'Połóż ' + what;
    const top = P.playOrder(mv);
    return 'Połóż ' + what + ', <b>' + P.cardLabel(top[top.length - 1]) + '</b> na wierzchu' + (mv.spadeTop ? ' (kolejka się cofa)' : ' (bez cofania)');
  }

  function hint() {
    const g = game;
    if (!g || !g.waiting) return;
    g.hint = P.AI.chooseMove(g.m.state, 0, 'hard', { budgetMs: 700 });
    renderGame();
  }

  /* --- koniec rozdania i partii --- */
  function endDeal(g) {
    const m = g.m, s = m.state;
    if (!s.closed) { s.closed = true; g.summary = M.closeDeal(m); }
    const sum = g.summary || m.deals[m.deals.length - 1];
    S.save(data);
    showDealSummary(g, sum, m.over);
  }

  function placesHTML(m, order, extra) {
    const medals = ['🥇', '🥈', '🥉', '4.'];
    return '<ol class="places">' + order.map((p, i) => {
      const pl = m.players[p];
      return '<li class="' + (p === 0 ? 'me' : '') + '"><span class="md">' + (extra(p, i).medal || medals[i]) + '</span>' +
        '<span class="av">' + esc(pl.avatar) + '</span><span class="nm">' + esc(pl.name) + '</span>' +
        '<span class="xtra">' + extra(p, i).text + '</span></li>';
    }).join('') + '</ol>';
  }

  function showDealSummary(g, sum, matchOver) {
    const m = g.m;
    const n = m.players.length;
    let head;
    if (sum.remis) {
      head = '<div class="big-letter remis">=</div><p>Remis! ' + (sum.order[n - 1] === 0 ? 'Twoje ostatnie karty poszły' : 'Ostatnie karty gracza ' + esc(m.players[sum.order[n - 1]].name) + ' poszły') + ' jednym ruchem. Nikt nie dostaje literki.</p>';
    } else {
      const loser = m.players[sum.loser];
      head = '<div class="big-letter">' + sum.letter + '</div><p>' + (sum.loser === 0 ? 'Dostajesz' : esc(loser.name) + ' dostaje') + ' literkę <b>' + sum.letter + '</b>.</p>';
    }
    const list = placesHTML(m, sum.order, (p, i) => {
      const L = M.LETTERS.slice(0, m.players[p].letters).join('') || '–';
      return { medal: !sum.remis && i === n - 1 ? '🃏' : null, text: L };
    });
    overlay(
      '<h3>Koniec rozdania ' + sum.no + '</h3>' + head + list +
      (sum.points ? '<div class="gain">+' + sum.points + ' pkt</div>' : '') +
      '<button class="btn primary big" data-act="' + (matchOver ? 'matchOver' : 'nextDeal') + '">' + (matchOver ? 'Wynik partii' : 'Następne rozdanie') + '</button>',
      true
    );
  }

  function nextDeal() {
    const g = game;
    if (!g) return;
    closeOverlay();
    M.startDeal(g.m);
    g.fast = false;
    g.bubbles = {};
    S.save(data);
    loop(g);
  }

  function finishMatch(m) {
    const res = S.recordMatch(data, m);
    const r = m.result;
    const o = OUTCOME[r.outcome];
    view.name = 'game';
    if (r.outcome === 'win') confetti();
    const list = placesHTML(m, r.ranking, (p) => ({
      medal: p === r.loser ? '💀' : null,
      text: M.LETTERS.slice(0, m.players[p].letters).join('') || 'bez liter',
    }));
    overlay(
      '<div class="result-emoji">' + (r.timeUp ? '⏰' : o.emoji) + '</div>' +
      '<h3>' + (r.timeUp ? TIME_TITLE[r.outcome] : o.title) + '</h3>' +
      '<p>' + (r.surrendered ? 'Partia poddana.' : r.timeUp
        ? 'Czas minął. ' + (r.outcome === 'win' ? 'Masz najmniej literek!' : r.loser === 0 ? 'Masz najwięcej literek.' : esc(m.players[r.loser].name) + ' ma najwięcej literek.') + ' Rozdań: ' + r.deals + '.'
        : (r.loser === 0 ? 'Komplet literek.' : esc(m.players[r.loser].name) + ' ma komplet: P‑A‑N.') + ' Rozdań: ' + r.deals + '.') + '</p>' +
      list +
      '<div class="gain">' + r.score + ' pkt' + (r.bonus ? ' <small>(w tym premia ' + r.bonus + ')</small>' : '') + '</div>' +
      res.news.map((t) => '<div class="newrec">⭐ ' + esc(t) + '</div>').join('') +
      '<div class="btns2"><button class="btn" data-act="menu">Menu</button><button class="btn primary" data-act="rematch">Rewanż</button></div>',
      true
    );
    game = null;
  }

  function confetti() {
    const box = document.createElement('div');
    box.className = 'confetti';
    const colors = ['#f4c95d', '#c8102e', '#34c759', '#3a7bd5', '#fff'];
    for (let i = 0; i < 70; i++) {
      const c = document.createElement('i');
      c.style.left = Math.random() * 100 + '%';
      c.style.background = colors[i % colors.length];
      c.style.animationDuration = 1.8 + Math.random() * 1.8 + 's';
      c.style.animationDelay = Math.random() * 0.6 + 's';
      box.appendChild(c);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 4500);
  }

  /* --- pauza --- */
  function pause() {
    overlay(
      '<h3>Pauza</h3>' +
      '<button class="btn primary" data-act="close">Wróć do gry</button>' +
      '<button class="btn" data-act="rulesIn">📖 Zasady</button>' +
      '<button class="btn" data-act="menu">Wyjdź do menu<small>partia zostanie zapisana</small></button>' +
      '<button class="btn danger" data-act="surrender">Poddaj partię<small>liczy się jako przegrana</small></button>'
    );
  }

  function confirmBox(text, act, label) {
    overlay('<h3>Na pewno?</h3><p>' + text + '</p><div class="btns2"><button class="btn" data-act="close">Nie</button><button class="btn danger" data-act="' + act + '">' + label + '</button></div>', true);
  }

  /* ---------- okna ---------- */
  function overlay(html, center) {
    closeOverlay();
    const o = document.createElement('div');
    o.className = 'overlay' + (center ? ' center' : '');
    o.innerHTML = '<div class="sheet">' + html + '</div>';
    o.addEventListener('click', (e) => {
      if (e.target === o && !center) { closeOverlay(); if (game) game.paused = false; }
    });
    document.body.appendChild(o);
  }
  function closeOverlay() {
    $$('.overlay').forEach((o) => o.remove());
  }

  /* ---------- rekordy ---------- */
  function records() {
    view.name = 'records';
    const tab = view.tab;
    const tabs = [['top', 'Wyniki'], ['players', 'Gracze'], ['fame', 'Rekordy']];
    let body = '';
    if (tab === 'top') {
      const top = data.top.slice(0, 10);
      body = top.length ? '<div class="list">' + top.map((t, i) =>
        '<div class="li ' + (i < 3 ? 'gold' : '') + '"><span class="n">' + (['🥇', '🥈', '🥉'][i] || i + 1) + '</span>' +
        '<span class="who"><b>' + esc(t.avatar) + ' ' + esc(t.name) + '</b><small>' + OUTCOME[t.outcome].emoji + ' ' + t.players + ' graczy · ' + M.LEVEL_NAMES[t.level] + (t.minutes ? ' · ⏱ ' + t.minutes + ' min' : '') + ' · ' + t.deals + ' rozd. · ' + fmtDate(t.date) + '</small></span>' +
        '<span class="sc">' + t.score + '<small>pkt</small></span></div>').join('') + '</div>'
        : '<div class="empty">Nie ma jeszcze wyników.<br>Rozegraj pierwszą partię!</div>';
    } else if (tab === 'players') {
      const ps = Object.values(data.profiles).filter((p) => p.matches > 0)
        .sort((a, b) => b.wins - a.wins || (b.wins / b.matches) - (a.wins / a.matches) || b.bestScore - a.bestScore);
      body = ps.length ? '<div class="list">' + ps.map((p, i) =>
        '<div class="li ' + (i === 0 ? 'gold' : '') + '"><span class="n">' + (i + 1) + '</span>' +
        '<span class="who"><b>' + esc(p.avatar) + ' ' + esc(p.name) + '</b><small>' + p.matches + ' ' + plural(p.matches, 'partia', 'partie', 'partii') + ' · ' + Math.round(100 * p.wins / p.matches) + '% wygranych · rekord ' + p.bestScore + '</small></span>' +
        '<span class="sc">' + p.wins + '<small>' + plural(p.wins, 'wygrana', 'wygrane', 'wygranych') + '</small></span></div>').join('') + '</div>'
        : '<div class="empty">Ranking pojawi się po pierwszej partii.</div>';
    } else {
      const ps = Object.values(data.profiles);
      const best = (f, better) => ps.reduce((acc, p) => { const v = f(p); return v !== null && v > 0 && (!acc || better(v, acc.v)) ? { v, p } : acc; }, null);
      const gt = (a, b) => a > b, lt = (a, b) => a < b;
      const fame = [
        ['Najwyższy wynik', best((p) => p.bestScore, gt), (v) => v + ' pkt'],
        ['Najdłuższa seria wygranych', best((p) => p.bestStreak, gt), (v) => v + ' z rzędu'],
        ['Najszybsza wygrana', best((p) => p.fastestWin, lt), (v) => v + ' ' + plural(v, 'rozdanie', 'rozdania', 'rozdań')],
        ['Najwięcej wygranych', best((p) => p.wins, gt), (v) => v + ' ' + plural(v, 'partia', 'partie', 'partii')],
        ['Pogromca trudnych', best((p) => p.byLevel.hard.w, gt), (v) => v + ' na trudnym'],
        ['Najwięcej rozegranych', best((p) => p.matches, gt), (v) => v + ' ' + plural(v, 'partia', 'partie', 'partii')],
        ['Najwięcej 1. miejsc w rozdaniu', best((p) => p.dealWins, gt), (v) => v + ' ' + plural(v, 'raz', 'razy', 'razy')],
        ['Najwięcej punktów łącznie', best((p) => p.points, gt), (v) => v + ' pkt'],
      ];
      body = '<div class="fame">' + fame.map(([t, b, f]) =>
        '<div class="tile"><span>' + t + '</span>' + (b ? '<b>' + f(b.v) + '</b><em>' + esc(b.p.avatar) + ' ' + esc(b.p.name) + '</em>' : '<b>–</b><em>jeszcze nikt</em>') + '</div>').join('') + '</div>';
    }
    show('<div class="page">' + header('Rekordy') +
      '<div class="tabs">' + tabs.map(([k, l]) => '<button class="' + (k === tab ? 'on' : '') + '" data-act="tab" data-tab="' + k + '">' + l + '</button>').join('') + '</div>' +
      '<div class="scroll">' + body + '</div></div>');
  }

  /* ---------- statystyki ---------- */
  function stats() {
    view.name = 'stats';
    const p = S.profile(data);
    const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '–');
    const tile = (v, l) => '<div class="tile"><b>' + v + '</b><span>' + l + '</span></div>';
    const hist = data.history.filter((h) => h.name === p.name).slice(0, 20);
    show('<div class="page">' + header(esc(p.avatar) + ' ' + esc(p.name)) +
      '<div class="scroll">' +
        '<div class="section-t">Partie</div>' +
        '<div class="tiles">' + tile(p.matches, 'rozegrane') + tile(p.wins, 'wygrane 🏆') + tile(pct(p.wins, p.matches), 'skuteczność') +
          tile(p.survived, 'ocalałe 👍') + tile(p.losses, 'przegrane') + tile(p.bestScore, 'rekord pkt') + '</div>' +
        '<div class="section-t">Rozdania</div>' +
        '<div class="tiles">' + tile(p.deals, 'rozegrane') + tile(p.dealWins, '1. miejsce') + tile(p.letters, 'literki') +
          tile(p.remisy, 'remisy') + tile(p.streak, 'obecna seria') + tile(p.bestStreak, 'najlepsza seria') + '</div>' +
        '<div class="section-t">Według poziomu</div>' +
        '<div class="field"><table class="lv"><tr><th>Poziom</th><th>Partie</th><th>Wygrane</th><th>PAN</th><th>%</th></tr>' +
          ['easy', 'medium', 'hard'].map((l) => { const b = p.byLevel[l]; return '<tr><td>' + M.LEVEL_NAMES[l] + '</td><td>' + b.m + '</td><td>' + b.w + '</td><td>' + b.l + '</td><td>' + pct(b.w, b.m) + '</td></tr>'; }).join('') +
        '</table></div>' +
        '<div class="section-t">Ostatnie partie</div>' +
        (hist.length ? '<div class="list">' + hist.map((h) =>
          '<div class="li"><span class="n">' + OUTCOME[h.outcome].emoji + '</span><span class="who"><b>' + OUTCOME[h.outcome].label + (h.surrendered ? ' (poddana)' : '') + '</b><small>' +
          h.players + ' graczy · ' + M.LEVEL_NAMES[h.level] + (h.minutes ? ' · ⏱ ' + h.minutes + ' min' : '') + ' · ' + h.deals + ' rozd. · literki: ' + (M.LETTERS.slice(0, h.letters).join('') || '–') + ' · ' + fmtDate(h.date) + '</small></span>' +
          '<span class="sc">' + h.score + '<small>pkt</small></span></div>').join('') + '</div>' : '<div class="empty">Brak rozegranych partii.</div>') +
      '</div></div>');
  }

  /* ---------- zasady ---------- */
  function rulesHTML() {
    return '<div class="rules">' +
      '<h3>Cel gry</h3><p>Pozbyć się wszystkich kart. Kto zostanie z kartami jako ostatni, dostaje literkę: najpierw <b>P</b>, potem <b>A</b>, potem <b>N</b>. Kto zbierze całego <b>PANA</b>, przegrywa partię.</p>' +
      '<h3>Karty</h3><p>Gra się talią 24 kart: od dziewiątki do asa. Starszeństwo: 9, 10, W (walet), D (dama), K (król), A (as). Kolor nie ma znaczenia. Karty rozdaje się po równo: przy 2 graczach po 12, przy 3 po 8, przy 4 po 6.</p>' +
      '<h3>Przebieg</h3><ul>' +
        '<li>Zaczyna gracz z <b>9♥</b> i kładzie ją na stół. Może też od razu położyć wszystkie cztery dziewiątki.</li>' +
        '<li>Gracze ruszają się po kolei, zgodnie z ruchem wskazówek zegara.</li>' +
        '<li>Na stos kładzie się <b>jedną kartę</b> albo <b>cztery karty tej samej wartości</b>, nie słabsze niż karta na wierzchu. Na damę można dać damę, króla albo asa.</li>' +
        '<li>Gdy na stosie leży sama 9♥, można dołożyć naraz trzy pozostałe dziewiątki.</li>' +
        '<li>Kto nie może albo nie chce położyć karty, <b>bierze 3 wierzchnie karty</b> ze stosu. 9♥ nigdy nie jest brana: przy małym stosie bierze się wszystko oprócz niej.</li>' +
      '</ul>' +
      '<h3>Remis</h3><p>Jeśli ostatni gracz z kartami może jednym ruchem wyłożyć całą rękę (jedną kartę albo czwórkę), robi to i nikt nie dostaje literki.</p>' +
      '<h3>Gra na czas</h3><p>Możesz wybrać czas gry: 7, 10 albo 15 minut. Zegar odlicza tylko czas rozdań (stoi w pauzie i między rozdaniami). Gdy czas minie, bieżące rozdanie jest dogrywane do końca i partia się kończy. Wygrywa ten, kto ma najmniej literek, a przy równej liczbie – kto zajmował lepsze miejsca w rozdaniach. Przegrywa ostatni w tej kolejności. Jeśli ktoś wcześniej zbierze P‑A‑N, partia kończy się od razu.</p>' +
      '<h3>Wariant „piki cofane”</h3><p>Gdy na wierzchu stosu wyląduje pik (wyłożony albo odkryty po wzięciu kart), kolejka wraca do poprzedniego gracza. Kładąc kilka kart naraz (czwórkę albo trzy dziewiątki), sam wybierasz, czy pik ląduje na wierzchu i cofa kolejkę, czy pod inną kartą, i wtedy gra idzie dalej normalnie.</p>' +
      '<h3>Punkty</h3><p>Za każde rozdanie bez literki dostajesz punkty: im wcześniej się pozbędziesz kart, tym więcej. Na koniec partii jest premia za uniknięcie PANA i duża premia za partię bez żadnej literki. Wyższy poziom komputera i więcej graczy dają mnożnik.</p>' +
      '<p class="note">Cała talia jest rozdawana po równo. W wariancie z pikami liczy się karta, która po ruchu leży na wierzchu stosu.</p>' +
      '<h3>Wskazówki</h3><ul><li>Słabe karty wyrzucaj, póki stos jest niski.</li><li>Czasem warto samemu wziąć karty, jeśli na wierzchu leżą asy i króle: dostajesz mocne karty, a stos się obniża.</li><li>💡 podpowiada ruch, który wybrałby trudny komputer.</li></ul>' +
      '</div>';
  }
  function rules() {
    view.name = 'rules';
    show('<div class="page">' + header('Zasady') + '<div class="scroll">' + rulesHTML() + '</div></div>');
  }

  /* ---------- ustawienia ---------- */
  function settings() {
    view.name = 'settings';
    const st = data.settings;
    const seg = (key, opts) => '<div class="seg">' + opts.map(([v, l]) =>
      '<button class="' + (st[key] === v ? 'on' : '') + '" data-act="set" data-key="' + key + '" data-val="' + v + '">' + l + '</button>').join('') + '</div>';
    const profs = Object.values(data.profiles);
    show('<div class="page">' + header('Ustawienia', view.settingsBack) + '<div class="scroll">' +
      '<div class="field"><span class="label">Profile graczy na tym telefonie</span><div class="profiles">' +
        profs.map((p) => '<div class="prof ' + (p.name === data.profile ? 'on' : '') + '">' +
          '<button class="nm" data-act="profile" data-name="' + esc(p.name) + '"><span class="av">' + esc(p.avatar) + '</span> ' + esc(p.name) + '</button>' +
          '<button class="ren" data-act="renProfile" data-name="' + esc(p.name) + '" aria-label="Zmień imię">✎</button>' +
          (profs.length > 1 ? '<button class="del" data-act="delProfile" data-name="' + esc(p.name) + '" aria-label="Usuń">✕</button>' : '') + '</div>').join('') +
      '</div>' +
      '<div class="addprof"><input id="newName" maxlength="16" placeholder="Nowy gracz – imię" autocomplete="off"><button class="btn primary" data-act="addProfile">Dodaj</button></div>' +
      '<div class="avatars">' + S.AVATARS.map((a) => '<button class="' + (a === view.newAvatar ? 'on' : '') + '" data-act="avatar" data-a="' + a + '">' + a + '</button>').join('') + '</div>' +
      '<small>Każdy gracz ma osobne statystyki. Wybierz awatar, wpisz imię i dodaj. Dotknij aktywnego gracza, by zmienić mu awatar na zaznaczony, a ✎, by zmienić imię.</small></div>' +
      '<div class="field row"><label>Podświetlaj dozwolone karty</label><button class="toggle ' + (st.hints ? 'on' : '') + '" data-act="toggle" data-key="hints"></button></div>' +
      '<div class="field"><span class="label">Tempo komputera</span>' + seg('speed', [['slow', 'Wolno'], ['normal', 'Normalnie'], ['fast', 'Szybko']]) + '</div>' +
      '<div class="field"><span class="label">Kolor stołu</span>' + seg('theme', [['green', 'Zielony'], ['navy', 'Granat'], ['wine', 'Bordo'], ['wood', 'Drewno']]) + '</div>' +
      '<button class="btn danger" data-act="askReset">Usuń wszystkie wyniki i graczy</button>' +
      '<p class="hint" style="text-align:center;margin-top:14px">Karty na stół ' + VERSION + ' · dane zapisywane tylko na tym urządzeniu</p>' +
    '</div></div>');
  }

  /* ---------- obsługa dotknięć ---------- */
  const actions = {
    home, menu, setup, records, stats, rules, settings, resume,
    openGame() { menu(); },
    rematch: startNew,
    start: startNew,
    set(el) {
      const k = el.dataset.key;
      let v = el.dataset.val;
      if (k === 'players' || k === 'minutes') v = +v;
      data.settings[k] = v;
      S.save(data);
      applyTheme();
      (view.name === 'setup' ? setup : settings)();
    },
    toggle(el) {
      const k = el.dataset.key;
      data.settings[k] = !data.settings[k];
      S.save(data);
      applyTheme();
      (view.name === 'setup' ? setup : settings)();
    },
    tab(el) { view.tab = el.dataset.tab; records(); },
    draw() { submit({ t: 'draw' }); },
    hint,
    choose(el) { const g = game; if (g && g.choices) submit(g.choices[+el.dataset.i]); },
    close() { closeOverlay(); if (game) game.paused = false; },
    pause() { if (game) game.paused = true; pause(); },
    skip() { if (game) { game.fast = true; renderGame(); } },
    nextDeal,
    matchOver() { if (game) finishMatch(game.m); },
    surrender() { confirmBox('Poddanie partii liczy się jako przegrana.', 'doSurrender', 'Poddaj'); },
    doSurrender() {
      const g = game;
      if (!g) return menu();
      const m = g.m;
      stopGame();
      M.surrender(m);
      finishMatch(m);
    },
    rulesIn() { overlay('<div class="rules">' + rulesHTML() + '</div><button class="btn primary" data-act="close">Wróć do gry</button>'); },
    profile(el) {
      const name = el.dataset.name;
      if (name === data.profile) {
        // zmiana awatara aktywnego gracza
        const p = S.profile(data);
        p.avatar = view.newAvatar;
        if (data.saved && data.saved.players[0].name === p.name) data.saved.players[0].avatar = p.avatar;
      } else {
        data.profile = name;
      }
      S.save(data);
      settings();
    },
    avatar(el) { view.newAvatar = el.dataset.a; const inp = $('#newName'); const keep = inp ? inp.value : ''; settings(); if (keep) $('#newName').value = keep; },
    addProfile() {
      const err = S.addProfile(data, $('#newName').value, view.newAvatar);
      if (err) { overlay('<p>' + err + '</p><button class="btn" data-act="close">OK</button>', true); return; }
      settings();
    },
    renProfile(el) {
      view.renName = el.dataset.name;
      overlay('<h3>Zmień imię</h3>' +
        '<input id="renName" class="ren-input" maxlength="16" autocomplete="off" value="' + esc(view.renName) + '">' +
        '<p class="ren-err"></p>' +
        '<div class="btns2"><button class="btn" data-act="close">Anuluj</button><button class="btn primary" data-act="doRenProfile">Zapisz</button></div>', true);
      const inp = $('#renName');
      inp.focus();
      inp.select();
    },
    doRenProfile() {
      const err = S.renameProfile(data, view.renName, $('#renName').value);
      if (err) { $('.ren-err').textContent = err; return; }
      settings();
    },
    delProfile(el) { view.delName = el.dataset.name; confirmBox('Usunąć gracza ' + esc(el.dataset.name) + ' i wszystkie jego wyniki?', 'doDelProfile', 'Usuń'); },
    doDelProfile() { S.removeProfile(data, view.delName); settings(); },
    askReset() { confirmBox('Wszystkie wyniki, rekordy i gracze zostaną usunięci.', 'doReset', 'Usuń'); },
    doReset() { stopGame(); data = S.resetAll(); applyTheme(); settings(); },
  };

  document.addEventListener('click', (e) => {
    const card = e.target.closest('.hand .card');
    if (card) { onCardTap(card); return; }
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const fn = actions[t.dataset.act];
    if (fn) fn(t);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'newName') actions.addProfile();
    if (e.key === 'Enter' && e.target.id === 'renName') actions.doRenProfile();
  });
  // zapis przy chowaniu aplikacji
  document.addEventListener('visibilitychange', () => { if (document.hidden) S.save(data); });

  applyTheme();
  home();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  G.PAN.UI = { VERSION };
})(window);
