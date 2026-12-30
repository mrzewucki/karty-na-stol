/*
 * Testy silnika PAN. Uruchom: ./tests/run.sh
 * (JavaScriptCore – ten sam silnik JS co Safari na iPhonie).
 */
const P = globalThis.PAN;
let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) passed++;
  else { failed++; print('✗ ' + msg); }
}
function eq(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), msg + ' — oczekiwano ' + JSON.stringify(b) + ', jest ' + JSON.stringify(a)); }

// Deterministyczny generator losowy.
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const C = (label) => {
  const m = /^(9|10|W|D|K|A)([♥♦♣♠])$/.exec(label);
  return P.RANKS.indexOf(m[1]) * 4 + P.SUITS.indexOf(m[2]);
};
const cs = (str) => str.split(' ').map(C).sort((a, b) => a - b);
function state(hands, stack, opts) {
  const s = P.deal(hands.length, { rng: rng(1) });
  s.hands = hands.map(cs);
  s.stack = stack ? cs(stack).length ? stack.split(' ').map(C) : [] : [];
  s.known = hands.map(() => []);
  s.turn = (opts && opts.turn) || 0;
  s.spadesBack = !!(opts && opts.spadesBack);
  return s;
}
const keys = (moves) => moves.map((m) => m.t === 'draw' ? 'draw' : m.cards.map(P.cardLabel).join('+')).sort();

// --- rozdanie ---
for (const n of [2, 3, 4]) {
  const s = P.deal(n, { rng: rng(n) });
  eq(s.hands.map((h) => h.length), new Array(n).fill(24 / n), 'rozdanie po równo dla ' + n);
  const all = [].concat(...s.hands).sort((a, b) => a - b);
  eq(all, Array.from({ length: 24 }, (_, i) => i), 'cała talia rozdana dla ' + n);
  ok(s.hands[s.turn].includes(0), 'zaczyna posiadacz 9♥ dla ' + n);
}

// --- otwarcie ---
let s = state(['9♥ 10♠ A♣', 'K♥ D♦ 9♦']);
eq(keys(P.legalMoves(s)), ['9♥'], 'otwarcie tylko 9♥');
s = state(['9♥ 9♦ 9♣ 9♠ A♣', 'K♥']);
eq(keys(P.legalMoves(s)), ['9♥', '9♥+9♦+9♣+9♠'], 'otwarcie czterema dziewiątkami');
P.applyMove(s, { t: 'play', cards: cs('9♠ 9♣ 9♦ 9♥') });
eq(s.stack[0], 0, '9♥ na spodzie po czwórce dziewiątek');

// --- dokładanie ---
s = state(['9♦ 10♠ D♣ K♥ A♣', 'K♦'], '9♥ W♦');
eq(keys(P.legalMoves(s)), ['A♣', 'D♣', 'K♥', 'draw'], 'nie młodsza niż walet');
s = state(['9♦ 9♣ 9♠ 10♥', 'K♦'], '9♥');
eq(keys(P.legalMoves(s)), ['10♥', '9♠', '9♣', '9♦', '9♦+9♣+9♠'].sort(), 'trzy dziewiątki na 9♥, bez brania');
s = state(['D♥ D♦ D♣ D♠ 9♣', 'K♦'], '9♥ 10♦');
ok(keys(P.legalMoves(s)).includes('D♥+D♦+D♣+D♠'), 'czwórka dam');
s = state(['D♥ D♦ D♣ D♠ 9♣', 'K♦'], '9♥ K♦');
ok(!keys(P.legalMoves(s)).some((k) => k.includes('+')), 'czwórka dam nie na króla');

// --- branie ---
s = state(['9♦', 'K♦ A♠'], '9♥ 10♦ W♣ D♥ K♠');
P.applyMove(s, { t: 'draw' });
eq(s.hands[0].map(P.cardLabel), ['9♦', 'W♣', 'D♥', 'K♠'], 'bierze 3 wierzchnie karty');
eq(s.stack.map(P.cardLabel), ['9♥', '10♦'], 'na stosie zostają 2');
eq(s.known[0].length, 3, 'wzięte karty są jawne');
eq(s.turn, 1, 'po braniu ruch następnego');
s = state(['9♦', 'K♦ A♠'], '9♥ 10♦');
P.applyMove(s, { t: 'draw' });
eq(s.stack.map(P.cardLabel), ['9♥'], '9♥ zostaje na stosie');
eq(s.hands[0].length, 2, 'bierze wszystkie poza 9♥');

