/*
 * Makao — ekrany: menu gry, nowa partia, stół, tabela wyników, rekordy, statystyki, zasady.
 * Wspólne elementy (okna, profile, ustawienia) bierze z PAN.Kit (ui.js).
 */
(function (G) {
  'use strict';
  const MK = G.PAN.MK, AI = G.PAN.MKAI, S = G.PAN.Store;
  const K = () => G.PAN.Kit;
  const { rank, suit } = MK;
  const SU = MK.SUITS, RK = MK.RANKS;
  const suitHTML = (s) => '<span class="su ' + (s < 2 ? 'red' : 'black') + '">' + SU[s] + '</span>';
  const cardLabel = (c) => '<b class="' + (MK.isRed(c) ? 'red' : '') + '">' + MK.label(c) + '</b>';

  const LEVEL_DESC = {
    easy: 'Pozbywa się kart prostymi regułami, broni się, czasem zapomina powiedzieć „makao”.',
    medium: 'Rozgrywa w myślach setki wariantów rozdania. Nie podgląda Twoich kart.',
    hard: 'Gra dłużej w myślach, pamięta, kto czego nie miał, i pilnuje punktów karnych. Nie podgląda Twoich kart.',
  };
  const AI_BUDGET = { easy: 0, medium: 220, hard: 700 };
  const OUT = {
    win: { emoji: '🏆', title: 'Wygrana!' },
    middle: { emoji: '👍', title: 'Nieźle!' },
    loss: { emoji: '😵', title: 'Tym razem się nie udało' },
  };

  let mg = null; // bieżąca partia: { m, waiting, bubbles, toast, sel, pick, makao, hint, paused }
  const data = () => K().data();
  const md = () => data().makao;
  const prof = () => S.profile(data());
  const sp = () => K().speed();
  const meOf = (m) => m.seats.indexOf(0);

  /* ---------- karty 52 ---------- */
  function cardHTML(c, cls, style) {
    const r = rank(c), R = RK[r], Su = SU[suit(c)];
    const center = r >= MK.JACK && r <= MK.KING ? '<span class="face">' + R + '<i>' + Su + '</i></span>' : '<span class="pip">' + Su + '</span>';
    return '<div class="card ' + (MK.isRed(c) ? 'red' : 'black') + ' ' + (cls || '') + '" data-c="' + c + '"' + (style ? ' style="' + style + '"' : '') + '>' +
      '<span class="idx tl">' + R + '<i>' + Su + '</i></span>' + center + '<span class="idx br">' + R + '<i>' + Su + '</i></span></div>';
  }

  function savedMatch() {
    const s = md().saved;
    return s && !s.over && s.players[0].name === prof().name ? s : null;
  }

  function stop() {
    if (mg && mg.waiting) mg.waiting(null);
    mg = null;
  }

  /* ---------------- menu ---------------- */
  function menu() {
    const k = K();
    k.stopAll();
    k.view.name = 'mmenu';
    k.view.settingsBack = 'mMenu';
    const saved = savedMatch();
    k.show(
      '<button class="back to-home" data-act="home" aria-label="Wybór gry">‹</button>' +
      '<div class="menu">' +
        '<div class="logo big m-logo"><div class="logo-cards">' + cardHTML(9 * 4 + 2, 'l') + cardHTML(12 * 4 + 3, 'm') + cardHTML(0, 'r') + '</div>' +
        '<h1>Makao</h1><p>gra w karty</p></div>' +
        '<nav class="menu-btns">' +
          (saved ? '<button class="btn primary" data-act="mResume">▶ Kontynuuj partię<small>' + saved.players.length + ' graczy · ' +
            MK.LEVEL_NAMES[saved.level] + ' · rozdanie ' + saved.dealNo + ' · masz ' + saved.players[0].score + ' pkt</small></button>' : '') +
          '<button class="btn ' + (saved ? '' : 'primary') + '" data-act="mSetup">Nowa gra</button>' +
          '<div class="row2"><button class="btn" data-act="mRecords">🏆 Rekordy</button><button class="btn" data-act="mStats">📊 Statystyki</button></div>' +
          '<div class="row2"><button class="btn" data-act="mRules">📖 Zasady</button><button class="btn" data-act="settings">⚙️ Ustawienia</button></div>' +
        '</nav>' +
      '</div>'
    );
  }

  function setup() {
    const k = K();
    k.view.name = 'msetup';
    const st = md().settings;
    const seg = (key, opts) => '<div class="seg">' + opts.map(([v, l]) =>
      '<button class="' + (String(st[key]) === String(v) ? 'on' : '') + '" data-act="mSet" data-key="' + key + '" data-val="' + v + '">' + l + '</button>').join('') + '</div>';
    const n = st.players;
    k.show(
      '<div class="page">' + k.header('Nowa gra', 'mMenu') +
      '<div class="scroll">' +
        '<div class="field"><span class="label">Liczba graczy</span>' + seg('players', [[2, '2'], [3, '3'], [4, '4']]) +
          '<div class="setup-preview">' + k.esc(prof().avatar) + ' ' + '🤖'.repeat(n - 1) + '</div>' +
          '<small>Ty i ' + (n - 1) + ' ' + k.plural(n - 1, 'komputer', 'komputery', 'komputerów') + '. Każdy dostaje 5 kart.</small></div>' +
        '<div class="field"><span class="label">Poziom komputera</span>' + seg('level', [['easy', 'Łatwy'], ['medium', 'Średni'], ['hard', 'Trudny']]) +
          '<small>' + LEVEL_DESC[st.level] + '</small></div>' +
        '<div class="field"><span class="label">Limit punktów karnych</span>' + seg('limit', MK.LIMITS.map((x) => [x, String(x)])) +
          '<small>Po każdym rozdaniu gracze z kartami na ręce dostają punkty karne. Partia kończy się, gdy ktoś dojdzie do ' + st.limit + ' – wygrywa ten, kto ma najmniej.</small></div>' +
      '</div>' +
      '<div class="start"><button class="btn primary big" data-act="mStart">Rozdaj karty</button></div>' +
      '</div>'
    );
  }

  /* ---------------- partia ---------------- */
  function startNew() {
    const st = md().settings;
    const m = MK.createMatch({ players: st.players, level: st.level, limit: st.limit, name: prof().name, avatar: prof().avatar });
    m.stats = { makao: 0, forgot: 0, drawn: 0 };
    MK.startDeal(m);
    md().saved = m;
    K().save();
    run(m);
  }

  function resume() {
    const m = md().saved;
    if (!m) return menu();
    if (m.state.done) {
      if (!m.state.closed) { m.state.closed = true; MK.closeDeal(m); }
      if (m.over) return finishMatch(m);
      MK.startDeal(m);
    }
    run(m);
  }

  function run(m) {
    const k = K();
    k.stopAll();
    k.closeOverlay();
    k.view.name = 'mgame';
    mg = { m, waiting: null, bubbles: {}, toast: null, sel: [], pick: null, makao: false, hint: null, paused: false };
    render();
    loop(mg);
  }

  async function loop(g) {
    const k = K();
    while (mg === g && !g.m.state.done) {
      const m = g.m, s = m.state;
      const p = s.turn, seat = m.seats[p];
      g.hint = null;
      render();
      let a;
      if (seat === 0) {
        a = await new Promise((res) => { g.waiting = res; });
        g.waiting = null;
        if (mg !== g || !a) return;
      } else {
        const level = m.players[seat].level;
        const choices = MK.legalMoves(s, p).length;
        const budget = choices > 1 ? AI_BUDGET[level] * sp().budget : 0;
        const t0 = Date.now();
        await k.sleep(30);
        if (mg !== g) return;
        a = AI.chooseMove(s, p, level, { budgetMs: budget || 5 });
        const rest = sp().think * (0.7 + Math.random() * 0.6) - (Date.now() - t0);
        if (rest > 0) await k.sleep(rest);
        while (mg === g && g.paused) await k.sleep(120);
        if (mg !== g) return;
      }
      if (a.t === 'play') await animatePlay(g, p, a.cards);
      if (mg !== g) return;
      const ev = MK.apply(s, a);
      onEvent(g, ev);
      k.save();
      if (ev.fine || ev.penalty) { render(); await k.sleep(sp().anim * 2); }
    }
    if (mg !== g) return;
    render();
    await k.sleep(700);
    if (mg !== g) return;
    endDeal(g);
  }

  function bubble(g, local, text, cls) {
    g.bubbles[g.m.seats[local]] = { text, cls: cls || '', until: Date.now() + sp().bubble };
  }

  function onEvent(g, ev) {
    const m = g.m, s = m.state, me = meOf(m);
    const mine = ev.p === me;
    const nm = (local) => m.players[m.seats[local]].name;
    if (ev.t === 'play') {
      const last = ev.cards[ev.cards.length - 1], r = rank(last);
      let t = '';
      if (ev.finished) t = 'koniec! 🎉';
      else if (ev.fine) t = 'zapomina „makao”! +5';
      else if (ev.makao) t = 'makao!';
      else if (r === MK.JACK) t = ev.req >= 0 ? 'żądam ' + RK[ev.req] : 'bez żądania';
      else if (r === MK.ACE) t = 'kolor ' + SU[ev.req];
      else if (ev.attack) t = '+' + ev.attack + ' do wzięcia';
      else if (ev.stops) t = 'stop!';
      if (r === MK.JACK && ev.makao) t = 'makao! ' + (ev.req >= 0 ? 'żądam ' + RK[ev.req] : '');
      if (r === MK.ACE && ev.makao) t = 'makao! kolor ' + SU[ev.req];
      if (t) bubble(g, ev.p, t, ev.fine ? 'red' : '');
      if (mine) {
        if (ev.makao) m.stats.makao++;
        if (ev.fine) { m.stats.forgot++; m.stats.drawn += ev.fine.length; g.toast = { text: 'Nie powiedziałeś „makao”! +5 kart karnych', until: Date.now() + 2600 }; }
      } else if (ev.fine) g.toast = { text: k_esc(nm(ev.p)) + ' zapomina powiedzieć „makao” – bierze 5 kart', until: Date.now() + 2200 };
    } else if (ev.t === 'draw') {
      bubble(g, ev.p, ev.penalty ? 'bierze ' + ev.n : 'dobiera', ev.penalty ? 'red' : '');
      if (mine) m.stats.drawn += ev.n || 0;
      if (mine && !ev.penalty && s.drawn < 0 && ev.drawn && ev.drawn.length) g.toast = { text: 'Dobrałeś ' + cardLabel(ev.drawn[0]) + ' – nie pasuje', until: Date.now() + 1800 };
    } else if (ev.t === 'pass') bubble(g, ev.p, 'pas');
    else if (ev.t === 'wait') bubble(g, ev.p, ev.n > 1 ? 'czekam ×' + ev.n : 'czekam');
    for (const q of ev.skipped || []) if (q !== ev.p) bubble(g, q, 'czeka');
  }
  const k_esc = (t) => K().esc(t);

  /* --- animacja --- */
  async function animatePlay(g, local, cards) {
    const k = K();
    if (!Element.prototype.animate) return;
    const seat = g.m.seats[local];
    const to = k.$('.dpile');
    if (!to) return;
    const tr = to.getBoundingClientRect();
    const d = cards.length > 1 ? sp().anim * 0.7 : sp().anim;
    for (const c of cards) {
      const fromEl = seat === 0 ? k.$('.mhand .card[data-c="' + c + '"]') : k.$('.opp[data-seat="' + seat + '"] .av');
      let fr = fromEl ? fromEl.getBoundingClientRect() : tr;
      if (seat !== 0) fr = { left: fr.left + fr.width / 2 - tr.width * 0.2, top: fr.top + fr.height / 2 - tr.height * 0.2, width: tr.width * 0.4, height: tr.height * 0.4 };
      if (fromEl && seat === 0) fromEl.classList.add('gone');
      const el = document.createElement('div');
      el.className = 'fly';
      el.innerHTML = cardHTML(c);
      el.firstChild.style.width = tr.width + 'px';
      el.firstChild.style.height = tr.height + 'px';
      document.body.appendChild(el);
      const anim = el.animate([
        { transform: 'translate(' + fr.left + 'px,' + fr.top + 'px) scale(' + fr.width / tr.width + ')' },
        { transform: 'translate(' + tr.left + 'px,' + tr.top + 'px) scale(1)' },
      ], { duration: d, easing: 'cubic-bezier(.25,.8,.3,1)', fill: 'both' });
      await Promise.race([anim.finished.catch(() => {}), k.sleep(d + 150)]);
      el.remove();
    }
  }

  function jitter(c, j) {
    return { rot: ((c * 37 + j * 11) % 17) - 8, dx: ((c * 13 + j * 7) % 9) - 4, dy: ((c * 5 + j * 3) % 7) - 3 };
  }

  /** Ruchy człowieka i karty, którymi może zacząć. */
  function humanInfo(g) {
    const s = g.m.state, me = meOf(g.m);
    const myTurn = s.turn === me && !s.done;
    const moves = myTurn ? MK.legalMoves(s, me) : [];
    const starts = new Set(myTurn ? MK.startable(s, me) : []);
    return { s, me, myTurn, moves, starts };
  }

  /** Karty, które można dołożyć do bieżącego wyboru. */
  function addable(g, info) {
    if (!g.sel.length || info.s.drawn >= 0) return new Set();
    const r = rank(g.sel[0]);
    return new Set(info.s.hands[info.me].filter((c) => rank(c) === r && !g.sel.includes(c)));
  }

  /* --- rysowanie stołu --- */
  function render() {
    const g = mg, k = K();
    if (!g) return;
    const m = g.m, s = m.state, n = m.players.length;
    const now = Date.now();
    const esc = k.esc;
    const info = humanInfo(g);
    const { me, myTurn, moves, starts } = info;

    // przeciwnicy
    let opps = '';
    for (let seat = 1; seat < n; seat++) {
      const pl = m.players[seat];
      const local = m.seats.indexOf(seat);
      const cnt = s.hands[local].length;
      const b = g.bubbles[seat] && g.bubbles[seat].until > now ? g.bubbles[seat] : null;
      const thinking = s.turn === local && !s.done;
      let st = cnt + ' ' + k.plural(cnt, 'karta', 'karty', 'kart');
      if (s.waits[local] > 0) st += ' · czeka';
      if (s.makao[local] && cnt === 1) st = '1 karta · makao!';
      if (s.done && s.winner === local) st = 'bez kart 🎉';
      opps += '<div class="opp ' + (thinking ? 'turn' : '') + '" data-seat="' + seat + '">' +
        '<div class="av">' + pl.avatar + '</div>' +
        '<div class="nm">' + esc(pl.name) + '</div>' +
        '<div class="tscore">' + pl.score + '<small> / ' + m.limit + '</small></div>' +
        '<div class="backs">' + k.backHTML().repeat(Math.min(cnt, 10)) + '</div>' +
        '<div class="cnt">' + (thinking ? '<span class="thinking"><i></i><i></i><i></i></span>' : st) + '</div>' +
        (b ? '<div class="bubble ' + b.cls + '">' + esc(b.text) + '</div>' : '') +
        '</div>';
    }

    // środek: talia i stos
    let pile = '';
    const from = Math.max(0, s.pile.length - 5);
    for (let j = from; j < s.pile.length; j++) {
      const c = s.pile[j], jt = jitter(c, j);
      pile += cardHTML(c, '', 'transform: translate(' + jt.dx + 'px,' + jt.dy + 'px) rotate(' + jt.rot + 'deg)');
    }
    const canDraw = myTurn && moves.some((a) => a.t === 'draw');
    const deck = '<button class="mdeck ' + (canDraw && !starts.size ? 'can' : '') + '" data-act="' + (canDraw ? 'mDraw' : '') + '" aria-label="Talia">' +
      (s.deck.length ? k.backHTML() + (s.deck.length > 1 ? k.backHTML() : '') : '<div class="slot"></div>') +
      '<span>' + s.deck.length + '</span></button>';
    const chips = [];
    if (s.attack > 0) chips.push('<span class="chip red">⚔️ do wzięcia: <b>' + s.attack + '</b></span>');
    if (s.stops > 0) chips.push('<span class="chip red">✋ czekanie: <b>' + s.stops + '</b></span>');
    if (s.jreq >= 0) chips.push('<span class="chip">W żąda: <b>' + RK[s.jreq] + '</b></span>');
    if (s.areq >= 0) chips.push('<span class="chip">kolor: ' + suitHTML(s.areq) + '</span>');

    // status i przyciski
    let status = '', actions = '';
    const h = s.hands[me];
    if (s.done) status = s.winner === me ? 'Pozbyłeś się kart! 🎉' : esc(m.players[m.seats[s.winner]].name) + ' kończy rozdanie';
    else if (!myTurn) {
      status = esc(m.players[m.seats[s.turn]].name) + ' myśli…';
      actions = '<button class="btn mk" disabled>Makao!</button>';
    }
    else if (g.pick) {
      if (g.pick.kind === 'J') {
        status = 'Czego żądasz? Wszyscy, także Ty, kładą tę wartość.';
        actions = MK.DEMANDABLE.map((r) => '<button class="btn ic req" data-act="mReq" data-v="' + r + '">' + RK[r] + '</button>').join('') +
          '<button class="btn req" data-act="mReq" data-v="-1">Nic</button>';
      } else {
        status = 'Na jaki kolor zmieniasz?';
        actions = [0, 1, 2, 3].map((x) => '<button class="btn ic req" data-act="mReq" data-v="' + x + '">' + suitHTML(x) + '</button>').join('');
      }
      actions += '<button class="btn ic" data-act="mCancel" aria-label="Anuluj">✕</button>';
    } else {
      const add = addable(g, info);
      if (g.sel.length) status = 'Wybrane: ' + g.sel.map(cardLabel).join(' ') + (add.size ? '. Dołóż kolejne albo połóż.' : '. Połóż.');
      else if (s.drawn >= 0) status = 'Dobrałeś ' + cardLabel(s.drawn) + '. Zagraj ją albo spasuj.';
      else if (s.attack > 0) status = starts.size ? 'Obroń się kartą waleczną (2, 3, K♥, K♠) albo weź <b>' + s.attack + '</b>.' : 'Nie masz obrony – weź <b>' + s.attack + '</b> ' + k.plural(s.attack, 'kartę', 'karty', 'kart') + '.';
      else if (s.stops > 0) status = starts.size ? 'Czwórka! Połóż 4 albo czekaj.' : 'Czekasz ' + (s.stops > 1 ? s.stops + ' kolejki' : 'kolejkę') + '.';
      else if (s.jreq >= 0) status = 'Żądanie: <b>' + RK[s.jreq] + '</b>. Połóż ' + RK[s.jreq] + ' albo waleta' + (starts.size ? '' : ' – nie masz, dobierz') + '.';
      else if (s.areq >= 0) status = 'Kolor: ' + suitHTML(s.areq) + '. Połóż ' + MK.SUIT_GEN[s.areq] + ' albo asa' + (starts.size ? '' : ' – nie masz, dobierz') + '.';
      else status = starts.size ? 'Twój ruch: kolor albo wartość, dama na wszystko' : 'Nie masz czym zagrać – dobierz kartę.';
      if (g.hint) status = '<span class="hint-text">💡 ' + hintText(g.hint) + '</span>';
      const other = moves.find((a) => a.t !== 'play');
      const hintOther = g.hint && g.hint.t !== 'play' ? 'hinted' : '';
      if (moves.length > 1 && !g.sel.length) actions += '<button class="btn ic" data-act="mHint" aria-label="Podpowiedź">💡</button>';
      // „Makao!” widoczne zawsze, aktywne tylko wtedy, gdy jakimś ruchem można zostać z jedną kartą
      const canMakao = moves.some((a) => a.t === 'play' && h.length - a.cards.length === 1);
      if (!canMakao) g.makao = false;
      actions += '<button class="btn mk ' + (g.makao ? 'on' : '') + '" data-act="mMakao"' + (canMakao ? '' : ' disabled') + '>' + (g.makao ? 'Makao! ✓' : 'Makao!') + '</button>';
      if (g.sel.length) actions += '<button class="btn primary" data-act="mPlay">Połóż' + (g.sel.length > 1 ? ' ' + g.sel.length : '') + '</button>';
      else if (other) {
        const label = other.t === 'pass' ? 'Pas' : other.t === 'wait' ? 'Czekam' : s.attack > 0 ? 'Weź ' + s.attack : 'Dobierz';
        actions += '<button class="btn ' + (starts.size ? '' : 'primary must ') + hintOther + '" data-act="mOther">' + label + '</button>';
      }
    }

    // ręka
    const cs = k.cardSize(), cw = cs.w, ch = cs.h;
    const W = Math.min(k.app.clientWidth - 16, 640);
    const add = myTurn && !g.pick ? addable(g, info) : new Set();
    const hintCards = g.hint && g.hint.t === 'play' ? new Set(g.hint.cards) : new Set();
    let rows = [h], rows2 = false, handHTML = '';
    const step0 = h.length > 1 ? Math.min(cw * 0.78, (W - cw) / (h.length - 1)) : 0;
    if (h.length > 1 && step0 < cw * 0.34) { const half = Math.ceil(h.length / 2); rows = [h.slice(0, half), h.slice(half)]; rows2 = true; }
    rows.forEach((row, ri) => {
      const st = row.length > 1 ? Math.min(cw * 0.78, (W - cw) / (row.length - 1)) : 0;
      const x0 = (W - (cw + st * (row.length - 1))) / 2;
      row.forEach((c, i) => {
        const cls = [];
        if (myTurn && !g.pick) {
          const okc = g.sel.length ? g.sel.includes(c) || add.has(c) : starts.has(c);
          cls.push(okc ? 'ok' : 'no');
        }
        if (g.sel.includes(c)) cls.push('sel');
        if (hintCards.has(c)) cls.push('hinted');
        if (s.drawn === c) cls.push('fresh');
        const topPx = ri === 0 ? null : Math.round(16 + ch * 0.62);
        handHTML += cardHTML(c, cls.join(' '), 'left:' + Math.round(x0 + i * st) + 'px;' + (topPx !== null ? 'top:' + topPx + 'px;' : '') + 'z-index:' + (ri * 50 + i + 1));
      });
    });

    const mePl = m.players[0];
    const b0 = g.bubbles[0] && g.bubbles[0].until > now ? '<div class="bubble me-b ' + g.bubbles[0].cls + '">' + esc(g.bubbles[0].text) + '</div>' : '';
    const toast = g.toast && g.toast.until > now ? '<div class="toast">' + g.toast.text + '</div>' : '';
    const title = 'Rozdanie <b>' + m.dealNo + '</b> · ' + MK.LEVEL_NAMES[m.level] + ' · do ' + m.limit;

    k.app.innerHTML =
      '<div class="game tgame mgame">' +
        '<header class="g-top">' +
          '<button class="ic" data-act="mPause" aria-label="Menu">☰</button>' +
          '<div class="g-title">' + title + '</div>' +
          '<button class="ic" data-act="mTable" aria-label="Tabela wyników">📋</button>' +
        '</header>' +
        '<section class="opps">' + opps + '</section>' +
        '<section class="table">' + toast +
          '<div class="mcenter">' + deck + '<div class="pile dpile"><div class="slot"></div>' + pile + '</div></div>' +
          '<div class="mchips">' + chips.join('') + '</div>' +
        '</section>' +
        '<div class="status">' + status + '</div>' +
        '<div class="actions' + (g.pick ? ' picks' : '') + '">' + actions + '</div>' +
        '<section class="me ' + (myTurn ? 'turn' : '') + '">' + b0 +
          '<div class="me-bar"><span>' + esc(mePl.avatar) + '</span><span class="nm">' + esc(mePl.name) + '</span>' +
            (s.waits[me] > 0 ? '<span class="tag">czekasz</span>' : '') +
            (s.makao[me] && h.length === 1 ? '<span class="tag">makao!</span>' : '') +
            '<span class="pts">' + mePl.score + ' / ' + m.limit + ' pkt</span></div>' +
          '<div class="hand mhand ' + (k.data().settings.hints ? 'hints ' : '') + (rows2 ? 'rows2' : '') + '" style="width:' + W + 'px">' + handHTML + '</div>' +
        '</section>' +
      '</div>';

    clearTimeout(render.t);
    const exp = Object.values(g.bubbles).map((b) => b.until).concat(g.toast ? [g.toast.until] : []).filter((u) => u > now);
    if (exp.length) render.t = setTimeout(() => { if (mg === g && !k.$('.overlay')) render(); }, Math.min(...exp) - now + 30);
  }

  function hintText(a) {
    if (a.t === 'draw') return mg.m.state.attack > 0 ? 'Weź karty' : 'Dobierz kartę';
    if (a.t === 'wait') return 'Czekaj';
    if (a.t === 'pass') return 'Spasuj';
    const last = a.cards[a.cards.length - 1], r = rank(last);
    let t = 'Połóż ' + a.cards.map(cardLabel).join(' ');
    if (r === MK.JACK) t += a.req >= 0 ? ' i żądaj ' + RK[a.req] : ' bez żądania';
    if (r === MK.ACE) t += ' i zmień na ' + suitHTML(a.req);
    return t;
  }

  /* --- dotknięcie karty --- */
  function onCard(el) {
    const g = mg;
    if (!g || !g.waiting || g.pick) return;
    const info = humanInfo(g);
    const c = +el.dataset.c;
    const shake = () => { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };
    if (g.sel.includes(c)) {
      g.sel.splice(g.sel.indexOf(c), 1);
      if (g.sel.length && !info.starts.has(g.sel[0])) g.sel = [];
      return render();
    }
    if (g.sel.length && addable(g, info).has(c)) { g.sel.push(c); return render(); }
    if (!info.starts.has(c)) return shake();
    const same = info.s.drawn >= 0 ? [] : info.s.hands[info.me].filter((x) => x !== c && rank(x) === rank(c));
    g.sel = [c];
    g.hint = null;
    if (!same.length) return playSel();
    render();
  }

  function playSel() {
    const g = mg;
    if (!g || !g.sel.length) return;
    const r = rank(g.sel[g.sel.length - 1]);
    if (r === MK.JACK) { g.pick = { kind: 'J' }; return render(); }
    if (r === MK.ACE) { g.pick = { kind: 'A' }; return render(); }
    submit({ t: 'play', cards: g.sel.slice(), req: -1 });
  }

  function submit(a) {
    const g = mg;
    if (!g || !g.waiting) return;
    const s = g.m.state, me = meOf(g.m);
    if (!MK.isLegal(s, me, a)) { g.sel = []; g.pick = null; return render(); }
    a.makao = g.makao;
    g.sel = []; g.pick = null; g.makao = false;
    K().closeOverlay();
    g.waiting(a);
  }

  /* --- koniec rozdania --- */
  function endDeal(g) {
    const m = g.m, s = m.state, k = K();
    let row;
    if (!s.closed) { s.closed = true; row = MK.closeDeal(m); } else row = m.rows[m.rows.length - 1];
    k.save();
    render();
    const w = m.players[row.winner];
    const head = '<div class="result-emoji">' + (row.winner === 0 ? '🎉' : w.avatar) + '</div>' +
      '<p><b>' + (row.winner === 0 ? 'Ty' : k.esc(w.name)) + '</b> ' + (row.winner === 0 ? 'pozbyłeś się kart jako pierwszy!' : 'pozbywa się kart jako pierwszy.') + '</p>';
    const list = '<ol class="places">' + m.players.map((pl, q) => {
      const d = row.delta[q];
      return '<li class="' + (q === 0 ? 'me' : '') + '"><span class="av">' + k.esc(pl.avatar) + '</span><span class="nm">' + k.esc(pl.name) +
        '<small>' + (q === row.winner ? 'bez kart' : row.left[q] + ' ' + k.plural(row.left[q], 'karta', 'karty', 'kart')) + '</small></span>' +
        '<span class="xtra ' + (d > 0 ? 'minus' : '') + '">' + (d > 0 ? '+' + d : '·') + '</span><span class="tot">' + pl.score + '</span></li>';
    }).join('') + '</ol>';
    k.overlay('<h3>Koniec rozdania ' + row.no + '</h3>' + head + list +
      '<button class="btn primary big" data-act="' + (m.over ? 'mMatchOver' : 'mNextDeal') + '">' + (m.over ? 'Wynik partii' : 'Następne rozdanie') + '</button>' +
      '<button class="btn" data-act="mTable">📋 Tabela wyników</button>', true);
  }

  function nextDeal() {
    const g = mg;
    if (!g) return;
    K().closeOverlay();
    MK.startDeal(g.m);
    g.bubbles = {}; g.sel = []; g.pick = null; g.toast = null; g.makao = false;
    K().save();
    loop(g);
  }

  function finishMatch(m) {
    const k = K();
    const res = S.recordMakao(data(), m);
    const r = m.result, o = OUT[r.outcome];
    k.view.name = 'mgame';
    if (r.outcome === 'win') k.confetti();
    const list = '<ol class="places">' + r.ranking.map((q, i) => {
      const pl = m.players[q];
      return '<li class="' + (q === 0 ? 'me' : '') + '"><span class="md">' + (['🥇', '🥈', '🥉', '4.'][i]) + '</span><span class="av">' + k.esc(pl.avatar) + '</span><span class="nm">' + k.esc(pl.name) +
        '<small>' + pl.wins + ' ' + k.plural(pl.wins, 'wygrane rozdanie', 'wygrane rozdania', 'wygranych rozdań') + '</small></span><span class="tot">' + pl.score + '</span></li>';
    }).join('') + '</ol>';
    const loser = r.ranking[r.ranking.length - 1];
    k.overlay(
      '<div class="result-emoji">' + o.emoji + '</div><h3>' + (r.outcome === 'middle' ? r.humanRank + 1 + '. miejsce' : o.title) + '</h3>' +
      '<p>' + (r.surrendered ? 'Partia poddana.' : k.esc(m.players[loser].name) + ' ' + (loser === 0 ? '(Ty) ' : '') + 'przekracza limit ' + m.limit + ' pkt.') + ' Rozdań: ' + r.deals + '.</p>' +
      list + res.news.map((t) => '<div class="newrec">⭐ ' + k.esc(t) + '</div>').join('') +
      '<div class="btns2"><button class="btn" data-act="mMenu">Menu</button><button class="btn primary" data-act="mStart">Rewanż</button></div>', true);
    mg = null;
  }

  /* --- tabela wyników --- */
  function tableHTML(m) {
    const k = K();
    const head = '<tr><th>#</th>' + m.players.map((pl) => '<th>' + k.esc(pl.avatar) + '<small>' + k.esc(pl.name) + '</small></th>').join('') + '</tr>';
    const rows = m.rows.map((r) => '<tr><td>' + r.no + '</td>' + m.players.map((pl, q) => {
      const d = r.delta[q];
      return '<td class="' + (q === r.winner ? 'decl' : '') + '"><b>' + r.scores[q] + '</b><small>' + (q === r.winner ? '🎉' : '+' + d) + '</small></td>';
    }).join('') + '</tr>').join('');
    return '<div class="ttable-wrap"><table class="ttable">' + head + (rows || '<tr><td colspan="' + (m.players.length + 1) + '">Jeszcze nic.</td></tr>') + '</table></div>' +
      '<small class="tnote">Punkty karne, limit ' + m.limit + '. Wygrywa najmniej punktów.</small>';
  }

  /* ---------------- rekordy i statystyki ---------------- */
  function records() {
    const k = K();
    k.view.name = 'mrecords';
    const tab = k.view.mtab || 'top';
    const t = md();
    let body = '';
    if (tab === 'top') {
      const top = t.top.slice(0, 10);
      body = top.length ? '<div class="list">' + top.map((e, i) =>
        '<div class="li ' + (i < 3 ? 'gold' : '') + '"><span class="n">' + (['🥇', '🥈', '🥉'][i] || i + 1) + '</span>' +
        '<span class="who"><b>' + k.esc(e.avatar) + ' ' + k.esc(e.name) + '</b><small>' + e.players + ' graczy · ' + MK.LEVEL_NAMES[e.level] + ' · limit ' + e.limit + ' · ' + e.deals + ' rozd. · ' + k.fmtDate(e.date) + '</small></span>' +
        '<span class="sc">' + e.score + '<small>pkt karnych</small></span></div>').join('') + '</div>' : '<div class="empty">Nie ma jeszcze wygranych.<br>Na liście są wygrane partie – im mniej punktów karnych, tym wyżej.</div>';
    } else {
      const ps = Object.entries(t.stats).filter(([, s]) => s.matches > 0).sort((a, b) => b[1].wins - a[1].wins || a[1].matches - b[1].matches);
      const av = (name) => (data().profiles[name] || {}).avatar || '🙂';
      body = ps.length ? '<div class="list">' + ps.map(([name, s], i) =>
        '<div class="li ' + (i === 0 ? 'gold' : '') + '"><span class="n">' + (i + 1) + '</span>' +
        '<span class="who"><b>' + k.esc(av(name)) + ' ' + k.esc(name) + '</b><small>' + s.matches + ' ' + k.plural(s.matches, 'partia', 'partie', 'partii') + ' · ' + Math.round(100 * s.wins / s.matches) + '% wygranych · ' + s.dealWins + ' wygranych rozdań</small></span>' +
        '<span class="sc">' + s.wins + '<small>' + k.plural(s.wins, 'wygrana', 'wygrane', 'wygranych') + '</small></span></div>').join('') + '</div>' : '<div class="empty">Ranking pojawi się po pierwszej partii.</div>';
    }
    k.show('<div class="page">' + k.header('Rekordy – makao', 'mMenu') +
      '<div class="tabs">' + [['top', 'Wygrane'], ['players', 'Gracze']].map(([v, l]) => '<button class="' + (v === tab ? 'on' : '') + '" data-act="mTab" data-tab="' + v + '">' + l + '</button>').join('') + '</div>' +
      '<div class="scroll">' + body + '</div></div>');
  }

  function stats() {
    const k = K();
    k.view.name = 'mstats';
    const p = prof();
    const s = S.mStats(data(), p.name);
    const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '–');
    const tile = (v, l) => '<div class="tile"><b>' + v + '</b><span>' + l + '</span></div>';
    const hist = md().history.filter((h) => h.name === p.name).slice(0, 20);
    k.show('<div class="page">' + k.header(k.esc(p.avatar) + ' ' + k.esc(p.name) + ' – makao', 'mMenu') + '<div class="scroll">' +
      '<div class="section-t">Partie</div>' +
      '<div class="tiles">' + tile(s.matches, 'rozegrane') + tile(s.wins, 'wygrane 🏆') + tile(pct(s.wins, s.matches), 'skuteczność') +
        tile(s.bestScore === null ? '–' : s.bestScore, 'najlepsza wygrana') + tile(s.streak, 'obecna seria') + tile(s.bestStreak, 'najlepsza seria') + '</div>' +
      '<div class="section-t">Rozdania</div>' +
      '<div class="tiles">' + tile(s.deals, 'rozegrane') + tile(s.dealWins, 'wygrane') + tile(pct(s.dealWins, s.deals), 'skuteczność') +
        tile(s.makao, 'makao!') + tile(s.forgot, 'zapomniane makao') + tile(s.drawn, 'dobrane karty') + '</div>' +
      '<div class="section-t">Według poziomu</div>' +
      '<div class="field"><table class="lv"><tr><th>Poziom</th><th>Partie</th><th>Wygrane</th><th>%</th></tr>' +
        ['easy', 'medium', 'hard'].map((l) => { const b = s.byLevel[l]; return '<tr><td>' + MK.LEVEL_NAMES[l] + '</td><td>' + b.m + '</td><td>' + b.w + '</td><td>' + pct(b.w, b.m) + '</td></tr>'; }).join('') +
      '</table></div>' +
      '<div class="section-t">Ostatnie partie</div>' +
      (hist.length ? '<div class="list">' + hist.map((h) =>
        '<div class="li"><span class="n">' + OUT[h.outcome].emoji + '</span><span class="who"><b>' + h.place + '. miejsce' + (h.surrendered ? ' (poddana)' : '') + '</b><small>' +
        h.players + ' graczy · ' + MK.LEVEL_NAMES[h.level] + ' · limit ' + h.limit + ' · ' + h.deals + ' rozd. · ' + k.fmtDate(h.date) + '</small></span><span class="sc">' + h.score + '<small>pkt</small></span></div>').join('') + '</div>'
        : '<div class="empty">Brak rozegranych partii.</div>') +
      '</div></div>');
  }

  function rulesHTML() {
    return '<div class="rules">' +
      '<h3>Cel gry</h3><p>Pozbyć się wszystkich kart przed innymi. Kto zostaje z kartami, dostaje <b>punkty karne</b>. Partia kończy się, gdy ktoś dojdzie do limitu (50, 100 albo 200) – wygrywa ten, kto ma najmniej punktów.</p>' +
      '<h3>Rozdanie</h3><p>Talia 52 kart, bez jokerów. Każdy dostaje 5 kart, jedna zwykła karta (5–10) zaczyna stos, reszta to talia do dobierania. Zaczyna gracz po lewej rozdającego.</p>' +
      '<h3>Ruch</h3><ul><li>Kładzie się kartę w <b>kolorze</b> albo o tej samej <b>wartości</b> co karta na stosie.</li>' +
        '<li>Można położyć <b>kilka kart tej samej wartości</b> naraz: pierwsza musi pasować, ostatnia leży na wierzchu (dotknij kart po kolei, potem „Połóż”).</li>' +
        '<li>Kto nie może albo nie chce położyć karty, <b>dobiera jedną</b>. Jeśli pasuje, może ją od razu zagrać.</li>' +
        '<li>Gdy talia się skończy, stos (bez wierzchniej karty) jest tasowany i staje się nową talią.</li></ul>' +
      '<h3>Karty funkcyjne</h3><ul>' +
        '<li><b>2</b> i <b>3</b> – następny gracz bierze 2 albo 3 karty.</li>' +
        '<li><b>K' + suitHTML(0) + '</b> – następny bierze 5 kart, <b>K' + suitHTML(3) + '</b> – <b>poprzedni</b> bierze 5 kart. K' + suitHTML(1) + ' i K' + suitHTML(2) + ' są zwykłe.</li>' +
        '<li>Przed kartami walecznymi można się <b>obronić</b> kartą waleczną tej samej wartości albo koloru – wtedy kara rośnie i przechodzi dalej.</li>' +
        '<li><b>4</b> – następny gracz czeka kolejkę, chyba że położy swoją czwórkę (wtedy kolejny czeka o kolejkę dłużej).</li>' +
        '<li><b>W</b> (walet) – żądanie wartości 5–10 albo bez żądania. Wszyscy, łącznie z żądającym, kładą żądaną wartość albo waleta (zmienia żądanie). Kto nie ma, dobiera kartę. Żądanie trwa jedną pełną kolejkę.</li>' +
        '<li><b>A</b> (as) – zmiana koloru. Następni kładą żądany kolor albo asa, aż ktoś położy kartę w tym kolorze.</li>' +
        '<li><b>D</b> (dama) – dama na wszystko, wszystko na damę (gdy nie trwa atak, czekanie ani żądanie).</li></ul>' +
      '<h3>Makao</h3><p>Zostając z <b>jedną kartą</b>, trzeba powiedzieć „makao” – dotknij przycisku <b>Makao!</b> przed położeniem przedostatniej karty. Przycisk jest aktywny tylko wtedy, gdy Twój ruch może zostawić Ci jedną kartę. Kto zapomni, bierze <b>5 kart karnych</b>. Komputer na łatwym poziomie też czasem zapomina.</p>' +
      '<h3>Punkty karne</h3><p>Rozdanie kończy się, gdy ktoś pozbędzie się kart. Pozostali liczą karty na ręce: <b>2–10</b> według wartości, <b>W, D, K</b> po 10, <b>A</b> 11.</p>' +
      '<h3>Wskazówki</h3><ul><li>Zachowaj karty waleczne na obronę, a czwórki i dwójki rzucaj, gdy przeciwnikowi zostaje mało kart.</li>' +
        '<li>Pozbywaj się w pierwszej kolejności asów i figur – dają najwięcej punktów karnych.</li><li>💡 podpowiada ruch, który wybrałby trudny komputer.</li></ul>' +
      '</div>';
  }

  function rules() {
    const k = K();
    k.view.name = 'mrules';
    k.show('<div class="page">' + k.header('Zasady – makao', 'mMenu') + '<div class="scroll">' + rulesHTML() + '</div></div>');
  }

  /* ---------------- akcje ---------------- */
  const actions = {
    mMenu: menu,
    mSetup: setup,
    mStart: startNew,
    mResume: resume,
    mRecords: records,
    mStats: stats,
    mRules: rules,
    mTab(el) { K().view.mtab = el.dataset.tab; records(); },
    mSet(el) {
      const st = md().settings;
      const key = el.dataset.key;
      st[key] = key === 'level' ? el.dataset.val : +el.dataset.val;
      K().save();
      setup();
    },
    mPlay: playSel,
    mReq(el) { if (mg && mg.sel.length) submit({ t: 'play', cards: mg.sel.slice(), req: +el.dataset.v }); },
    mCancel() { if (mg) { mg.pick = null; mg.sel = []; render(); } },
    mMakao() {
      const g = mg;
      if (!g || !g.waiting) return;
      const h = g.m.state.hands[meOf(g.m)];
      if (!MK.legalMoves(g.m.state, meOf(g.m)).some((a) => a.t === 'play' && h.length - a.cards.length === 1)) return;
      g.makao = !g.makao;
      render();
    },
    mDraw() {
      const g = mg;
      if (!g || !g.waiting) return;
      const s = g.m.state;
      if (s.drawn >= 0 || s.stops > 0) return;
      submit({ t: 'draw' });
    },
    mOther() {
      const g = mg;
      if (!g || !g.waiting) return;
      const a = MK.legalMoves(g.m.state, meOf(g.m)).find((x) => x.t !== 'play');
      if (a) submit({ t: a.t });
    },
    mHint() {
      const g = mg;
      if (!g || !g.waiting) return;
      const s = g.m.state;
      g.hint = AI.chooseMove(s, s.turn, 'hard', { budgetMs: 700 });
      g.sel = [];
      render();
    },
    mNextDeal: nextDeal,
    mMatchOver() { if (mg) finishMatch(mg.m); },
    mTable() {
      const g = mg;
      if (!g) return;
      const k = K();
      const wasPaused = g.paused;
      g.paused = true;
      const back = k.$('.overlay') ? 'mReopen' : 'mCloseTable';
      g.reopen = back === 'mReopen' ? k.$('.overlay .sheet').innerHTML : null;
      g.wasPaused = wasPaused;
      k.overlay('<h3>Tabela wyników</h3>' + tableHTML(g.m) + '<button class="btn primary" data-act="' + back + '">Wróć</button>', true);
    },
    mCloseTable() { K().closeOverlay(); if (mg) mg.paused = mg.wasPaused; },
    mReopen() { if (mg && mg.reopen) { K().overlay(mg.reopen, true); mg.paused = mg.wasPaused; } },
    mPause() {
      if (!mg) return;
      mg.paused = true;
      K().overlay('<h3>Pauza</h3>' +
        '<button class="btn primary" data-act="mClosePause">Wróć do gry</button>' +
        '<button class="btn" data-act="mRulesIn">📖 Zasady</button>' +
        '<button class="btn" data-act="mMenu">Wyjdź do menu<small>partia zostanie zapisana</small></button>' +
        '<button class="btn danger" data-act="mSurrender">Poddaj partię<small>liczy się jako ostatnie miejsce</small></button>');
    },
    mClosePause() { K().closeOverlay(); if (mg) mg.paused = false; },
    mRulesIn() { K().overlay(rulesHTML() + '<button class="btn primary" data-act="mClosePause">Wróć do gry</button>'); },
    mSurrender() { K().confirmBox('Poddanie partii liczy się jako ostatnie miejsce.', 'mDoSurrender', 'Poddaj'); },
    mDoSurrender() {
      const g = mg;
      if (!g) return menu();
      const m = g.m;
      stop();
      MK.surrender(m);
      finishMatch(m);
    },
  };

  G.PAN.MUI = { menu, stop, render, onCard, actions, savedMatch, cardHTML, isPlaying: () => !!mg, unpause: () => { if (mg) mg.paused = false; } };
})(window);
