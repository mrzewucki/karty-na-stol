/*
 * Tysiąc — ekrany: menu gry, nowa partia, stół (licytacja, musik, lewy),
 * tabela wyników, rekordy, statystyki, zasady.
 * Wspólne elementy (karty, okna, profile, ustawienia) bierze z PAN.Kit (ui.js).
 */
(function (G) {
  'use strict';
  const T = G.PAN.T, AI = G.PAN.TAI, S = G.PAN.Store;
  const K = () => G.PAN.Kit;
  const SU = T.SUITS;
  const L = (c) => ['9', '10', 'W', 'D', 'K', 'A'][T.rank(c)] + SU[T.suit(c)];
  const isRed = (s) => s < 2;
  const suitHTML = (s) => '<span class="su ' + (isRed(s) ? 'red' : 'black') + '">' + SU[s] + '</span>';

  const LEVEL_DESC = {
    easy: 'Licytuje ostrożnie i gra prostymi regułami: wychodzi asami, melduje, zrzuca słabe karty.',
    medium: 'Liczy karty i rozgrywa w myślach setki wariantów każdej lewy. Nie podgląda Twoich kart.',
    hard: 'Licytuje z symulacji setek rozdań, pamięta, kto czego nie ma, i planuje lewy naprzód. Nie podgląda Twoich kart.',
  };
  const AI_BUDGET = { easy: 0, medium: 220, hard: 700 };
  const OUT = {
    win: { emoji: '🏆', title: 'Wygrana!', label: 'Wygrana' },
    middle: { emoji: '👍', title: 'Nieźle!', label: 'Miejsce' },
    loss: { emoji: '😵', title: 'Tym razem się nie udało', label: 'Ostatnie miejsce' },
  };

  let tg = null; // bieżąca partia: { m, waiting, bubbles, toast, sel, bidVal, decVal, showTrick, paused, fast }
  const data = () => K().data();
  const td = () => data().tysiac;
  const prof = () => S.profile(data());

  function savedMatch() {
    const s = td().saved;
    return s && !s.over && s.players[0].name === prof().name ? s : null;
  }

  function stop() {
    if (tg && tg.waiting) tg.waiting(null);
    tg = null;
  }

  /* ---------------- menu ---------------- */
  function menu() {
    const k = K();
    k.stopAll();
    k.view.name = 'tmenu';
    k.view.settingsBack = 'tMenu';
    const saved = savedMatch();
    k.show(
      '<button class="back to-home" data-act="home" aria-label="Wybór gry">‹</button>' +
      '<div class="menu">' +
        '<div class="logo big t-logo"><div class="logo-cards">' + k.cardHTML(17, 'l') + k.cardHTML(21, 'm') + k.cardHTML(13, 'r') + '</div>' +
        '<h1>Tysiąc</h1><p>gra w karty</p></div>' +
        '<nav class="menu-btns">' +
          (saved ? '<button class="btn primary" data-act="tResume">▶ Kontynuuj partię<small>' + saved.players.length + ' graczy · ' +
            T.LEVEL_NAMES[saved.level] + ' · rozdanie ' + saved.dealNo + ' · masz ' + saved.players[0].score + ' pkt</small></button>' : '') +
          '<button class="btn ' + (saved ? '' : 'primary') + '" data-act="tSetup">Nowa gra</button>' +
          '<div class="row2"><button class="btn" data-act="tRecords">🏆 Rekordy</button><button class="btn" data-act="tStats">📊 Statystyki</button></div>' +
          '<div class="row2"><button class="btn" data-act="tRules">📖 Zasady</button><button class="btn" data-act="settings">⚙️ Ustawienia</button></div>' +
        '</nav>' +
      '</div>'
    );
  }

  function setup() {
    const k = K();
    k.view.name = 'tsetup';
    const st = td().settings;
    const seg = (key, opts) => '<div class="seg">' + opts.map(([v, l]) =>
      '<button class="' + (String(st[key]) === String(v) ? 'on' : '') + '" data-act="tSet" data-key="' + key + '" data-val="' + v + '">' + l + '</button>').join('') + '</div>';
    const n = st.players;
    const info = n === 2 ? 'Po 10 kart i dwa musiki po 2 karty.' : n === 3 ? 'Po 7 kart i musik z 3 kart.' : 'Rozdający pauzuje, pozostali grają jak we trzech.';
    k.show(
      '<div class="page">' + k.header('Nowa gra', 'tMenu') +
      '<div class="scroll">' +
        '<div class="field"><span class="label">Liczba graczy</span>' + seg('players', [[2, '2'], [3, '3'], [4, '4']]) +
          '<div class="setup-preview">' + k.esc(prof().avatar) + ' ' + '🤖'.repeat(n - 1) + '</div>' +
          '<small>Ty i ' + (n - 1) + ' ' + k.plural(n - 1, 'komputer', 'komputery', 'komputerów') + '. ' + info + '</small></div>' +
        '<div class="field"><span class="label">Poziom komputera</span>' + seg('level', [['easy', 'Łatwy'], ['medium', 'Średni'], ['hard', 'Trudny']]) +
          '<small>' + LEVEL_DESC[st.level] + '</small></div>' +
        '<div class="field"><span class="label">Meldunek w pierwszej lewie</span>' + seg('meldFirst', [[false, 'Nie'], [true, 'Tak']]) +
          '<small>' + (st.meldFirst ? 'Grający może zameldować już przy pierwszym wyjściu.' : 'Meldować można dopiero od drugiej lewy.') + '</small></div>' +
        '<div class="field"><small>Gra do 1000 punktów. Beczka od 800, bomba raz na partię, obowiązek przebijania. Szczegóły w zasadach.</small></div>' +
      '</div>' +
      '<div class="start"><button class="btn primary big" data-act="tStart">Rozdaj karty</button></div>' +
      '</div>'
    );
  }

  /* ---------------- partia ---------------- */
  function startNew() {
    const st = td().settings;
    const m = T.createMatch({ players: st.players, level: st.level, meldFirst: !!st.meldFirst, name: prof().name, avatar: prof().avatar });
    T.startDeal(m);
    td().saved = m;
    K().save();
    run(m);
  }

  function resume() {
    const m = td().saved;
    if (!m) return menu();
    if (m.state.done) {
      if (!m.state.closed) { m.state.closed = true; T.closeDeal(m); }
      if (m.over) return finishMatch(m);
      T.startDeal(m);
    }
    run(m);
  }

  function run(m) {
    const k = K();
    k.stopAll();
    k.closeOverlay();
    k.view.name = 'tgame';
    tg = { m, waiting: null, bubbles: {}, toast: null, sel: [], bidVal: 0, decVal: 0, showTrick: null, showMusik: null, paused: false, fast: false, hint: null };
    render();
    loop(tg);
  }

  const sp = () => K().speed();
  const myLocal = (m) => m.seats.indexOf(0);

  async function loop(g) {
    const k = K();
    while (tg === g && !g.m.state.done) {
      const m = g.m, s = m.state;
      const p = s.turn;
      const seat = m.seats[p];
      g.hint = null;
      prepareHuman(g);
      render();
      let a;
      if (seat === 0) {
        a = await new Promise((res) => { g.waiting = res; });
        g.waiting = null;
        if (tg !== g || !a) return;
      } else {
        const level = m.players[seat].level;
        const heavy = s.phase === 'play' || s.phase === 'bid' || s.phase === 'declare';
        const budget = g.fast ? 5 : heavy ? AI_BUDGET[level] * sp().budget : 0;
        if (!g.fast) await k.sleep(Math.max(0, sp().think * (0.7 + Math.random() * 0.6) - budget));
        while (tg === g && g.paused) await k.sleep(120);
        if (tg !== g) return;
        a = AI.chooseAction(s, p, level, { budgetMs: budget || 5, maxIter: g.fast ? 15 : undefined, samples: g.fast ? 20 : undefined, barrel: T.onBarrel(m.players[seat]) });
      }
      if (a.t === 'play') await animatePlay(g, p, a.c);
      if (tg !== g) return;
      const ev = T.apply(s, a);
      onEvent(g, ev);
      k.save();
      if (ev.trick) {
        g.showTrick = s.lastTrick;
        render();
        await k.sleep(g.fast ? 120 : sp().anim * 3.2);
        while (tg === g && g.paused) await k.sleep(120);
        g.showTrick = null;
      } else if (ev.won && !g.fast) {
        render();
        await k.sleep(sp().think * 1.4);
      }
    }
    if (tg !== g) return;
    render();
    await K().sleep(g.fast ? 150 : 600);
    if (tg !== g) return;
    endDeal(g);
  }

  /** Wartości domyślne w przyciskach człowieka. */
  function prepareHuman(g) {
    const s = g.m.state;
    if (g.m.seats[s.turn] !== 0) return;
    if (s.phase === 'bid') g.bidVal = s.bid + 10;
    if (s.phase === 'declare') g.decVal = s.contract;
    if (s.phase === 'give' || s.phase === 'discard') g.sel = g.sel.filter((c) => s.hands[s.turn].includes(c));
  }

  function bubble(g, local, text) {
    const seat = g.m.seats[local];
    g.bubbles[seat] = { text, until: Date.now() + sp().bubble * (g.fast ? 0.3 : 1) };
  }

  function onEvent(g, ev) {
    const m = g.m, s = m.state;
    const name = (local) => m.players[m.seats[local]].name;
    switch (ev.t) {
      case 'bid': bubble(g, ev.p, String(ev.v)); break;
      case 'pass': bubble(g, ev.p, 'pas'); break;
      case 'musik': bubble(g, ev.p, 'bierze musik ' + (ev.i + 1)); break;
      case 'declare': bubble(g, ev.p, 'gram ' + ev.v); break;
      case 'bomb': bubble(g, ev.p, 'bomba! 💣'); break;
      case 'play': if (ev.meld !== undefined) bubble(g, ev.p, 'meldunek ' + SU[ev.meld] + ' ' + T.MELD[ev.meld] + '!'); break;
    }
    if (ev.won) {
      const who = m.seats[ev.won.p] === 0 ? 'Grasz' : name(ev.won.p) + ' gra';
      g.toast = { text: who + ' za <b>' + ev.won.v + '</b>' + (s.k === 3 ? ' · musik: ' + s.musik.map((c) => cardLabel(c)).join(' ') : ''), until: Date.now() + (g.fast ? 400 : 2600) };
      if (s.k === 3) g.showMusik = s.musik.slice();
    }
    if (ev.t === 'declare' || ev.t === 'bomb') g.showMusik = null;
    if (ev.t === 'play' && ev.meld !== undefined) {
      g.toast = { text: 'Meldunek ' + suitHTML(ev.meld) + ' – atut ' + T.SUIT_NAMES[ev.meld], until: Date.now() + 1800 };
    }
  }
  const cardLabel = (c) => '<b class="' + (isRed(T.suit(c)) ? 'red' : '') + '">' + L(c) + '</b>';

  /* --- animacja --- */
  async function animatePlay(g, local, c) {
    const k = K();
    if (g.fast || !Element.prototype.animate) return;
    const seat = g.m.seats[local];
    const to = k.$('.tslot[data-seat="' + seat + '"]');
    if (!to) return;
    let fromEl = seat === 0 ? k.$('.thand .card[data-c="' + c + '"]') : k.$('.opp[data-seat="' + seat + '"] .av');
    const tr = to.getBoundingClientRect();
    let fr = fromEl ? fromEl.getBoundingClientRect() : tr;
    if (seat !== 0) fr = { left: fr.left + fr.width / 2 - tr.width * 0.2, top: fr.top + fr.height / 2 - tr.height * 0.2, width: tr.width * 0.4, height: tr.height * 0.4 };
    if (fromEl && seat === 0) fromEl.classList.add('gone');
    const el = document.createElement('div');
    el.className = 'fly';
    el.innerHTML = k.cardHTML(c);
    el.firstChild.style.width = tr.width + 'px';
    el.firstChild.style.height = tr.height + 'px';
    document.body.appendChild(el);
    const d = sp().anim;
    const anim = el.animate([
      { transform: 'translate(' + fr.left + 'px,' + fr.top + 'px) scale(' + fr.width / tr.width + ')' },
      { transform: 'translate(' + tr.left + 'px,' + tr.top + 'px) scale(1)' },
    ], { duration: d, easing: 'cubic-bezier(.25,.8,.3,1)', fill: 'both' });
    await Promise.race([anim.finished.catch(() => {}), k.sleep(d + 150)]);
    el.remove();
  }

  /* --- rysowanie stołu --- */
  function render() {
    const g = tg, k = K();
    if (!g) return;
    const m = g.m, s = m.state, n = m.players.length;
    const now = Date.now();
    const me = myLocal(m);
    const myTurn = me >= 0 && s.turn === me && !s.done;
    const dName = s.declarer >= 0 ? m.players[m.seats[s.declarer]].name : '';
    const esc = k.esc;

    // przeciwnicy
    let opps = '';
    for (let seat = 1; seat < n; seat++) {
      const pl = m.players[seat];
      const local = m.seats.indexOf(seat);
      const sitting = local < 0;
      const cnt = sitting ? 0 : s.hands[local].length;
      const b = g.bubbles[seat] && g.bubbles[seat].until > now ? g.bubbles[seat] : null;
      const thinking = !sitting && s.turn === local && !s.done;
      let st = '';
      if (sitting) st = 'pauzuje';
      else if (s.phase === 'bid') st = s.bids[local] === null ? '' : s.bids[local] === 0 ? 'pas' : 'licytuje ' + s.bids[local];
      else if (local === s.declarer) st = 'gra ' + s.contract;
      opps += '<div class="opp ' + (thinking ? 'turn ' : '') + (sitting ? 'out' : '') + '" data-seat="' + seat + '">' +
        '<div class="av">' + pl.avatar + '</div>' +
        '<div class="nm">' + esc(pl.name) + '</div>' +
        '<div class="tscore">' + pl.score + (T.onBarrel(pl) ? ' <span class="barrel" title="beczka">🛢' + (pl.barrel + 1) + '/3</span>' : '') + '</div>' +
        '<div class="backs">' + k.backHTML().repeat(Math.min(cnt, 10)) + '</div>' +
        '<div class="cnt">' + (thinking ? '<span class="thinking"><i></i><i></i><i></i></span>' : st || (cnt + ' ' + k.plural(cnt, 'karta', 'karty', 'kart'))) + '</div>' +
        (b ? '<div class="bubble">' + esc(b.text) + '</div>' : '') +
        '</div>';
    }

    // środek stołu: lewa, musik
    const trickCards = g.showTrick ? g.showTrick.cards : s.trick;
    const winnerSeat = g.showTrick ? m.seats[g.showTrick.winner] : -1;
    const slot = (seat) => {
      const t = trickCards.find((x) => m.seats[x.p] === seat);
      return '<div class="tslot" data-seat="' + seat + '">' + (t ? k.cardHTML(t.c, seat === winnerSeat ? 'win' : '') : '') + '</div>';
    };
    let center = '';
    if (s.phase === 'musik' && s.k === 2) {
      center = '<div class="musik2">' + [0, 1].map((i) => '<div class="mpile">' + k.backHTML() + k.backHTML() + '<span>Musik ' + (i + 1) + '</span></div>').join('') + '</div>';
    } else if (g.showMusik && (s.phase === 'give' || s.phase === 'declare' || s.phase === 'discard')) {
      center = '<div class="musik"><span>Musik</span><div>' + g.showMusik.map((c) => k.cardHTML(c)).join('') + '</div></div>';
    } else {
      const top = [];
      for (let seat = 1; seat < n; seat++) top.push(slot(seat));
      center = '<div class="trick n' + n + '"><div class="trow">' + top.join('') + '</div><div class="trow">' + slot(0) + '</div></div>';
    }
    const trump = s.trump >= 0 ? '<div class="trump">atut ' + suitHTML(s.trump) + '</div>' : '';
    const contract = s.declarer >= 0 && s.phase !== 'bid' ? '<div class="contract">' + esc(dName) + ': <b>' + s.contract + '</b>' +
      (s.phase === 'play' || s.done ? ' · ma ' + (s.cardPts[s.declarer] + s.meldPts[s.declarer]) : '') + '</div>' : '';

    // status i przyciski
    let status = '', actions = '';
    if (s.done) status = s.bomb ? esc(dName) + ' rzuca bombę 💣' : 'Koniec rozdania';
    else if (me < 0) { status = 'Pauzujesz w tym rozdaniu (rozdajesz). ' + esc(m.players[m.seats[s.turn]].name) + ' myśli…'; actions = g.fast ? '' : '<button class="btn" data-act="tSkip">Przewiń rozdanie ⏭</button>'; }
    else if (!myTurn) status = esc(m.players[m.seats[s.turn]].name) + (s.phase === 'bid' ? ' licytuje…' : ' myśli…');
    else {
      const h = s.hands[me];
      switch (s.phase) {
        case 'bid': {
          const cap = T.maxBid(h);
          const can = s.bid + 10 <= cap;
          status = can ? 'Licytacja: najwyżej <b>' + s.bid + '</b>. Podbijasz?' : 'Najwyżej <b>' + s.bid + '</b>. ' + (cap === 120 ? 'Bez meldunku na ręce nie możesz licytować ponad 120.' : 'Więcej nie możesz.');
          actions = '<button class="btn" data-act="tPass">Pas</button>' + (can ?
            '<button class="btn ic" data-act="tBidStep" data-d="-10" ' + (g.bidVal <= s.bid + 10 ? 'disabled' : '') + '>−</button>' +
            '<button class="btn primary" data-act="tBid">Licytuję ' + g.bidVal + '</button>' +
            '<button class="btn ic" data-act="tBidStep" data-d="10" ' + (g.bidVal + 10 > cap ? 'disabled' : '') + '>+</button>' : '');
          break;
        }
        case 'musik':
          status = 'Wygrałeś licytację za <b>' + s.contract + '</b>. Wybierz musik.';
          actions = '<button class="btn primary" data-act="tMusik" data-i="0">Musik 1</button><button class="btn primary" data-act="tMusik" data-i="1">Musik 2</button>';
          break;
        case 'give': {
          const n1 = m.players[m.seats[(me + 1) % 3]].name, n2 = m.players[m.seats[(me + 2) % 3]].name;
          status = g.sel.length === 0 ? 'Dotknij karty dla <b>' + esc(n1) + '</b>' : g.sel.length === 1 ? 'Teraz karta dla <b>' + esc(n2) + '</b>' :
            esc(n1) + ' dostanie ' + cardLabel(g.sel[0]) + ', ' + esc(n2) + ' ' + cardLabel(g.sel[1]);
          actions = (g.sel.length ? '<button class="btn" data-act="tClearSel">Od nowa</button>' : '') +
            '<button class="btn primary" data-act="tGive" ' + (g.sel.length === 2 ? '' : 'disabled') + '>Oddaj karty</button>';
          break;
        }
        case 'discard':
          status = g.sel.length < 2 ? 'Wybierz 2 karty do odłożenia (ich punkty są Twoje)' : 'Odkładasz ' + cardLabel(g.sel[0]) + ' i ' + cardLabel(g.sel[1]);
          actions = (g.sel.length ? '<button class="btn" data-act="tClearSel">Od nowa</button>' : '') +
            '<button class="btn primary" data-act="tDiscard" ' + (g.sel.length === 2 ? '' : 'disabled') + '>Odłóż</button>';
          break;
        case 'declare': {
          const cap = Math.max(s.contract, T.maxBid(h));
          status = 'Ile grasz? Najmniej <b>' + s.contract + '</b>' + (cap > s.contract ? ', najwięcej ' + cap : '') + '.';
          actions = (s.canBomb[me] ? '<button class="btn danger" data-act="tBomb">💣 Bomba</button>' : '') +
            (cap > s.contract ? '<button class="btn ic" data-act="tDecStep" data-d="-10" ' + (g.decVal <= s.contract ? 'disabled' : '') + '>−</button>' : '') +
            '<button class="btn primary" data-act="tDeclare">Gram ' + g.decVal + '</button>' +
            (cap > s.contract ? '<button class="btn ic" data-act="tDecStep" data-d="10" ' + (g.decVal + 10 > cap ? 'disabled' : '') + '>+</button>' : '');
          break;
        }
        case 'play': {
          const lead = !s.trick.length;
          status = lead ? (s.trickNo === 0 && !s.meldFirst ? 'Wychodzisz. W pierwszej lewie nie można meldować.' : 'Wychodzisz. Król albo dama z parą to meldunek.') : 'Dołóż kartę (do koloru, przebijając, jeśli możesz)';
          if (g.hint) status = '<span class="hint-text">💡 Zagraj ' + cardLabel(g.hint) + (T.isMeld(s, me, g.hint) ? ' (meldunek)' : '') + '</span>';
          if (g.noMeld !== null && g.noMeld !== undefined) status = '<span class="warn-text">W pierwszej lewie nie ma meldunku: ' + cardLabel(g.noMeld) + ' to zwykła karta, a atutu nie będzie. Dotknij jej jeszcze raz, żeby zagrać.</span>';
          actions = '<button class="btn ic" data-act="tHint" aria-label="Podpowiedź">💡</button>';
          break;
        }
      }
    }

    // ręka
    let handHTML = '', W = Math.min(k.app.clientWidth - 16, 640), rows2 = false;
    if (me >= 0) {
      const hand = s.hands[me];
      const cs = k.cardSize();
      const cw = cs.w, ch = cs.h;
      const legal = myTurn && s.phase === 'play' ? new Set(T.playable(s, me)) : null;
      const selectable = myTurn && (s.phase === 'give' || s.phase === 'discard');
      const fresh = g.showMusik && s.declarer === me ? new Set(g.showMusik) : new Set();
      let rows = [hand];
      const step = hand.length > 1 ? Math.min(cw * 0.78, (W - cw) / (hand.length - 1)) : 0;
      if (hand.length > 1 && step < cw * 0.34) { const half = Math.ceil(hand.length / 2); rows = [hand.slice(0, half), hand.slice(half)]; rows2 = true; }
      rows.forEach((row, ri) => {
        const st = row.length > 1 ? Math.min(cw * 0.78, (W - cw) / (row.length - 1)) : 0;
        const x0 = (W - (cw + st * (row.length - 1))) / 2;
        row.forEach((c, i) => {
          const cls = [];
          if (legal) cls.push(legal.has(c) ? 'ok' : 'no');
          if (selectable) cls.push('ok');
          if (g.sel.includes(c)) cls.push('sel');
          if (fresh.has(c)) cls.push('fresh');
          if (g.hint === c) cls.push('hinted');
          if (g.noMeld === c) cls.push('nomeld');
          if (legal && !s.trick.length && T.isMeld(s, me, c)) cls.push('meld');
          const topPx = ri === 0 ? null : Math.round(16 + ch * 0.62);
          handHTML += k.cardHTML(c, cls.join(' '), 'left:' + Math.round(x0 + i * st) + 'px;' + (topPx !== null ? 'top:' + topPx + 'px;' : '') + 'z-index:' + (ri * 50 + i + 1));
        });
      });
    }

    const mePl = m.players[0];
    const myBid = me >= 0 && s.phase === 'bid' && s.bids[me] !== null ? (s.bids[me] === 0 ? ' · pas' : ' · licytujesz ' + s.bids[me]) : '';
    const b0 = g.bubbles[0] && g.bubbles[0].until > now ? '<div class="bubble me-b">' + esc(g.bubbles[0].text) + '</div>' : '';
    const toast = g.toast && g.toast.until > now ? '<div class="toast">' + g.toast.text + '</div>' : '';
    const title = 'Rozdanie <b>' + m.dealNo + '</b> · ' + T.LEVEL_NAMES[m.level];

    k.app.innerHTML =
      '<div class="game tgame">' +
        '<header class="g-top">' +
          '<button class="ic" data-act="tPause" aria-label="Menu">☰</button>' +
          '<div class="g-title">' + title + '</div>' +
          '<button class="ic" data-act="tTable" aria-label="Tabela wyników">📋</button>' +
        '</header>' +
        '<section class="opps">' + opps + '</section>' +
        '<section class="table">' + toast + '<div class="tinfo">' + contract + trump + '</div>' + center + '</section>' +
        '<div class="status">' + status + '</div>' +
        '<div class="actions">' + actions + '</div>' +
        '<section class="me ' + (myTurn ? 'turn' : '') + (me < 0 ? ' out' : '') + '">' + b0 +
          '<div class="me-bar"><span>' + esc(mePl.avatar) + '</span><span class="nm">' + esc(mePl.name) + '</span>' +
            (T.onBarrel(mePl) ? '<span class="barrel">🛢' + (mePl.barrel + 1) + '/3</span>' : '') +
            (me >= 0 && s.declarer === me && s.phase !== 'bid' ? '<span class="tag">grasz ' + s.contract + '</span>' : '') +
            '<span class="pts">' + mePl.score + ' pkt' + myBid + '</span></div>' +
          '<div class="hand thand ' + (K().data().settings.hints ? 'hints ' : '') + (rows2 ? 'rows2' : '') + '" style="width:' + W + 'px">' + handHTML + '</div>' +
        '</section>' +
      '</div>';

    clearTimeout(render.t);
    const exp = Object.values(g.bubbles).map((b) => b.until).concat(g.toast ? [g.toast.until] : []).filter((u) => u > now);
    if (exp.length) render.t = setTimeout(() => { if (tg === g && !k.$('.overlay')) render(); }, Math.min(...exp) - now + 30);
  }

  /* --- dotknięcie karty --- */
  function onCard(el) {
    const g = tg;
    if (!g || !g.waiting) return;
    const s = g.m.state, me = myLocal(g.m);
    const c = +el.dataset.c;
    if (s.phase === 'play') {
      if (!T.playable(s, me).includes(c)) {
        el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
        return;
      }
      // w pierwszej lewie król/dama z parą nie są meldunkiem – ostrzeż przed zagraniem
      const pair = !s.trick.length && s.trickNo === 0 && !s.meldFirst && (T.rank(c) === T.KING || T.rank(c) === T.QUEEN) && T.hasMarriage(s.hands[me], T.suit(c));
      if (pair && g.noMeld !== c) { g.noMeld = c; return render(); }
      g.noMeld = null;
      return submit({ t: 'play', c });
    }
    if (s.phase === 'give' || s.phase === 'discard') {
      const i = g.sel.indexOf(c);
      if (i >= 0) g.sel.splice(i, 1);
      else if (g.sel.length < 2) g.sel.push(c);
      render();
    }
  }

  function submit(a) {
    const g = tg;
    if (!g || !g.waiting) return;
    K().closeOverlay();
    if (a.t === 'give' || a.t === 'discard') g.sel = [];
    g.waiting(a);
  }

  /* --- koniec rozdania --- */
  function endDeal(g) {
    const m = g.m, s = m.state, k = K();
    let row;
    if (!s.closed) { s.closed = true; row = T.closeDeal(m); } else row = m.rows[m.rows.length - 1];
    k.save();
    render();
    const decl = m.players[row.declarer];
    let head;
    if (row.bomb) head = '<p><b>' + k.esc(decl.name) + '</b> rzuca bombę 💣 – obrońcy dostają po ' + T.BOMB_PTS + ' pkt.</p>';
    else {
      const got = row.raw[row.declarer];
      head = '<div class="big-letter ' + (row.made ? 'remis' : '') + '">' + (row.made ? '✓' : '✗') + '</div>' +
        '<p><b>' + k.esc(row.declarer === 0 ? 'Ty' : decl.name) + '</b> ' + (row.made ? (row.declarer === 0 ? 'ugrałeś kontrakt' : 'ugrywa kontrakt') : (row.declarer === 0 ? 'nie ugrałeś kontraktu' : 'nie ugrywa kontraktu')) +
        ' <b>' + row.contract + '</b> (' + got + ' pkt).</p>';
    }
    const list = '<ol class="places">' + m.players.map((pl, q) => {
      const d = row.delta[q];
      const raw = row.raw[q];
      const note = q === row.sitOut ? 'pauza' : row.fell.includes(q) ? 'spada z beczki' : q !== row.declarer && raw !== null && pl.score - d >= T.BARREL && d === 0 ? 'na beczce' : raw !== null ? raw + ' w kartach' : '';
      return '<li class="' + (q === 0 ? 'me' : '') + '"><span class="av">' + k.esc(pl.avatar) + '</span><span class="nm">' + k.esc(pl.name) +
        (note ? '<small>' + note + '</small>' : '') + '</span><span class="xtra ' + (d > 0 ? 'plus' : d < 0 ? 'minus' : '') + '">' + (d > 0 ? '+' : '') + d + '</span><span class="tot">' + pl.score + '</span></li>';
    }).join('') + '</ol>';
    k.overlay('<h3>Koniec rozdania ' + row.no + '</h3>' + head + list +
      '<button class="btn primary big" data-act="' + (m.over ? 'tMatchOver' : 'tNextDeal') + '">' + (m.over ? 'Wynik partii' : 'Następne rozdanie') + '</button>' +
      '<button class="btn" data-act="tTable">📋 Tabela wyników</button>', true);
  }

  function nextDeal() {
    const g = tg;
    if (!g) return;
    K().closeOverlay();
    T.startDeal(g.m);
    g.fast = false; g.bubbles = {}; g.sel = []; g.showMusik = null; g.toast = null;
    K().save();
    loop(g);
  }

  function finishMatch(m) {
    const k = K();
    const res = S.recordTysiac(data(), m);
    const r = m.result;
    const o = OUT[r.outcome];
    k.view.name = 'tgame';
    if (r.outcome === 'win') k.confetti();
    const list = '<ol class="places">' + r.ranking.map((q, i) => {
      const pl = m.players[q];
      return '<li class="' + (q === 0 ? 'me' : '') + '"><span class="md">' + (['🥇', '🥈', '🥉', '4.'][i]) + '</span><span class="av">' + k.esc(pl.avatar) + '</span><span class="nm">' + k.esc(pl.name) + '</span><span class="tot">' + pl.score + '</span></li>';
    }).join('') + '</ol>';
    k.overlay(
      '<div class="result-emoji">' + o.emoji + '</div><h3>' + (r.outcome === 'middle' ? r.humanRank + 1 + '. miejsce' : o.title) + '</h3>' +
      '<p>' + (r.surrendered ? 'Partia poddana.' : k.esc(m.players[r.winner].name) + ' ' + (r.winner === 0 ? '– to Ty! – ' : '') + 'zdobywa ' + m.players[r.winner].score + ' pkt.') + ' Rozdań: ' + r.deals + '.</p>' +
      list + res.news.map((t) => '<div class="newrec">⭐ ' + k.esc(t) + '</div>').join('') +
      '<div class="btns2"><button class="btn" data-act="tMenu">Menu</button><button class="btn primary" data-act="tStart">Rewanż</button></div>', true);
    tg = null;
  }

  /* --- tabela wyników --- */
  function tableHTML(m) {
    const k = K();
    const head = '<tr><th>#</th>' + m.players.map((pl) => '<th>' + k.esc(pl.avatar) + '<small>' + k.esc(pl.name) + '</small></th>').join('') + '</tr>';
    const rows = m.rows.map((r) => '<tr><td>' + r.no + '</td>' + m.players.map((pl, q) => {
      const d = r.delta[q];
      const mark = q === r.declarer ? (r.bomb ? '💣' : r.made ? '✓' + r.contract : '✗' + r.contract) : q === r.sitOut ? 'pauza' : '';
      return '<td class="' + (q === r.declarer ? 'decl ' : '') + (d < 0 ? 'minus' : '') + '"><b>' + r.scores[q] + '</b><small>' + (mark || (d > 0 ? '+' + d : d < 0 ? d : '·')) + '</small></td>';
    }).join('') + '</tr>').join('');
    return '<div class="ttable-wrap"><table class="ttable">' + head + (rows || '<tr><td colspan="' + (m.players.length + 1) + '">Jeszcze nic.</td></tr>') + '</table></div>';
  }

  /* ---------------- rekordy i statystyki ---------------- */
  function records() {
    const k = K();
    k.view.name = 'trecords';
    const tab = k.view.ttab || 'top';
    const t = td();
    let body = '';
    if (tab === 'top') {
      const top = t.top.slice(0, 10);
      body = top.length ? '<div class="list">' + top.map((e, i) =>
        '<div class="li ' + (i < 3 ? 'gold' : '') + '"><span class="n">' + (['🥇', '🥈', '🥉'][i] || i + 1) + '</span>' +
        '<span class="who"><b>' + k.esc(e.avatar) + ' ' + k.esc(e.name) + '</b><small>' + OUT[e.outcome].emoji + ' ' + e.place + '. miejsce · ' + e.players + ' graczy · ' + T.LEVEL_NAMES[e.level] + ' · ' + e.deals + ' rozd. · ' + k.fmtDate(e.date) + '</small></span>' +
        '<span class="sc">' + e.score + '<small>pkt</small></span></div>').join('') + '</div>' : '<div class="empty">Nie ma jeszcze wyników.<br>Rozegraj pierwszą partię!</div>';
    } else {
      const ps = Object.entries(t.stats).filter(([, s]) => s.matches > 0).sort((a, b) => b[1].wins - a[1].wins || b[1].bestScore - a[1].bestScore);
      const av = (name) => (data().profiles[name] || {}).avatar || '🙂';
      body = ps.length ? '<div class="list">' + ps.map(([name, s], i) =>
        '<div class="li ' + (i === 0 ? 'gold' : '') + '"><span class="n">' + (i + 1) + '</span>' +
        '<span class="who"><b>' + k.esc(av(name)) + ' ' + k.esc(name) + '</b><small>' + s.matches + ' ' + k.plural(s.matches, 'partia', 'partie', 'partii') + ' · ' + Math.round(100 * s.wins / s.matches) + '% wygranych · rekord ' + s.bestScore + '</small></span>' +
        '<span class="sc">' + s.wins + '<small>' + k.plural(s.wins, 'wygrana', 'wygrane', 'wygranych') + '</small></span></div>').join('') + '</div>' : '<div class="empty">Ranking pojawi się po pierwszej partii.</div>';
    }
    k.show('<div class="page">' + k.header('Rekordy – tysiąc', 'tMenu') +
      '<div class="tabs">' + [['top', 'Wyniki'], ['players', 'Gracze']].map(([v, l]) => '<button class="' + (v === tab ? 'on' : '') + '" data-act="tTab" data-tab="' + v + '">' + l + '</button>').join('') + '</div>' +
      '<div class="scroll">' + body + '</div></div>');
  }

  function stats() {
    const k = K();
    k.view.name = 'tstats';
    const p = prof();
    const s = S.tStats(data(), p.name);
    const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '–');
    const tile = (v, l) => '<div class="tile"><b>' + v + '</b><span>' + l + '</span></div>';
    const hist = td().history.filter((h) => h.name === p.name).slice(0, 20);
    k.show('<div class="page">' + k.header(k.esc(p.avatar) + ' ' + k.esc(p.name) + ' – tysiąc', 'tMenu') + '<div class="scroll">' +
      '<div class="section-t">Partie</div>' +
      '<div class="tiles">' + tile(s.matches, 'rozegrane') + tile(s.wins, 'wygrane 🏆') + tile(pct(s.wins, s.matches), 'skuteczność') +
        tile(s.bestScore === null ? '–' : s.bestScore, 'rekord pkt') + tile(s.streak, 'obecna seria') + tile(s.bestStreak, 'najlepsza seria') + '</div>' +
      '<div class="section-t">Rozdania</div>' +
      '<div class="tiles">' + tile(s.deals, 'rozegrane') + tile(s.played, 'grałeś') + tile(pct(s.made, s.played), 'ugrane') +
        tile(s.highestMade || '–', 'najwyższy kontrakt') + tile(s.bombs, 'bomby') + tile(s.points, 'pkt łącznie') + '</div>' +
      '<div class="section-t">Według poziomu</div>' +
      '<div class="field"><table class="lv"><tr><th>Poziom</th><th>Partie</th><th>Wygrane</th><th>%</th></tr>' +
        ['easy', 'medium', 'hard'].map((l) => { const b = s.byLevel[l]; return '<tr><td>' + T.LEVEL_NAMES[l] + '</td><td>' + b.m + '</td><td>' + b.w + '</td><td>' + pct(b.w, b.m) + '</td></tr>'; }).join('') +
      '</table></div>' +
      '<div class="section-t">Ostatnie partie</div>' +
      (hist.length ? '<div class="list">' + hist.map((h) =>
        '<div class="li"><span class="n">' + OUT[h.outcome].emoji + '</span><span class="who"><b>' + h.place + '. miejsce' + (h.surrendered ? ' (poddana)' : '') + '</b><small>' +
        h.players + ' graczy · ' + T.LEVEL_NAMES[h.level] + ' · ' + h.deals + ' rozd. · ' + k.fmtDate(h.date) + '</small></span><span class="sc">' + h.score + '<small>pkt</small></span></div>').join('') + '</div>'
        : '<div class="empty">Brak rozegranych partii.</div>') +
      '</div></div>');
  }

  function rulesHTML() {
    const mf = tg ? !!tg.m.meldFirst : !!td().settings.meldFirst;
    return '<div class="rules">' +
      '<h3>Cel gry</h3><p>Zdobyć jako pierwszy <b>1000 punktów</b>. Punkty zdobywa się za karty wzięte w lewach i za meldunki.</p>' +
      '<h3>Karty i punkty</h3><p>Talia 24 kart. Starszeństwo w kolorze: 9, W, D, K, 10, A. Punkty: <b>A 11, 10 10, K 4, D 3, W 2, 9 0</b> – razem 120.</p>' +
      '<p>Meldunek to król i dama w jednym kolorze: ' + suitHTML(0) + ' 100, ' + suitHTML(1) + ' 80, ' + suitHTML(2) + ' 60, ' + suitHTML(3) + ' 40.</p>' +
      '<h3>Rozdanie</h3><ul><li><b>3 graczy:</b> po 7 kart, 3 karty do musiku.</li><li><b>2 graczy:</b> po 10 kart i dwa musiki po 2 karty.</li>' +
        '<li><b>4 graczy:</b> rozdający pauzuje, pozostali grają jak we trzech.</li></ul>' +
      '<h3>Licytacja</h3><ul><li>Gracz po lewej rozdającego musi zacząć od <b>100</b>.</li><li>Następni podbijają o 10 albo pasują. Pas jest ostateczny.</li>' +
        '<li>Ponad <b>120</b> można licytować tylko z meldunkiem na ręce, najwyżej do 120 plus wartość meldunków.</li></ul>' +
      '<h3>Musik</h3><ul><li><b>3 graczy:</b> grający odkrywa musik, bierze go i daje każdemu przeciwnikowi po jednej karcie.</li>' +
        '<li><b>2 graczy:</b> grający wybiera jeden musik, bierze go i odkłada 2 karty – ich punkty liczą się jemu. Drugi musik nie bierze udziału w grze.</li>' +
        '<li>Potem grający może podnieść kontrakt (tak samo: ponad 120 tylko z meldunkiem) albo rzucić <b>bombę</b>.</li></ul>' +
      '<h3>Bomba</h3><p>Raz na partię grający może zrezygnować z rozdania: sam nic nie traci, a obrońcy dostają po 60 punktów.</p>' +
      '<h3>Rozgrywka</h3><ul><li>Pierwszą lewę zaczyna grający. Lewę bierze najwyższa karta w kolorze wyjścia albo najwyższy atut.</li>' +
        '<li>Trzeba <b>dołożyć do koloru</b> i <b>przebić</b>, jeśli się da. Bez koloru trzeba dać <b>atut</b> (i przebić atut, jeśli się da). Dopiero bez koloru i atutu – dowolną kartę.</li>' +
        '<li><b>Meldunek:</b> wychodząc królem albo damą, mając drugą kartę pary, zgłaszasz meldunek – dostajesz jego punkty, a ten kolor staje się atutem (do następnego meldunku). ' + (mf ? 'W tej partii można meldować już w pierwszej lewie' : 'W pierwszej lewie nie można meldować') + ' (zmienisz to w ustawieniach nowej gry). Karty, którymi możesz zameldować, mają znaczek 👑.</li></ul>' +
      '<h3>Liczenie punktów</h3><ul><li>Grający, który zdobył co najmniej tyle, ile zagrał, dopisuje sobie kontrakt; jeśli nie – odejmuje go.</li>' +
        '<li>Obrońcy dopisują swoje punkty zaokrąglone do dziesiątek (końcówka 5 w górę).</li></ul>' +
      '<h3>Beczka</h3><ul><li>Od <b>800</b> punktów jest się na beczce. Punkty z obrony nie wprowadzą nikogo ponad 800.</li>' +
        '<li>Na beczce punkty zdobywa się tylko z wygranej licytacji. Kto w 3 rozdaniach nie dojdzie do 1000, spada o 120.</li>' +
        '<li>Partię wygrywa ten, kto pierwszy osiągnie 1000.</li></ul>' +
      '<h3>Wskazówki</h3><ul><li>Licytując, licz pewne lewy (asy, dziesiątki przy asach) i meldunki, które zdążysz zgłosić.</li>' +
        '<li>Meldunek zgłaszaj, gdy masz już lewę – najlepiej wychodząc damą.</li><li>💡 podpowiada kartę, którą zagrałby trudny komputer.</li></ul>' +
      '</div>';
  }

  function rules() {
    const k = K();
    k.view.name = 'trules';
    k.show('<div class="page">' + k.header('Zasady – tysiąc', 'tMenu') + '<div class="scroll">' + rulesHTML() + '</div></div>');
  }

  /* ---------------- akcje ---------------- */
  const actions = {
    tMenu: menu,
    tSetup: setup,
    tStart: startNew,
    tResume: resume,
    tRecords: records,
    tStats: stats,
    tRules: rules,
    tTab(el) { K().view.ttab = el.dataset.tab; records(); },
    tSet(el) {
      const st = td().settings;
      const key = el.dataset.key;
      st[key] = key === 'players' ? +el.dataset.val : key === 'meldFirst' ? el.dataset.val === 'true' : el.dataset.val;
      K().save();
      setup();
    },
    tPass() { submit({ t: 'pass' }); },
    tBid() { submit({ t: 'bid', v: tg.bidVal }); },
    tBidStep(el) { tg.bidVal += +el.dataset.d; render(); },
    tMusik(el) { submit({ t: 'musik', i: +el.dataset.i }); },
    tGive() { if (tg.sel.length === 2) submit({ t: 'give', cards: tg.sel.slice() }); },
    tDiscard() { if (tg.sel.length === 2) submit({ t: 'discard', cards: tg.sel.slice() }); },
    tClearSel() { tg.sel = []; render(); },
    tDeclare() { submit({ t: 'declare', v: tg.decVal }); },
    tDecStep(el) { tg.decVal += +el.dataset.d; render(); },
    tBomb() { K().confirmBox('Bomba: rezygnujesz z rozdania, przeciwnicy dostają po ' + T.BOMB_PTS + ' pkt. Można ją rzucić tylko raz w partii.', 'tDoBomb', '💣 Bomba'); },
    tDoBomb() { K().closeOverlay(); submit({ t: 'bomb' }); },
    tHint() {
      const g = tg;
      if (!g || !g.waiting) return;
      const s = g.m.state;
      g.hint = AI.chooseAction(s, s.turn, 'hard', { budgetMs: 700 }).c;
      render();
    },
    tSkip() { if (tg) { tg.fast = true; render(); } },
    tNextDeal: nextDeal,
    tMatchOver() { if (tg) finishMatch(tg.m); },
    tTable() {
      const m = tg ? tg.m : null;
      if (!m) return;
      const k = K();
      const wasPaused = tg.paused;
      tg.paused = true;
      const back = k.$('.overlay') ? 'tReopen' : 'tCloseTable';
      tg.reopen = back === 'tReopen' ? k.$('.overlay .sheet').innerHTML : null;
      tg.wasPaused = wasPaused;
      k.overlay('<h3>Tabela wyników</h3>' + tableHTML(m) + '<button class="btn primary" data-act="' + back + '">Wróć</button>', true);
    },
    tCloseTable() { K().closeOverlay(); if (tg) tg.paused = tg.wasPaused; },
    tReopen() { if (tg && tg.reopen) { K().overlay(tg.reopen, true); tg.paused = tg.wasPaused; } },
    tPause() {
      if (!tg) return;
      tg.paused = true;
      K().overlay('<h3>Pauza</h3>' +
        '<button class="btn primary" data-act="tClosePause">Wróć do gry</button>' +
        '<button class="btn" data-act="tRulesIn">📖 Zasady</button>' +
        '<button class="btn" data-act="tMenu">Wyjdź do menu<small>partia zostanie zapisana</small></button>' +
        '<button class="btn danger" data-act="tSurrender">Poddaj partię<small>liczy się jako ostatnie miejsce</small></button>');
    },
    tClosePause() { K().closeOverlay(); if (tg) tg.paused = false; },
    tRulesIn() { K().overlay(rulesHTML() + '<button class="btn primary" data-act="tClosePause">Wróć do gry</button>'); },
    tSurrender() { K().confirmBox('Poddanie partii liczy się jako ostatnie miejsce.', 'tDoSurrender', 'Poddaj'); },
    tDoSurrender() {
      const g = tg;
      if (!g) return menu();
      const m = g.m;
      stop();
      T.surrender(m);
      finishMatch(m);
    },
  };

  G.PAN.TUI = { menu, stop, render, onCard, actions, savedMatch, isPlaying: () => !!tg, unpause: () => { if (tg) tg.paused = false; },
    _debug: { state: () => tg && tg.m.state, me: () => tg && myLocal(tg.m), waiting: () => !!(tg && tg.waiting), render } };
})(window);