// --- koniec rozdania i remis ---
s = state(['A♣', 'K♦ 9♠', '10♥ D♦'], '9♥ D♣');
P.applyMove(s, { t: 'play', cards: [C('A♣')] });
ok(s.out[0] && !s.done, 'gracz 0 wychodzi, gra trwa');
eq(s.turn, 1, 'kolej następnego');
s = state(['A♣', 'D♦ 9♠'], '9♥ D♣');
P.applyMove(s, { t: 'play', cards: [C('A♣')] });
ok(s.done && s.loser === 1, 'ostatni z kartami dostaje literkę');
s = state(['K♣', 'A♦'], '9♥ D♣');
P.applyMove(s, { t: 'play', cards: [C('K♣')] });
ok(s.done && s.remis && s.loser === null, 'remis, gdy ostatni wykłada całą rękę (jeden as)');
s = state(['A♣', 'K♦ K♥ K♣ K♠'], '9♥ D♣');
P.applyMove(s, { t: 'play', cards: [C('A♣')] });
ok(s.done && s.loser === 1, 'czwórka króli na asa – literka');
s = state(['K♣', 'A♦ A♥ A♠'], '9♥ D♣');
P.applyMove(s, { t: 'play', cards: [C('K♣')] });
ok(s.done && s.loser === 1, 'trzy asy to nie cała ręka jednym ruchem – literka');

// --- piki cofane ---
s = state(['10♠ A♥', 'K♦ A♠', 'D♦ 9♣'], '9♥', { spadesBack: true });
P.applyMove(s, { t: 'play', cards: [C('10♠')] });
eq(s.turn, 2, 'pik cofa kolejkę do poprzedniego');
s = state(['10♠ A♥', 'K♦ A♠', 'D♦ 9♣'], '9♥', { spadesBack: false });
P.applyMove(s, { t: 'play', cards: [C('10♠')] });
eq(s.turn, 1, 'bez wariantu pik nic nie zmienia');
s = state(['9♦ A♥', 'K♦ A♠', 'D♦ 9♣'], '9♥ 10♠ D♥ K♣ A♣', { spadesBack: true });
P.applyMove(s, { t: 'draw' });
eq(s.turn, 2, 'odkryty pik po braniu też cofa');

// czwórka przy pikach cofanych: pik na wierzchu albo nie
s = state(['D♥ D♦ D♣ D♠ 9♣', 'K♦ A♠', 'A♦ 9♦'], '9♥ 10♦', { spadesBack: true });
let quads = P.legalMoves(s).filter((m) => m.cards && m.cards.length === 4);
eq(quads.map((m) => m.spadeTop), [true, false], 'czwórka w dwóch wariantach');
P.applyMove(s, quads[0]);
eq(P.cardLabel(P.topCard(s)), 'D♠', 'pik na wierzchu');
eq(s.turn, 2, 'czwórka z pikiem na wierzchu cofa');
s = state(['D♥ D♦ D♣ D♠ 9♣', 'K♦ A♠', 'A♦ 9♦'], '9♥ 10♦', { spadesBack: true });
P.applyMove(s, { t: 'play', cards: cs('D♥ D♦ D♣ D♠'), spadeTop: false });
eq(s.stack.slice(-4).map(P.cardLabel), ['D♥', 'D♦', 'D♠', 'D♣'], 'pik pod treflem');
eq(s.turn, 1, 'czwórka bez pika na wierzchu nie cofa');
ok(P.isLegal(s, { t: 'play', cards: [C('K♦')] }), 'kolejny gracz gra normalnie');
s = state(['D♥ D♦ D♣ D♠ 9♣', 'K♦ A♠', 'A♦ 9♦'], '9♥ 10♦', { spadesBack: false });
quads = P.legalMoves(s).filter((m) => m.cards && m.cards.length === 4);
eq(quads.length, 1, 'bez wariantu czwórka jest jedna');
// trzy dziewiątki na 9♥ i otwarcie czterema dziewiątkami
s = state(['9♦ 9♣ 9♠ A♥', 'K♦ A♠', 'D♦ 10♣'], '9♥', { spadesBack: true });
P.applyMove(s, { t: 'play', cards: cs('9♦ 9♣ 9♠'), spadeTop: false });
eq(P.cardLabel(P.topCard(s)), '9♣', 'trzy dziewiątki bez pika na wierzchu');
eq(s.turn, 1, 'trzy dziewiątki bez cofania');
s = state(['9♥ 9♦ 9♣ 9♠ A♥', 'K♦ A♠', 'D♦ 10♣'], '', { spadesBack: true });
eq(P.legalMoves(s).filter((m) => m.cards.length === 4).length, 2, 'otwarcie czterema dziewiątkami w dwóch wariantach');
P.applyMove(s, { t: 'play', cards: cs('9♥ 9♦ 9♣ 9♠'), spadeTop: false });
eq(s.stack.map(P.cardLabel), ['9♥', '9♦', '9♠', '9♣'], '9♥ zostaje na spodzie');
eq(s.turn, 1, 'otwarcie bez cofania');
ok(!P.sameMove({ t: 'play', cards: [1, 2, 3], spadeTop: false }, { t: 'play', cards: [1, 2, 3] }), 'warianty czwórki są różnymi ruchami');

