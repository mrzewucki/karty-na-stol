/*
 * Testy makao. Uruchom: ./tests/run.sh (razem z testami pozostałych gier).
 */
(function () {
  const MK = globalThis.PAN.MK, AI = globalThis.PAN.MKAI;
  let passed = 0, failed = 0;
  const ok = (c, msg) => { if (c) passed++; else { failed++; print('✗ [makao] ' + msg); } };
  const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg + ' — oczekiwano ' + JSON.stringify(b) + ', jest ' + JSON.stringify(a));
  function rng(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
  const C = (l) => { const m = /^(2|3|4|5|6|7|8|9|10|W|D|K|A)([♥♦♣♠])$/.exec(l); return MK.RANKS.indexOf(m[1]) * 4 + MK.SUITS.indexOf(m[2]); };
  const cs = (str) => (str ? str.split(' ').map(C) : []);
  const L = (c) => MK.label(c);
  const Ls = (a) => a.map(L).join(' ');

  /** Stan testowy: ręce, wierzch stosu, talia (dobiera się z końca). */
  function state(hands, topCard, deck, extra) {
    const s = MK.deal(hands.length, { rng: rng(1) });
    s.hands = hands.map(cs);
    s.pile = [C(topCard)];
    const used = new Set([].concat(...s.hands, s.pile));
    const d = deck ? cs(deck) : [];
    const rest = [];
    for (let c = 0; c < 52; c++) if (!used.has(c) && !d.includes(c)) rest.push(c);
    s.deck = rest.concat(d.slice().reverse());
    return Object.assign(s, extra || {});
  }
  const plays = (s, p) => MK.legalMoves(s, p).filter((a) => a.t === 'play');
  const firstCards = (s, p) => Array.from(new Set(plays(s, p).map((a) => L(a.cards[0])))).sort();
  const play = (s, cards, req, makao) => MK.apply(s, { t: 'play', cards: cs(cards), req: req === undefined ? -1 : req, makao: makao !== false }, rng(9));

  // --- talia i rozdanie ---
  eq(MK.PTS.reduce((a, b) => a + b) * 4, 380, 'suma punktów karnych w talii');
  for (const k of [2, 3, 4]) {
    const s = MK.deal(k, { rng: rng(k * 7) });
    const all = [].concat(...s.hands, s.deck, s.pile).sort((a, b) => a - b);
    eq(all, Array.from({ length: 52 }, (_, i) => i), 'cała talia w grze (' + k + ' graczy)');
    eq(s.hands.map((h) => h.length), new Array(k).fill(5), 'po 5 kart (' + k + ' graczy)');
  }
  for (let i = 0; i < 40; i++) ok(MK.isPlain(MK.top(MK.deal(3, { rng: rng(100 + i) }))), 'pierwsza karta zwykła (' + i + ')');
  ok(MK.isBattle(C('2♣')) && MK.isBattle(C('3♦')) && MK.isBattle(C('K♥')) && MK.isBattle(C('K♠')), 'karty waleczne');
  ok(!MK.isBattle(C('K♣')) && !MK.isBattle(C('K♦')) && !MK.isBattle(C('4♥')), 'K♣, K♦ i 4 nie są waleczne');

  // --- zwykłe dokładanie ---
  {
    const s = state(['7♥ 7♠ 9♣ D♦ A♠', '5♣ 6♣'], '7♣');
    eq(firstCards(s, 0), ['7♥', '7♠', '9♣', 'D♦'].sort(), 'kolor, wartość albo dama');
    const s2 = state(['5♥ K♣', '5♣'], 'D♠');
    eq(firstCards(s2, 0), ['5♥', 'K♣'].sort(), 'wszystko na damę');
    const multi = plays(s, 0).filter((a) => a.cards.length === 2).map((a) => Ls(a.cards)).sort();
    eq(multi, ['7♠ 7♥', '7♥ 7♠'], 'dwie siódemki naraz, w obu kolejnościach');
    play(s, '7♠ 7♥');
    eq(L(MK.top(s)), '7♥', 'ostatnia karta na wierzchu');
    eq(s.turn, 1, 'ruch następnego');
  }

  // --- dobieranie ---
  {
    const s = state(['5♥ 6♥', '8♣ 9♣'], '7♣', '7♦ K♦');
    eq(firstCards(s, 0), [], 'nic nie pasuje');
    MK.apply(s, { t: 'draw' }, rng(1));
    eq(L(s.drawn), '7♦', 'dobrana karta pasuje');
    eq(MK.legalMoves(s, 0).map((a) => a.t), ['play', 'pass'], 'można ją zagrać albo spasować');
    play(s, '7♦');
    eq(s.turn, 1, 'zagrana dobrana karta');
    const s2 = state(['5♥ 6♥', '8♣ 9♣'], '7♣', 'K♦');
    MK.apply(s2, { t: 'draw' }, rng(1));
    eq([s2.drawn, s2.turn, s2.hands[0].length], [-1, 1, 3], 'niepasująca dobrana karta – kolejka przechodzi');
    ok(s2.lack[0] && s2.lack[0].suits[2] && s2.lack[0].ranks[5], 'zapamiętane: nie miał trefla ani siódemki');
  }

  // --- karty waleczne ---
  {
    const s = state(['2♥ 9♣ 5♦', '2♠ 3♥ 6♣ 8♦', '7♣ 7♦'], '5♥', '4♣ 4♦ 4♥ 4♠ 9♦ 9♥ 10♣');
    play(s, '2♥');
    eq([s.attack, s.turn], [2, 1], 'dwójka: następny ma dobrać 2');
    eq(firstCards(s, 1), ['2♠', '3♥'], 'obrona: ta sama wartość albo kolor');
    play(s, '3♥');
    eq([s.attack, s.turn], [5, 2], 'atak przechodzi dalej i rośnie');
    eq(MK.legalMoves(s, 2).map((a) => a.t), ['draw'], 'bez obrony tylko dobranie');
    MK.apply(s, { t: 'draw' }, rng(1));
    eq([s.hands[2].length, s.attack, s.turn], [7, 0, 0], 'dobiera 5 kart, kolejka dalej');
  }
  {
    const s = state(['K♠ 9♣ 5♦', '6♣ 8♦', '7♣ 7♦ 10♥'], 'K♦');
    play(s, 'K♠');
    eq([s.attack, s.turn], [5, 2], 'K♠ atakuje poprzedniego gracza');
    const s2 = state(['K♥ 9♣ 5♦', '6♣ 8♦ K♠', '7♣'], '8♥');
    play(s2, 'K♥');
    eq([s2.attack, s2.turn], [5, 1], 'K♥ atakuje następnego');
    eq(firstCards(s2, 1), ['K♠'], 'na króla walecznego – drugi waleczny król');
    play(s2, 'K♠');
    eq([s2.attack, s2.turn], [10, 0], 'K♠ odbija atak do poprzedniego');
    const s3 = state(['K♣ 9♣ 5♦', '6♣ 8♦', '7♣'], '8♣');
    play(s3, 'K♣');
    eq(s3.attack, 0, 'K♣ nie atakuje');
  }

  // --- czwórki ---
  {
    const s = state(['4♥ 9♣ 5♦', '4♣ 6♣', '7♣ 7♦ 8♦'], '6♥');
    play(s, '4♥');
    eq([s.stops, s.turn], [1, 1], 'czwórka: następny czeka');
    eq(firstCards(s, 1), ['4♣'], 'obrona czwórką');
    eq(MK.legalMoves(s, 1).map((a) => a.t), ['play', 'wait'], 'albo czekanie');
    play(s, '4♣');
    eq([s.stops, s.turn], [2, 2], 'dwie kolejki czekania dla kolejnego');
    MK.apply(s, { t: 'wait' }, rng(1));
    eq([s.waits[2], s.turn], [1, 0], 'czeka teraz i jeszcze raz');
    play(s, '9♣');
    eq(s.turn, 1, '');
    MK.apply(s, { t: 'draw' }, rng(1));
    if (s.drawn >= 0) MK.apply(s, { t: 'pass' }, rng(1));
    eq([s.turn, s.waits[2]], [0, 0], 'czekający pominięty');
  }

  // --- walet ---
  {
    const s = state(['W♥ 9♣ 7♦', '7♣ 8♦ W♠', '7♠ 5♦', '6♣ 9♦'], '6♥');
    play(s, 'W♥', 5); // żądanie siódemek
    eq([s.jreq, s.turn], [5, 1], 'walet żąda siódemek');
    eq(firstCards(s, 1), ['7♣', 'W♠'], 'siódemka albo walet');
    play(s, '7♣');
    eq(s.jreq, 5, 'żądanie trwa');
    play(s, '7♠');
    MK.apply(s, { t: 'draw' }, rng(1));
    if (s.drawn >= 0) MK.apply(s, { t: 'pass' }, rng(1));
    eq(s.turn, 0, 'wraca do żądającego');
    eq(firstCards(s, 0), ['7♦'], 'żądający też kładzie siódemkę');
    play(s, '7♦');
    eq(s.jreq, -1, 'żądanie kończy się po pełnej kolejce');
    const s2 = state(['W♥ 9♣ 7♦', '5♥ 8♦'], '6♥');
    play(s2, 'W♥', -1);
    eq(firstCards(s2, 1), ['5♥'], 'walet bez żądania: kolor albo walet/dama');
    const jm = plays(state(['W♥ 9♣', '5♥'], '6♥'), 0).filter((a) => MK.rank(a.cards[0]) === MK.JACK).map((a) => a.req);
    eq(jm, [-1, 3, 4, 5, 6, 7, 8], 'żądania: bez albo 5–10');
  }

  // --- as ---
  {
    const s = state(['A♥ 9♣ 7♦', '7♣ A♠ 8♦', '5♠ 6♠'], '6♥');
    play(s, 'A♥', 2); // trefle
    eq([s.areq, s.turn], [2, 1], 'as zmienia kolor na trefl');
    eq(firstCards(s, 1), ['7♣', 'A♠'], 'trefl albo as');
    play(s, 'A♠', 1);
    eq(s.areq, 1, 'as na asa zmienia żądanie');
    eq(firstCards(s, 2), [], 'nie ma karo');
    MK.apply(s, { t: 'draw' }, rng(1));
    if (s.drawn >= 0) MK.apply(s, { t: 'pass' }, rng(1));
    eq(s.areq, 1, 'żądanie trwa, dopóki nikt nie położy karo');
    play(s, '7♦');
    eq(s.areq, -1, 'karo spełnia żądanie');
  }

  // --- makao ---
  {
    const s = state(['7♣ 8♣', '5♦ 6♦'], '6♣', '9♥ 9♦ 9♠ 10♥ 10♦ 10♠');
    ok(MK.needsMakao(s, 0, { t: 'play', cards: cs('7♣') }), 'trzeba powiedzieć makao');
    play(s, '7♣', -1, false);
    eq(s.hands[0].length, 6, 'zapomniane makao: 5 kart karnych');
    const s2 = state(['7♣ 8♣', '5♦ 6♦'], '6♣');
    play(s2, '7♣', -1, true);
    eq([s2.hands[0].length, s2.makao[0]], [1, true], 'powiedziane makao');
    MK.apply(s2, { t: 'draw' }, rng(2));
    if (s2.drawn >= 0) MK.apply(s2, { t: 'pass' }, rng(2));
    play(s2, '8♣');
    eq([s2.done, s2.winner], [true, 0], 'ostatnia karta kończy rozdanie');
  }

  // --- przetasowanie stosu ---
  {
    const s = state(['5♥', '6♦'], '7♣');
    s.pile = cs('2♣ 3♣ 9♠ 7♣');
    const all = new Set([].concat(s.hands[0], s.hands[1], s.pile));
    s.deck = [];
    for (let c = 0; c < 52; c++) if (!all.has(c)) s.deck.push(c);
    s.deck.length = 0;
    MK.drawCards(s, 0, 2, rng(3));
    eq([s.pile.length, L(MK.top(s)), s.hands[0].length, s.deck.length], [1, '7♣', 3, 1], 'stos (bez wierzchu) wraca do talii');
  }

  // --- komputer: każdy ruch dozwolony, rozdania się kończą ---
  for (const level of ['easy', 'medium', 'hard']) {
    for (const k of [2, 3, 4]) {
      const r = rng(k * 31 + level.length);
      let legal = true, finished = 0, moves = 0;
      const deals = level === 'easy' ? 30 : 2;
      for (let d = 0; d < deals; d++) {
        const s = MK.deal(k, { rng: r });
        while (!s.done) {
          const a = level === 'easy' ? AI.chooseMove(s, s.turn, level, { rng: r }) : AI.chooseMove(s, s.turn, level, { rng: r, budgetMs: 1, samples: 6 });
          if (!MK.isLegal(s, s.turn, a)) { legal = false; print('nielegalny ruch: ' + JSON.stringify(a)); break; }
          MK.apply(s, a, r);
          moves++;
        }
        if (s.done && s.moves <= 2500) finished++;
        const total = [].concat(...s.hands, s.deck, s.pile).length;
        if (total !== 52) { legal = false; print('zgubione karty: ' + total); }
      }
      ok(legal, 'komputer gra zgodnie z zasadami (' + level + ', ' + k + ' graczy)');
      eq(finished, deals, 'rozdania kończą się (' + level + ', ' + k + ' graczy, ' + moves + ' ruchów)');
    }
  }

  // --- komputer nie podgląda kart ---
  {
    const s = MK.deal(3, { rng: rng(77) });
    const d = AI.determinize(s, 0, rng(78), true);
    eq(d.hands[0], s.hands[0], 'własna ręka bez zmian');
    eq(d.hands.map((h) => h.length), s.hands.map((h) => h.length), 'liczby kart przeciwników');
    eq([].concat(...d.hands, d.deck, d.pile).sort((a, b) => a - b), Array.from({ length: 52 }, (_, i) => i), 'rozkład zawiera całą talię');
    s.lack[1] = { suits: [false, false, true, false], ranks: new Array(13).fill(false), fresh: 0 };
    let bad = 0;
    for (let i = 0; i < 20; i++) bad += AI.determinize(s, 0, rng(200 + i), true).hands[1].filter((c) => MK.suit(c) === 2).length;
    eq(bad, 0, 'trudny pamięta, że gracz nie miał trefli');
  }

  // --- partia ---
  {
    const m = MK.createMatch({ players: 3, level: 'easy', name: 'Test', limit: 100, rng: rng(5) });
    const r = rng(6);
    let deals = 0;
    while (!m.over && deals < 200) {
      const s = MK.startDeal(m, r);
      while (!s.done) MK.apply(s, AI.chooseMove(s, s.turn, 'easy', { rng: r }), r);
      const row = MK.closeDeal(m);
      ok(row.delta[row.winner] === 0, 'zwycięzca rozdania bez punktów karnych');
      deals++;
    }
    ok(m.over, 'partia dochodzi do limitu (' + deals + ' rozdań)');
    ok(m.players.some((pl) => pl.score >= 100), 'ktoś przekroczył limit');
    const rk = m.result.ranking;
    ok(m.players[rk[0]].score <= m.players[rk[rk.length - 1]].score, 'wygrywa najmniej punktów');
    eq(m.rows.length, m.result.deals, 'liczba rozdań w wyniku');
  }
  {
    const m = MK.createMatch({ players: 2, level: 'easy', name: 'Test', limit: 50, rng: rng(8) });
    const s = MK.startDeal(m, rng(9));
    s.hands[0] = [];
    s.hands[1] = cs('A♠ K♣ 7♦');
    s.done = true; s.winner = 0;
    const row = MK.closeDeal(m);
    eq([row.delta[m.seats[0]], row.delta[m.seats[1]], row.winner], [0, 28, m.seats[0]], 'punkty karne: A 11 + K 10 + 7');
  }
  {
    const m = MK.createMatch({ players: 4, level: 'easy', name: 'Test', rng: rng(10) });
    MK.startDeal(m, rng(11));
    MK.surrender(m);
    eq([m.over, m.result.outcome, m.result.humanRank], [true, 'loss', 3], 'poddanie = ostatnie miejsce');
  }

  print((failed ? '❌ ' : '✅ ') + 'Makao: ' + passed + ' testów zaliczonych, ' + failed + ' nieudanych');
  if (failed) throw new Error('Testy makao nieudane');
})();
