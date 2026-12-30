/*
 * PAN — przeciwnicy komputerowi.
 *
 *  easy   – często kładzie przypadkową kartę, czasem bierze ze stosu.
 *  medium – pozbywa się najsłabszych kart, nie rozbija czwórek, w porę bierze
 *           wysokie karty ze stosu.
 *  hard   – Monte Carlo: losuje możliwe układy kart przeciwników (zgodne z tym,
 *           co widział: własna ręka, stos, karty wzięte przez innych) i rozgrywa
 *           każdy możliwy ruch do końca setki razy. Nie podgląda cudzych kart.
 */
(function (G) {
  'use strict';
  const P = G.PAN;
  const { rank, suit, legalMoves, applyMove, clone, shuffle, SPADE } = P;

  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const plays = (moves) => moves.filter((m) => m.t === 'play');
  const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

  /**
   * Wspólna strategia „rozsądnego gracza” (poziom łatwy i średni, symulacje trudnego).
   *  rnd – szansa zagrania losowej karty zamiast najsłabszej,
   *  vd  – szansa celowego wzięcia kart, gdy ma się „martwe” słabe karty,
   *        a ze stosu weźmie się karty co najmniej o wartości vdMin.
   * Celowe branie jest konieczne: bez niego rozdania potrafią się zapętlić
   * (ktoś trzyma dziewiątki, a nad nimi krążą w kółko asy i króle).
   */
  function heuristic(s, p, moves, rng, cfg) {
    const m = heuristicPick(s, p, moves, rng, cfg);
    // Przy „piki cofane” czwórkę kładzie się raz z pikiem na wierzchu, raz bez.
    if (s.spadesBack && m.t === 'play' && m.cards.length > 1) {
      return { t: 'play', cards: m.cards, spadeTop: rng() < 0.5 };
    }
    return m;
  }

  function heuristicPick(s, p, moves, rng, cfg) {
    const pl = plays(moves);
    if (!pl.length) return { t: 'draw' };
    const h = s.hands[p];

    // Cała ręka jednym ruchem? Bierz.
    const whole = pl.find((m) => m.cards.length === h.length);
    if (whole) return whole;

    // Trzy dziewiątki na 9♥ albo czwórka niskich kart – wspaniała okazja.
    const multi = pl.filter((m) => m.cards.length > 1).sort((a, b) => rank(a.cards[0]) - rank(b.cards[0]));
    if (multi.length && rank(multi[0].cards[0]) <= 2) return multi[0];

    const topR = rank(P.topCard(s));
    if (cfg.vd && moves.some((m) => m.t === 'draw')) {
      const k = P.drawCount(s);
      const newTop = rank(s.stack[s.stack.length - 1 - k]);
      let dead = false;
      for (const c of h) if (rank(c) < topR) { dead = true; break; }
      let minDrawn = 9;
      for (let i = s.stack.length - k; i < s.stack.length; i++) minDrawn = Math.min(minDrawn, rank(s.stack[i]));
      if (dead && newTop < topR && minDrawn >= cfg.vdMin && rng() < cfg.vd) return { t: 'draw' };
    }

    const count = [0, 0, 0, 0, 0, 0];
    for (const c of h) count[rank(c)]++;
    let singles = pl.filter((m) => m.cards.length === 1 && count[rank(m.cards[0])] < 4);
    if (!singles.length) singles = multi.length ? [multi[0]] : pl;
    if (cfg.rnd && rng() < cfg.rnd) return pick(singles, rng);
    // Najsłabsza karta; przy równych – nie-pik (pik przy „piki cofane” odwraca kolejkę).
    singles.sort((a, b) => {
      const d = rank(a.cards[0]) - rank(b.cards[0]);
      if (d) return d;
      return (suit(a.cards[0]) === SPADE) - (suit(b.cards[0]) === SPADE);
    });
    return singles[0];
  }

  const EASY = { rnd: 0.6, vd: 0.3, vdMin: 0 };
  const MEDIUM = { rnd: 0.1, vd: 0.3, vdMin: 2 };

  /** Ruchy różniące się tylko kolorem są równoważne (poza wariantem z pikami). */
  function candidates(s, moves) {
    const seen = new Set();
    const out = [];
    for (const m of moves) {
      let key;
      if (m.t === 'draw') key = 'd';
      else if (m.cards.length > 1) key = 'm' + m.cards.length + ':' + rank(m.cards[0]) + (m.spadeTop === false ? 'n' : '');
      else key = 's' + rank(m.cards[0]) + (s.spadesBack && suit(m.cards[0]) === SPADE ? 'p' : '');
      if (!seen.has(key)) { seen.add(key); out.push(m); }
    }
    return out;
  }

  /** Losowy układ kart przeciwników zgodny z wiedzą gracza p. */
  function determinize(s, p, rng) {
    const d = clone(s);
    const seen = new Uint8Array(24);
    for (const c of s.hands[p]) seen[c] = 1;
    for (const c of s.stack) seen[c] = 1;
    for (let q = 0; q < s.n; q++) if (q !== p) for (const c of s.known[q]) seen[c] = 1;
    const pool = [];
    for (let c = 0; c < 24; c++) if (!seen[c]) pool.push(c);
    shuffle(pool, rng);
    let k = 0;
    for (let q = 0; q < s.n; q++) {
      if (q === p || s.out[q]) continue;
      const need = s.hands[q].length - s.known[q].length;
      const h = s.known[q].concat(pool.slice(k, k + need));
      k += need;
      h.sort((a, b) => a - b);
      d.hands[q] = h;
    }
    return d;
  }

  /** Wynik symulacji z punktu widzenia p: 0 = literka, im wyżej tym lepiej. */
  function score(s, p) {
    if (s.loser === p) return 0;
    const place = s.order.indexOf(p);
    if (place < 0) return 0.5; // nie skończyło się (bezpiecznik)
    if (s.remis && place === s.n - 1) return 0.75;
    return 1 + 0.25 * (s.n - 1 - place) / (s.n - 1);
  }

  const ROLLOUT_CAP = 250;

  function rollout(d, p, rng) {
    let steps = 0;
    while (!d.done && !d.out[p] && steps < ROLLOUT_CAP) {
      const q = d.turn;
      const mv = legalMoves(d, q);
      applyMove(d, mv.length === 1 ? mv[0] : heuristic(d, q, mv, rng, MEDIUM));
      steps++;
    }
    if (!d.done && d.out[p]) {
      // p już wyszedł – jest bezpieczny; miejsce = pozycja w kolejności.
      return 1 + 0.25 * (d.n - 1 - d.order.indexOf(p)) / (d.n - 1);
    }
    return score(d, p);
  }

  function hard(s, p, moves, rng, opts) {
    const cands = candidates(s, moves);
    if (cands.length === 1) return cands[0];
    const pl = plays(cands);
    const whole = pl.find((m) => m.cards.length === s.hands[p].length);
    if (whole) return whole;

    const budget = (opts && opts.budgetMs) || 220;
    const maxIter = (opts && opts.maxIter) || 600;
    const sum = new Float64Array(cands.length);
    const cnt = new Uint32Array(cands.length);
    const t0 = now();
    let it = 0;
    while (it < maxIter * cands.length) {
      // Ta sama losowa rozdanie dla wszystkich kandydatów – uczciwsze porównanie.
      const base = determinize(s, p, rng);
      for (let i = 0; i < cands.length; i++) {
        const d = clone(base);
        applyMove(d, cands[i]);
        sum[i] += rollout(d, p, rng);
        cnt[i]++;
        it++;
      }
      if ((it & 15) === 0 && now() - t0 > budget) break;
    }
    let best = 0, bestV = -1;
    for (let i = 0; i < cands.length; i++) {
      const v = sum[i] / Math.max(1, cnt[i]);
      if (v > bestV + 1e-9) { bestV = v; best = i; }
    }
    return cands[best];
  }

  /** Wybór ruchu dla gracza p na danym poziomie ('easy' | 'medium' | 'hard'). */
  function chooseMove(s, p, level, opts) {
    const rng = (opts && opts.rng) || Math.random;
    const moves = legalMoves(s, p);
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];
    if (level === 'easy') return heuristic(s, p, moves, rng, EASY);
    if (level === 'hard') return hard(s, p, moves, rng, opts);
    return heuristic(s, p, moves, rng, MEDIUM);
  }

  G.PAN.AI = { chooseMove, determinize };
})(typeof window !== 'undefined' ? window : globalThis);