// --- symulacje wszystkich poziomów: legalność i zakończenie ---
function playDeal(levels, seed, spadesBack) {
  const r = rng(seed);
  const st = P.deal(levels.length, { rng: r, spadesBack });
  let guard = 0;
  while (!st.done && guard++ < 5000) {
    const mv = P.AI.chooseMove(st, st.turn, levels[st.turn], { rng: r, budgetMs: 2, maxIter: 30 });
    if (!P.isLegal(st, mv)) { ok(false, 'nielegalny ruch ' + JSON.stringify(mv)); return null; }
    const before = [].concat(...st.hands, st.stack).length;
    P.applyMove(st, mv);
    const after = [].concat(...st.hands, st.stack).length;
    if (before !== after) { ok(false, 'zniknęła karta'); return null; }
    for (let q = 0; q < st.n; q++) for (const c of st.known[q]) if (!st.hands[q].includes(c)) { ok(false, 'known spoza ręki'); return null; }
  }
  ok(st.done, 'rozdanie się kończy (seed ' + seed + ')');
  return st;
}
let movesTotal = 0, deals = 0;
for (let i = 0; i < 120; i++) {
  const n = 2 + (i % 3);
  const lv = ['easy', 'medium', 'hard'];
  const levels = Array.from({ length: n }, (_, k) => lv[(i + k) % 3]);
  const st = playDeal(levels, 1000 + i, i % 2 === 0);
  if (st) { movesTotal += st.moves; deals++; ok(st.order.length === n, 'pełna kolejność miejsc'); }
}
print('Średnio ruchów na rozdanie: ' + (movesTotal / deals).toFixed(1));

// --- partia: literki i koniec ---
const M = P.Match;
const m = M.create({ players: 3, level: 'easy', name: 'Test' });
let dealsPlayed = 0;
while (!m.over && dealsPlayed < 200) {
  const st = M.startDeal(m, rng(77 + dealsPlayed));
  while (!st.done) P.applyMove(st, P.AI.chooseMove(st, st.turn, 'easy', {}));
  M.closeDeal(m);
  dealsPlayed++;
}
ok(m.over && m.players.some((p) => p.letters === 3), 'partia kończy się na PAN');
ok(m.result.ranking[m.result.ranking.length - 1] === m.result.loser, 'przegrany na końcu rankingu');

