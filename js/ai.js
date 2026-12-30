/*
 * PAN — przeciwnicy komputerowi.
 *
 *  easy   – pozbywa się najsłabszych kart, nie rozbija czwórek, w porę bierze
 *           wysokie karty ze stosu (prosta strategia, czasem gra przypadkowo).
 *  medium – Monte Carlo (PIMC): losuje możliwe układy kart przeciwników (zgodne
 *           z tym, co widział: własna ręka, stos, karty wzięte przez innych)
 *           i każdy możliwy ruch rozgrywa do końca setki razy.
 *  hard   – ISMCTS (Information Set Monte Carlo Tree Search, Cowling, Powley
 *           i Whitehouse 2012): przy każdym losowym układzie kart schodzi w głąb
 *           drzewa ruchów wszystkich graczy i uczy się, które odpowiedzi są
 *           dobre, więc planuje kilka ruchów naprzód zamiast oceniać tylko
 *           najbliższy. Korzysta z czasu do namysłu.
 * Żaden poziom nie podgląda cudzych kart.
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

  const MEDIUM = { rnd: 0.1, vd: 0.3, vdMin: 2 };

  /** Ruchy różniące się tylko kolorem są równoważne (poza wariantem z pikami). */
  function moveKey(s, m) {
    if (m.t === 'draw') return 'd';
    if (m.cards.length > 1) return 'm' + m.cards.length + ':' + rank(m.cards[0]) + (m.spadeTop === false ? 'n' : '');
    return 's' + rank(m.cards[0]) + (s.spadesBack && suit(m.cards[0]) === SPADE ? 'p' : '');
  }

  function candidates(s, moves) {
    const seen = new Set();
    const out = [];
    for (const m of moves) {
      const key = moveKey(s, m);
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

  /** Poziom średni: płaskie Monte Carlo z losowaniem układów kart (PIMC). */
  function pimc(s, p, moves, rng, opts) {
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

  /* ---------- poziom trudny: ISMCTS ---------- */

  /** Wyniki wszystkich graczy po zakończonej (albo przerwanej) symulacji. */
  function results(d) {
    const out = new Float64Array(d.n);
    for (let q = 0; q < d.n; q++) out[q] = score(d, q);
    return out;
  }

  function rolloutAll(d, rng) {
    let steps = 0;
    while (!d.done && steps < 300) {
      const mv = legalMoves(d, d.turn);
      applyMove(d, mv.length === 1 ? mv[0] : heuristic(d, d.turn, mv, rng, MEDIUM));
      steps++;
    }
    return results(d);
  }

  const UCB_C = 0.7;

  /**
   * SO-ISMCTS: jedno drzewo ruchów wspólne dla wszystkich losowych układów kart.
   * Węzeł zbiera wyniki gracza, który wykonał prowadzący do niego ruch; wybór
   * dziecka według UCB liczonego od tego, ile razy ruch był w ogóle dostępny.
   */
  function ismcts(s, p, moves, rng, opts) {
    const cands = candidates(s, moves);
    if (cands.length === 1) return cands[0];
    const whole = plays(cands).find((m) => m.cards.length === s.hands[p].length);
    if (whole) return whole;

    const budget = (opts && opts.budgetMs) || 700;
    const maxIter = ((opts && opts.maxIter) || 1500) * cands.length;
    const root = { ch: new Map() };
    const t0 = now();
    for (let it = 0; it < maxIter; it++) {
      const d = determinize(s, p, rng);
      let node = root;
      const path = [];
      while (!d.done) {
        const legal = legalMoves(d, d.turn);
        const byKey = new Map();
        for (const m of legal) { const k = moveKey(d, m); if (!byKey.has(k)) byKey.set(k, m); }
        const untried = [];
        for (const k of byKey.keys()) {
          const c = node.ch.get(k);
          if (c) c.a++; else untried.push(k);
        }
        if (untried.length) {
          const k = untried[Math.floor(rng() * untried.length)];
          const child = { ch: new Map(), n: 0, a: 1, w: 0, q: d.turn };
          node.ch.set(k, child);
          applyMove(d, byKey.get(k));
          path.push(child);
          break;
        }
        let best = null, bestU = -Infinity;
        for (const k of byKey.keys()) {
          const c = node.ch.get(k);
          const u = c.w / c.n + UCB_C * Math.sqrt(Math.log(c.a) / c.n);
          if (u > bestU) { bestU = u; best = k; }
        }
        node = node.ch.get(best);
        applyMove(d, byKey.get(best));
        path.push(node);
      }
      const res = d.done ? results(d) : rolloutAll(d, rng);
      for (const nd of path) { nd.n++; nd.w += res[nd.q]; }
      if ((it & 15) === 15 && now() - t0 > budget) break;
    }
    let bestK = null, bestN = -1;
    for (const [k, c] of root.ch) if (c.n > bestN) { bestN = c.n; bestK = k; }
    return cands.find((m) => moveKey(s, m) === bestK) || cands[0];
  }

  /** Wybór ruchu dla gracza p na danym poziomie ('easy' | 'medium' | 'hard'). */
  function chooseMove(s, p, level, opts) {
    const rng = (opts && opts.rng) || Math.random;
    const moves = legalMoves(s, p);
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];
    if (level === 'hard') return ismcts(s, p, moves, rng, opts);
    if (level === 'medium') return pimc(s, p, moves, rng, opts);
    return heuristic(s, p, moves, rng, MEDIUM);
  }

  G.PAN.AI = { chooseMove, determinize };
})(typeof window !== 'undefined' ? window : globalThis);
