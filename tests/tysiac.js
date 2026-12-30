/*
 * Testy tysiąca. Uruchom: ./tests/run.sh (razem z testami PANa).
 */
(function () {
  const T = globalThis.PAN.T, AI = globalThis.PAN.TAI;
  let passed = 0, failed = 0;
  const ok = (c, msg) => { if (c) passed++; else { failed++; print('✗ [tysiąc] ' + msg); } };
  const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg + ' — oczekiwano ' + JSON.stringify(b) + ', jest ' + JSON.stringify(a));
  function rng(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
  const R = ['9', '10', 'W', 'D', 'K', 'A'], S = ['♥', '♦', '♣', '♠'];
  const C = (l) => { const m = /^(9|10|W|D|K|A)([♥♦♣♠])$/.exec(l); return R.indexOf(m[1]) * 4 + S.indexOf(m[2]); };
  const cs = (str) => str.split(' ').map(C);
  const L = (c) => R[T.rank(c)] + S[T.suit(c)];

  // --- talia i punkty ---
  eq([0, 1, 2, 3, 4, 5].map((r) => T.PTS[r]).reduce((a, b) => a + b) * 4, 120, 'talia ma 120 punktów');
  ok(T.str(C('10♥')) > T.str(C('K♥')) && T.str(C('A♥')) > T.str(C('10♥')), 'dziesiątka między królem a asem');
  eq(T.marriages(cs('K♥ D♥ K♠ D♠ A♣')), 140, 'meldunki ♥ i ♠');
  eq(T.maxBid(cs('A♥ A♦ 10♥')), 120, 'bez meldunku najwyżej 120');
  eq(T.maxBid(cs('K♦ D♦ A♥')), 200, 'z meldunkiem karo do 200');
  eq(T.round10(65), 70, 'zaokrąglenie 65 → 70');
  eq(T.round10(64), 60, 'zaokrąglenie 64 → 60');

  // --- rozdanie ---
  for (const k of [2, 3]) {
    const s = T.deal(k, { rng: rng(k) });
    const all = [].concat(...s.hands, ...(k === 3 ? [s.musik] : s.musik)).sort((a, b) => a - b);
    eq(all, Array.from({ length: 24 }, (_, i) => i), 'cała talia w grze (' + k + ' graczy)');
    eq(s.hands.map((h) => h.length), new Array(k).fill(k === 3 ? 7 : 10), 'po ' + (k === 3 ? 7 : 10) + ' kart');
    eq(s.bid, 100, 'pierwszy gracz licytuje 100');
  }

  // --- licytacja ---
  {
    const s = T.deal(3, { rng: rng(5) });
    s.hands[1] = cs('K♥ D♥ A♠ A♦ 9♣ W♣ 10♠');
    T.apply(s, { t: 'bid', v: 110 });
    eq(s.turn, 2, 'licytacja idzie dalej');
    T.apply(s, { t: 'pass' });
    eq(s.turn, 0, 'wraca do pierwszego');
    T.apply(s, { t: 'pass' });
    eq([s.declarer, s.contract, s.phase], [1, 110, 'give'], 'wygrywa ostatni licytujący');
    eq(s.hands[1].length, 10, 'grający bierze musik');
    ok(s.musik.every((c) => s.known[0][c] === 1 && s.known[2][c] === 1), 'musik widzą wszyscy');
    const give = [s.hands[1][0], s.hands[1][1]];
    T.apply(s, { t: 'give', cards: give });
    eq(s.hands.map((h) => h.length), [8, 8, 8], 'po oddaniu kart wszyscy mają po 8');
    ok(s.known[2][give[0]] === 2 && s.known[0][give[1]] === 0, 'każdy wie, co dostał');
    const decl = T.legalActions(s).map((a) => a.t === 'bomb' ? 'bomba' : a.v);
    ok(decl[0] === 110 && decl.includes('bomba'), 'kontrakt od 110 albo bomba');
  }
  {
    const s = T.deal(3, { rng: rng(6) });
    T.apply(s, { t: 'pass' });
    T.apply(s, { t: 'pass' });
    eq([s.declarer, s.contract], [0, 100], 'wszyscy pasują – pierwszy gra za 100');
  }
  {
    const s = T.deal(3, { rng: rng(7) });
    s.hands[1] = cs('A♥ A♦ A♠ A♣ 10♥ 10♦ 10♠');
    eq(T.legalActions(s).map((a) => a.v || 'pas'), ['pas', 110, 120], 'bez meldunku licytacja do 120');
  }

  // --- rozgrywka: kolor, przebijanie, atut ---
  const playState = (hands, trump, trick, turn) => {
    const s = T.deal(3, { rng: rng(9) });
    s.hands = hands.map(cs);
    s.phase = 'play'; s.trump = trump; s.declarer = 0; s.contract = 100; s.trickNo = 1;
    s.trick = trick.map(([p, c]) => ({ p, c: C(c) }));
    s.turn = turn;
    return s;
  };
  const legalL = (s) => T.playable(s, s.turn).map(L).sort();
  let s = playState(['9♥', 'K♥ A♥ 9♠', '10♠'], -1, [[0, 'D♥']], 1);
  eq(legalL(s), ['A♥', 'K♥'], 'trzeba dołożyć do koloru i przebić');
  s = playState(['9♥', 'W♥ 9♥ A♠', '10♠'], -1, [[0, 'D♥']], 1);
  eq(legalL(s), ['9♥', 'W♥'], 'gdy nie da się przebić – dowolna w kolorze');
  s = playState(['9♥', 'K♠ 9♠ A♦', '10♠'], 3, [[0, 'D♥']], 1);
  eq(legalL(s), ['9♠', 'K♠'], 'bez koloru trzeba dać atut');
  s = playState(['9♥', 'K♠ 9♠ A♦', '10♠'], 3, [[0, 'D♥'], [2, '10♠']], 1);
  eq(legalL(s), ['9♠', 'K♠'], 'nie da się przebić atutu – dowolny atut');
  s = playState(['9♥', 'K♣ 9♣ A♦', '10♠'], 3, [[0, 'D♥']], 1);
  eq(legalL(s), ['9♣', 'A♦', 'K♣'], 'bez koloru i atutu – dowolna karta');
  s = playState(['9♥', 'K♥ 9♥', 'A♠'], 3, [[0, 'D♥'], [2, '10♠']], 1);
  eq(legalL(s), ['9♥', 'K♥'], 'lewa przebita atutem – wystarczy dołożyć do koloru');

  // zwycięzca lewy i wnioski
  s = playState(['D♥ 9♦', 'K♣ 9♣', 'A♥ 10♥'], -1, [], 0);
  T.apply(s, { t: 'play', c: C('D♥') });
  T.apply(s, { t: 'play', c: C('9♣') });
  ok(s.voids[1] & 1, 'gracz bez kiera – zapamiętane');
  T.apply(s, { t: 'play', c: C('A♥') });
  eq([s.turn, s.cardPts[2]], [2, 14], 'as bierze lewę z punktami');

  // meldunek
  s = playState(['K♥ D♥ 9♠', 'A♣ 9♣ W♣', '10♣ K♣ D♣'], -1, [], 0);
  ok(T.isMeld(s, 0, C('D♥')), 'dama z parą na wyjściu to meldunek');
  T.apply(s, { t: 'play', c: C('D♥') });
  eq([s.trump, s.meldPts[0]], [0, 100], 'meldunek kier: 100 i atut');
  s = playState(['K♥ D♥ 9♠', 'A♣ 9♣ W♣', '10♣ K♣ D♣'], -1, [], 0);
  s.trickNo = 0;
  ok(!T.isMeld(s, 0, C('K♥')), 'w pierwszej lewie nie można meldować');
  s.meldFirst = true;
  ok(T.isMeld(s, 0, C('K♥')), 'z opcją meldunek już w pierwszej lewie');
  ok(T.clone(s).meldFirst, 'kopia stanu zachowuje opcję');
  T.apply(s, { t: 'play', c: C('K♥') });
  eq([s.trump, s.meldPts[0]], [0, 100], 'meldunek w pierwszej lewie: punkty i atut');
  s = playState(['K♥ D♥ 9♠', 'A♣ 9♣ W♣', '10♣ K♣ D♣'], -1, [], 0);
  s.trickNo = 0; s.meldFirst = true;
  ok(T.isMeld(s, 0, AI.chooseAction(s, 0, 'easy', { rng: () => 0.99 }).c), 'łatwy komputer melduje w pierwszej lewie, gdy wolno');
  {
    const m = T.createMatch({ players: 2, level: 'easy', name: 'Test', meldFirst: true, rng: rng(5) });
    ok(m.meldFirst && T.startDeal(m, rng(6)).meldFirst, 'opcja partii przechodzi do rozdania');
    const m2 = T.createMatch({ players: 2, level: 'easy', name: 'Test', rng: rng(5) });
    ok(!T.startDeal(m2, rng(6)).meldFirst, 'domyślnie bez meldunku w pierwszej lewie');
  }

  // --- całe rozdania komputerów: legalność i punkty ---
  for (let i = 0; i < 60; i++) {
    const k = i % 2 ? 3 : 2;
    const r = rng(100 + i);
    const st = T.deal(k, { rng: r });
    const lv = ['easy', 'medium', 'hard'][i % 3];
    let guard = 0;
    while (!st.done && guard++ < 200) {
      const a = AI.chooseAction(st, st.turn, lv, { rng: r, budgetMs: 3, maxIter: 20, samples: 20 });
      const legal = T.legalActions(st);
      if (!legal.some((x) => JSON.stringify(x) === JSON.stringify(a) || (x.t === 'give' && a.t === 'give' && x.cards.join() === a.cards.join()) ||
        (x.t === 'discard' && a.t === 'discard' && x.cards.slice().sort().join() === a.cards.slice().sort().join()))) {
        ok(false, 'nielegalna akcja ' + JSON.stringify(a) + ' w fazie ' + st.phase);
        break;
      }
      T.apply(st, a);
    }
    ok(st.done, 'rozdanie się kończy (' + i + ')');
    if (st.done && !st.bomb) {
      const cards = st.cardPts.reduce((a, b) => a + b, 0);
      const out = k === 2 ? T.handPts(st.musik[1 - st.musikIdx]) : 0;
      eq(cards + out, 120, 'punkty w kartach sumują się do 120 (' + i + ')');
    }
  }

  // --- partia: wynik, beczka, bomba ---
  {
    const m = T.createMatch({ players: 3, level: 'easy', name: 'Test', rng: rng(3) });
    m.dealer = 2;
    const st = T.startDeal(m, rng(4));
    eq(m.seats, [0, 1, 2], 'po rozdającym 2 licytuje 0');
    st.done = true; st.declarer = 0; st.contract = 120; st.total = [130, 45, 0];
    const row = T.closeDeal(m);
    eq(m.players.map((p) => p.score), [120, 50, 0], 'kontrakt ugrany, obrońca zaokrąglony');
    ok(row.made, 'wiersz: ugrany');
    eq(m.dealer, 0, 'rozdaje następny');
  }
  {
    const m = T.createMatch({ players: 3, level: 'easy', name: 'Test', rng: rng(3) });
    m.dealer = 2;
    m.players[1].score = 780;
    const st = T.startDeal(m, rng(4));
    st.done = true; st.declarer = 0; st.contract = 110; st.total = [90, 60, 0];
    T.closeDeal(m);
    eq(m.players.map((p) => p.score), [-110, 800, 0], 'nieugrany kontrakt na minus, obrona najwyżej do 800');
    for (let i = 0; i < 2; i++) {
      const s2 = T.startDeal(m, rng(5 + i));
      s2.done = true; s2.declarer = m.seats.indexOf(2); s2.contract = 100; s2.total = s2.total || [0, 0, 0];
      s2.total = [0, 0, 0]; s2.total[m.seats.indexOf(1)] = 60; s2.total[s2.declarer] = 100;
      T.closeDeal(m);
    }
    eq(m.players[1].score, 800, 'na beczce punkty z obrony się nie liczą');
    eq(m.players[1].barrel, 2, 'dwa rozdania na beczce');
    const s3 = T.startDeal(m, rng(9));
    s3.done = true; s3.declarer = m.seats.indexOf(2); s3.contract = 100; s3.total = [0, 0, 0]; s3.total[s3.declarer] = 100;
    T.closeDeal(m);
    eq([m.players[1].score, m.players[1].barrel], [680, 0], 'po trzech rozdaniach spada o 120');
  }
  {
    const m = T.createMatch({ players: 3, level: 'easy', name: 'Test', rng: rng(3) });
    m.dealer = 2;
    m.players[0].score = 900;
    const st = T.startDeal(m, rng(4));
    st.done = true; st.declarer = 0; st.contract = 100; st.total = [105, 10, 5];
    T.closeDeal(m);
    ok(m.over && m.result.winner === 0 && m.result.outcome === 'win', 'ugrany kontrakt z beczki kończy partię');
  }
  {
    const m = T.createMatch({ players: 3, level: 'easy', name: 'Test', rng: rng(3) });
    m.dealer = 2;
    const st = T.startDeal(m, rng(4));
    st.bomb = true; st.done = true; st.declarer = 1; st.contract = 100; st.total = [0, 0, 0];
    T.closeDeal(m);
    eq(m.players.map((p) => p.score), [60, 0, 60], 'bomba: obrońcy po 60');
    ok(m.players[1].bombUsed, 'bomba zużyta');
    const s2 = T.startDeal(m, rng(5));
    ok(!s2.canBomb[m.seats.indexOf(1)], 'drugiej bomby nie ma');
  }
  {
    const m = T.createMatch({ players: 4, level: 'easy', name: 'Test', rng: rng(3) });
    m.dealer = 1;
    const st = T.startDeal(m, rng(4));
    eq(m.seats, [2, 3, 0], 'przy 4 graczach rozdający pauzuje');
    eq(st.k, 3, 'rozdanie na 3 graczy');
  }
  {
    const m = T.createMatch({ players: 2, level: 'easy', name: 'Test', rng: rng(3) });
    const st = T.startDeal(m, rng(4));
    eq(st.k, 2, 'dwóch graczy');
    T.apply(st, { t: 'pass' });
    eq(st.phase, 'musik', 'przy 2 graczach wybór musiku');
    T.apply(st, { t: 'musik', i: 1 });
    eq(st.hands[0].length, 12, 'grający bierze 2 karty');
    const disc = st.hands[0].slice(0, 2);
    T.apply(st, { t: 'discard', cards: disc });
    eq([st.hands[0].length, st.cardPts[0]], [10, T.handPts(disc)], 'odłożone karty liczą się grającemu');
  }

  // --- cała partia komputerów ---
  {
    const m = T.createMatch({ players: 3, level: 'easy', name: 'Test', rng: rng(11) });
    m.players[0].type = 'ai'; m.players[0].level = 'easy';
    const r = rng(12);
    let deals = 0;
    while (!m.over && deals < 300) {
      const st = T.startDeal(m, r);
      while (!st.done) T.apply(st, AI.chooseAction(st, st.turn, 'easy', { rng: r }));
      T.closeDeal(m);
      deals++;
    }
    ok(m.over, 'partia komputerów dochodzi do 1000 (' + deals + ' rozdań)');
  }

  print((failed ? '❌ ' : '✅ ') + 'Tysiąc: ' + passed + ' testów zaliczonych, ' + failed + ' nieudanych');
  if (failed) throw new Error('Testy tysiąca nieudane');
})();