// --- gra na czas ---
{
  const mt = M.create({ players: 3, level: 'easy', name: 'Test', minutes: 7 });
  eq(mt.timeLimit, 420000, 'limit 7 minut');
  eq(M.timeLeft(mt), 420000, 'na starcie cały czas');
  ok(!M.addTime(mt, 419000), 'przed limitem czas nie mija');
  eq(M.timeLeft(mt), 1000, 'zostaje sekunda');
  ok(M.addTime(mt, 2000), 'czas mija');
  eq(M.timeLeft(mt), 0, 'po limicie zostaje zero');
  ok(!M.addTime(mt, 1000), 'czas mija tylko raz');
  // rozdanie dogrywane do końca, potem koniec partii
  const st = M.startDeal(mt, rng(5));
  while (!st.done) P.applyMove(st, P.AI.chooseMove(st, st.turn, 'easy', { rng: rng(6) }));
  M.closeDeal(mt);
  ok(mt.over && mt.result.timeUp, 'po upływie czasu partia kończy się po rozdaniu');
  const lp = mt.players[mt.result.loser];
  ok(mt.players.every((p) => p.letters <= lp.letters), 'przegrywa ten z największą liczbą literek');
  eq(mt.result.ranking[mt.result.ranking.length - 1], mt.result.loser, 'przegrany na końcu rankingu (czas)');
  const mn = M.create({ players: 2, level: 'easy', name: 'Test' });
  eq(M.timeLeft(mn), Infinity, 'bez limitu czasu');
  ok(!M.addTime(mn, 1e9), 'bez limitu czas nigdy nie mija');
  // przy remisie w literkach decydują miejsca
  const mr = M.create({ players: 3, level: 'easy', name: 'Test', minutes: 10 });
  mr.players[0].placeSum = 1; mr.players[1].placeSum = 5; mr.players[2].placeSum = 3;
  M.addTime(mr, 600000);
  const s3 = M.startDeal(mr, rng(9));
  s3.done = true; s3.order = [0, 2, 1]; s3.loser = null; s3.remis = true;
  M.closeDeal(mr);
  eq(mr.result.ranking, [0, 2, 1], 'ranking po miejscach przy równych literkach');
  eq(mr.result.outcome, 'win', 'wygrana na czas');
}

// --- zapis: zmiana imienia gracza ---
{
  const S = P.Store;
  const d = S.load();
  d.history.push({ name: 'Gracz', score: 10 }, { name: 'Inny', score: 5 });
  d.top.push({ name: 'Gracz', score: 10 });
  d.saved = { over: false, players: [{ name: 'Gracz' }] };
  S.addProfile(d, 'Ola', '👩');
  d.profile = 'Gracz';
  d.profiles.Gracz.wins = 7;
  eq(S.renameProfile(d, 'Gracz', '  Marcin  '), null, 'zmiana imienia się udaje');
  eq(Object.keys(d.profiles), ['Marcin', 'Ola'], 'kolejność graczy bez zmian');
  eq(d.profiles.Marcin.name, 'Marcin', 'nowe imię w profilu');
  eq(d.profiles.Marcin.wins, 7, 'statystyki zostają');
  eq(d.profile, 'Marcin', 'aktywny gracz z nowym imieniem');
  eq(d.history.map((h) => h.name), ['Marcin', 'Inny'], 'historia z nowym imieniem');
  eq(d.top[0].name, 'Marcin', 'rekordy z nowym imieniem');
  eq(d.saved.players[0].name, 'Marcin', 'przerwana partia z nowym imieniem');
  eq(S.renameProfile(d, 'Marcin', 'Ola'), 'Taki gracz już jest.', 'nie można zająć imienia innego gracza');
  eq(S.renameProfile(d, 'Marcin', '   '), 'Podaj imię.', 'puste imię odrzucone');
  eq(S.renameProfile(d, 'Marcin', 'Marcin'), null, 'to samo imię nic nie psuje');
  eq(Object.keys(d.profiles), ['Marcin', 'Ola'], 'po nieudanych próbach bez zmian');
}

print('');
print((failed ? '❌ ' : '✅ ') + passed + ' testów zaliczonych, ' + failed + ' nieudanych');

// --- siła poziomów (informacyjnie) ---
if (globalThis.STRENGTH) {
  for (const [a, b] of [['medium', 'easy'], ['hard', 'medium'], ['hard', 'easy']]) {
    let lostA = 0, lostB = 0;
    const N = 200;
    for (let i = 0; i < N; i++) {
      const levels = i % 2 ? [a, b] : [b, a];
      const r = rng(5000 + i);
      const st = P.deal(2, { rng: r });
      while (!st.done) P.applyMove(st, P.AI.chooseMove(st, st.turn, levels[st.turn], { rng: r, budgetMs: 40, maxIter: 150 }));
      if (st.loser !== null) { if (levels[st.loser] === a) lostA++; else lostB++; }
    }
    print(a + ' vs ' + b + ': ' + a + ' dostał literkę ' + lostA + '×, ' + b + ' ' + lostB + '× (na ' + N + ')');
  }
}
if (failed) throw new Error('Testy nieudane');
