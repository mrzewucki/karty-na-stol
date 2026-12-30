/*
 * Testy pasjansa. Uruchom: ./tests/run.sh (razem z testami pozostałych gier).
 */
(function () {
  const PS = globalThis.PAN.PS;
  let passed = 0, failed = 0;
  const ok = (c, msg) => { if (c) passed++; else { failed++; print('✗ [pasjans] ' + msg); } };
  const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg + ' — oczekiwano ' + JSON.stringify(b) + ', jest ' + JSON.stringify(a));
  const C = (l) => { const m = /^(A|2|3|4|5|6|7|8|9|10|W|D|K)([♥♦♣♠])$/.exec(l); return PS.RANKS.indexOf(m[1]) * 4 + PS.SUITS.indexOf(m[2]); };
  const cs = (str) => (str ? str.split(' ').map(C) : []);
  const all52 = (s) => [].concat(s.stock, s.waste, ...s.found, ...s.tab.map((t) => t.down.concat(t.up))).filter((c) => c !== 52).sort((a, b) => a - b);
  const J = 52;
  const FULL = Array.from({ length: 52 }, (_, i) => i);

  /** Pusty stan testowy. */
  function empty(level) {
    const s = PS.deal({ level: level || 'easy', seed: 1 });
    s.stock = []; s.waste = []; s.found = [[], [], [], []];
    s.tab = s.tab.map(() => ({ down: [], up: [] }));
    return s;
  }

  // --- rozdanie ---
  for (const level of ['easy', 'medium', 'hard']) {
    const s = PS.deal({ level, seed: 42 });
    eq(all52(s), FULL, 'cała talia w grze (' + level + ')');
    eq(s.tab.map((t) => t.down.length), [0, 1, 2, 3, 4, 5, 6], 'zakryte karty w kolumnach');
    eq(s.tab.map((t) => t.up.length), [1, 1, 1, 1, 1, 1, 1], 'po jednej odkrytej');
    eq(s.stock.length, level === 'hard' ? 24 : 25, 'w talii 24 karty' + (level === 'hard' ? '' : ' i joker'));
    eq(s.stock.includes(J), level !== 'hard', 'joker tylko na łatwym i średnim');
    eq(s.draw, level === 'easy' ? 1 : 3, 'dobieranie po ' + s.draw);
  }
  eq(PS.deal({ level: 'easy', seed: 7 }).tab, PS.deal({ level: 'easy', seed: 7 }).tab, 'to samo ziarno – to samo rozdanie');

  // --- zasady ---
  {
    const s = empty();
    s.tab[0].up = cs('10♠');
    s.tab[1].up = cs('9♥');
    s.tab[2].up = cs('9♣');
    s.tab[3].down = cs('2♦'); s.tab[3].up = cs('K♥');
    ok(PS.canMove(s, { t: 'move', from: { k: 't', i: 1, n: 1 }, to: { k: 't', i: 0 } }), '9♥ na 10♠');
    ok(!PS.canMove(s, { t: 'move', from: { k: 't', i: 2, n: 1 }, to: { k: 't', i: 0 } }), '9♣ nie na 10♠ (ten sam kolor)');
    ok(PS.canMove(s, { t: 'move', from: { k: 't', i: 3, n: 1 }, to: { k: 't', i: 4 } }), 'król na puste miejsce');
    ok(!PS.canMove(s, { t: 'move', from: { k: 't', i: 1, n: 1 }, to: { k: 't', i: 4 } }), 'nie-król nie na puste');
    const ev = PS.apply(s, { t: 'move', from: { k: 't', i: 3, n: 1 }, to: { k: 't', i: 4 } });
    eq([ev.flipped, s.tab[3].up, s.tab[3].down], [C('2♦'), cs('2♦'), []], 'odsłania się zakryta karta');
    PS.apply(s, { t: 'move', from: { k: 't', i: 1, n: 1 }, to: { k: 't', i: 0 } });
    ok(PS.canMove(s, { t: 'move', from: { k: 't', i: 0, n: 2 }, to: { k: 'f', i: 3 } }) === false, 'na stos bazowy tylko jedna karta');
    s.tab[5].up = cs('A♠');
    ok(PS.canMove(s, { t: 'move', from: { k: 't', i: 5, n: 1 }, to: { k: 'f', i: 3 } }), 'as na stos bazowy');
    ok(!PS.canMove(s, { t: 'move', from: { k: 't', i: 5, n: 1 }, to: { k: 'f', i: 2 } }), 'as tylko na stos swojego koloru');
    PS.apply(s, { t: 'move', from: { k: 't', i: 5, n: 1 }, to: { k: 'f', i: 3 } });
    s.tab[6].up = cs('2♠');
    eq(PS.autoTarget(s, { k: 't', i: 6, n: 1 }), { k: 'f', i: 3 }, 'dotknięta 2♠ idzie na stos bazowy');
    eq(PS.autoTarget(s, { k: 't', i: 4, n: 1 }), null, 'król bez sensownego miejsca');
    // ciąg kart
    const s2 = empty();
    s2.tab[0].up = cs('K♠ D♥ W♣');
    s2.tab[1].down = cs('5♦'); s2.tab[1].up = cs('8♣');
    s2.tab[2].up = cs('D♦');
    ok(PS.canMove(s2, { t: 'move', from: { k: 't', i: 0, n: 1 }, to: { k: 't', i: 2 } }), 'W♣ na D♦');
    ok(!PS.canMove(s2, { t: 'move', from: { k: 't', i: 0, n: 2 }, to: { k: 't', i: 2 } }), 'D♥+W♣ nie na D♦');
    eq(PS.autoTarget(s2, { k: 't', i: 0, n: 3 }), null, 'król z całą kolumną nie przenosi się na inną pustą');
  }

  // --- joker ---
  {
    const s = empty();
    s.jout = false;
    s.waste = [J];
    s.tab[0].up = cs('5♥');
    s.tab[1].down = cs('2♣');
    ok(PS.canMove(s, { t: 'move', from: { k: 'w' }, to: { k: 't', i: 0 } }), 'joker na dowolną kartę');
    ok(PS.canMove(s, { t: 'move', from: { k: 'w' }, to: { k: 't', i: 2 } }), 'joker na wolne miejsce');
    ok(!PS.canMove(s, { t: 'move', from: { k: 'w' }, to: { k: 't', i: 1 } }), 'nie na zakrytą kartę');
    eq(PS.autoTarget(s, { k: 'w' }), null, 'jokera trzeba przeciągnąć');
    PS.apply(s, { t: 'move', from: { k: 'w' }, to: { k: 't', i: 0 } });
    s.tab[3].up = cs('D♠');
    s.tab[4].up = cs('2♥');
    ok(PS.canMove(s, { t: 'move', from: { k: 't', i: 3, n: 1 }, to: { k: 't', i: 0 } }), 'dowolna karta na jokera (D♠)');
    ok(PS.canMove(s, { t: 'move', from: { k: 't', i: 4, n: 1 }, to: { k: 't', i: 0 } }), 'dowolna karta na jokera (2♥)');
    PS.apply(s, { t: 'move', from: { k: 't', i: 3, n: 1 }, to: { k: 't', i: 0 } });
    ok(PS.canMove(s, { t: 'move', from: { k: 't', i: 0, n: 2 }, to: { k: 't', i: 2 } }), 'joker z kartą przenosi się razem');
    ok(!PS.canMove(s, { t: 'move', from: { k: 't', i: 0, n: 2 }, to: { k: 'f', i: 0 } }), 'na stos bazowy tylko sam joker');
  }
  {
    const s = empty();
    s.jout = false;
    s.tab[0].up = cs('5♥').concat([J]);
    ok(PS.canMove(s, { t: 'move', from: { k: 't', i: 0, n: 1 }, to: { k: 'f', i: 2 } }), 'joker odkłada się na dowolny stos bazowy');
    const ev = PS.apply(s, { t: 'move', from: { k: 't', i: 0, n: 1 }, to: { k: 'f', i: 2 } });
    eq([ev.jokerOut, s.jout, s.found[2], s.tab[0].up], [true, true, [], cs('5♥')], 'joker znika z gry');
    const s2 = empty();
    s2.found = [cs('A♥ 2♥ 3♥ 4♥ 5♥ 6♥ 7♥ 8♥ 9♥ 10♥ W♥ D♥'), cs('A♦ 2♦ 3♦ 4♦ 5♦ 6♦ 7♦ 8♦ 9♦ 10♦ W♦ D♦ K♦'),
      cs('A♣ 2♣ 3♣ 4♣ 5♣ 6♣ 7♣ 8♣ 9♣ 10♣ W♣ D♣ K♣'), cs('A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ W♠ D♠ K♠')];
    s2.tab[0].up = cs('K♥').concat([J]);
    ok(PS.canAutoFinish(s2), 'z jokerem na wierzchu też można dokończyć');
    let a, n = 0;
    while ((a = PS.autoFinishMove(s2)) && n++ < 5) PS.apply(s2, a);
    ok(PS.won(s2) && s2.jout, 'dokończenie odkłada jokera i układa resztę');
  }
  {
    // pozycja bez wyjścia: solver przegląda wszystko i nie znajduje wygranej
    const s = empty();
    s.tab[0].down = cs('A♠'); s.tab[0].up = cs('2♠');
    s.tab[1].down = cs('A♥'); s.tab[1].up = cs('2♥');
    s.stock = cs('3♣');
    s.found = [[], [], cs('A♣ 2♣'), []];
    const rest = new Set([].concat(...s.tab.map((t) => t.down.concat(t.up)), s.stock, ...s.found));
    s.found[1] = cs('A♦ 2♦ 3♦ 4♦ 5♦ 6♦ 7♦ 8♦ 9♦ 10♦ W♦ D♦ K♦');
    const r = PS.solve(s, { maxNodes: 5000 });
    eq([r.solved, r.limit], [false, false], 'solver rozpoznaje pozycję bez wyjścia');
  }

  // --- talia ---
  {
    const s = empty('easy');
    s.stock = cs('2♥ 3♥ 4♥');
    PS.apply(s, { t: 'draw' });
    eq([s.waste, s.stock.length], [cs('4♥'), 2], 'łatwy: dobiera 1 kartę');
    PS.apply(s, { t: 'draw' }); PS.apply(s, { t: 'draw' });
    ok(PS.canRecycle(s), 'talię można odwrócić');
    PS.apply(s, { t: 'draw' });
    eq([s.stock, s.waste, s.passes], [cs('2♥ 3♥ 4♥'), [], 1], 'odkryte wracają do talii w tej samej kolejności');
    const h = empty('hard');
    h.stock = cs('2♥ 3♥ 4♥ 5♥');
    PS.apply(h, { t: 'draw' });
    eq(h.waste, cs('5♥ 4♥ 3♥'), 'trudny: 3 karty');
    PS.apply(h, { t: 'draw' });
    eq(h.waste.length, 4, 'ostatnia karta');
    PS.apply(h, { t: 'draw' }); PS.apply(h, { t: 'draw' }); PS.apply(h, { t: 'draw' }); PS.apply(h, { t: 'draw' });
    eq(h.passes, 2, 'dwa odwrócenia = trzecie przejście');
    PS.apply(h, { t: 'draw' }); PS.apply(h, { t: 'draw' });
    ok(!PS.canMove(h, { t: 'draw' }), 'trudny: po 3 przejściach koniec talii');
  }

  // --- automatyczne kończenie ---
  {
    const s = empty();
    s.found = [cs('A♥ 2♥ 3♥ 4♥ 5♥ 6♥ 7♥ 8♥ 9♥ 10♥ W♥ D♥'), cs('A♦ 2♦ 3♦ 4♦ 5♦ 6♦ 7♦ 8♦ 9♦ 10♦ W♦ D♦ K♦'),
      cs('A♣ 2♣ 3♣ 4♣ 5♣ 6♣ 7♣ 8♣ 9♣ 10♣ W♣ D♣'), cs('A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ W♠')];
    s.tab[0].up = cs('K♣ D♠');
    s.tab[1].up = cs('K♥');
    s.tab[2].up = cs('K♠');
    ok(PS.canAutoFinish(s), 'można dokończyć');
    let a, n = 0;
    while ((a = PS.autoFinishMove(s)) && n++ < 20) PS.apply(s, a);
    ok(PS.won(s), 'dokończone automatycznie');
  }

  // --- solver ---
  {
    let solved = 0, valid = true;
    for (let i = 1; i <= 12; i++) {
      const s = PS.deal({ level: 'easy', seed: i * 101 });
      const r = PS.solve(s, { maxNodes: 4000 });
      if (!r.solved) continue;
      solved++;
      const d = PS.clone(s);
      for (const m of r.moves) { if (!PS.canMove(d, m)) { valid = false; break; } PS.apply(d, m); }
      if (!PS.won(d)) valid = false;
    }
    ok(solved >= 3, 'solver układa część rozdań (' + solved + '/12)');
    ok(valid, 'rozwiązania solvera są poprawne');
    for (const level of ['easy', 'medium']) {
      const g = PS.newGame({ level, seed: 12345, maxNodes: 4000, tries: 60 });
      ok(g.verified, 'rozdanie ' + level + ' sprawdzone jako do ułożenia');
      eq(all52(g), FULL, 'rozdanie ' + level + ' ma całą talię');
    }
    const hg = PS.newGame({ level: 'hard', seed: 5 });
    eq([hg.draw, hg.passesMax, !!hg.verified], [3, 3, false], 'trudny: losowe rozdanie, 3 przejścia');
  }

  // --- ruchy dozwolone są wykonalne, karty się nie gubią ---
  {
    const s = PS.deal({ level: 'medium', seed: 99 });
    let good = true;
    for (let step = 0; step < 300; step++) {
      const ms = PS.legalMoves(s);
      if (!ms.length) break;
      const a = ms[(step * 7) % ms.length];
      if (!PS.canMove(s, a)) { good = false; break; }
      PS.apply(s, a);
      if (JSON.stringify(all52(s)) !== JSON.stringify(FULL)) { good = false; break; }
    }
    ok(good, 'losowe ruchy nie gubią kart');
  }

  print((failed ? '❌ ' : '✅ ') + 'Pasjans: ' + passed + ' testów zaliczonych, ' + failed + ' nieudanych');
  if (failed) throw new Error('Testy pasjansa nieudane');
})();
