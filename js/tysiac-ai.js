/*
 * Tysiąc — przeciwnicy komputerowi. Żaden poziom nie podgląda cudzych kart.
 *
 *  easy   – licytuje ostrożnie z oceny ręki, gra prostymi regułami (wychodzi asami,
 *           melduje, bije najtańszą kartą, zrzuca słabe).
 *  medium – trafniejsza ocena ręki, rozgrywka Monte Carlo (PIMC): losuje możliwe
 *           układy kart (zgodne z tym, kto czego nie ma) i rozgrywa każdy ruch do końca.
 *  hard   – licytacja i kontrakt z symulacji setek rozdań, rozgrywka ISMCTS
 *           (przeszukiwanie drzewa ruchów przy ukrytych kartach).
 */
(function (G) {
  'use strict';
  const T = G.PAN.T;
  const { rank, suit, str, pts, MELD, KING, QUEEN, hasMarriage, maxBid, playable, winningIndex, apply, clone, shuffle } = T;

  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const pickRandom = (arr, rng) => arr[Math.floor(rng() * arr.length)];
  const TOP_DOWN = [5, 1, 4, 3, 2, 0]; // wartości od najsilniejszej: A, 10, K, D, W, 9

  /* ---------------- ocena kart ---------------- */

  /** Czy karta c jest najwyższą jeszcze niezagraną w swoim kolorze (z punktu widzenia ręki h). */
  function isBoss(s, h, c) {
    const su = suit(c);
    for (const r of TOP_DOWN) {
      const x = r * 4 + su;
      if (x === c) return true;
      if (!s.played.includes(x) && !h.includes(x)) return false;
    }
    return true;
  }

  /** Jak bardzo warto kartę zatrzymać (do oddawania i odkładania). */
  function keepValue(h, c) {
    const r = rank(c), su = suit(c);
    let v = str(c) * 3 + pts(c);
    if (r === 5) v += 60;
    if (r === 1 && h.includes(5 * 4 + su)) v += 40;
    if ((r === KING || r === QUEEN) && hasMarriage(h, su)) v += 80 + MELD[su] / 4;
    const len = h.filter((x) => suit(x) === su).length;
    if (len >= 4) v += 6;
    return v;
  }

  /** Szacunek punktów, które ręka ugra jako grający (bez musiku). */
  function estimate(h, k) {
    let e = 0, aces = 0;
    for (let su = 0; su < 4; su++) {
      const mine = h.filter((c) => suit(c) === su);
      if (!mine.length) continue;
      let seq = 0;
      for (const r of TOP_DOWN) {
        if (mine.includes(r * 4 + su)) { seq++; e += PTS_OF(r) + (k - 1) * 4; } else break;
      }
      if (mine.includes(5 * 4 + su)) aces++;
      if (!seq && mine.includes(1 * 4 + su)) e += mine.length >= 3 ? 8 : 3; // goła dziesiątka
      if (mine.length >= 4) e += (mine.length - 3) * 6;                       // długi kolor
    }
    for (let su = 0; su < 4; su++) {
      if (hasMarriage(h, su)) e += aces || h.some((c) => rank(c) === 1) ? MELD[su] : MELD[su] * 0.6;
    }
    return e;
  }
  const PTS_OF = (r) => T.PTS[r];

  /* ---------------- prosta rozgrywka ---------------- */

  function cheapest(cards) {
    return cards.reduce((a, c) => (pts(c) < pts(a) || (pts(c) === pts(a) && str(c) < str(a)) ? c : a));
  }

  function leadH(s, p, legal) {
    const h = s.hands[p];
    // Meldunek: zagraj damę z najcenniejszej pary.
    if (s.trickNo > 0 || s.meldFirst) {
      let best = -1;
      for (let su = 0; su < 4; su++) if (hasMarriage(h, su) && (best < 0 || MELD[su] > MELD[best])) best = su;
      if (best >= 0) return QUEEN * 4 + best;
    }
    // Pewniaki: najpierw asy i najwyższe karty kolorów (atuty na końcu).
    const bosses = legal.filter((c) => isBoss(s, h, c) && str(c) >= 4 && !((rank(c) === KING || rank(c) === QUEEN) && hasMarriage(h, suit(c))));
    if (bosses.length) {
      const side = bosses.filter((c) => suit(c) !== s.trump);
      return (side.length ? side : bosses).reduce((a, c) => (str(c) > str(a) ? c : a));
    }
    // Inaczej coś taniego, nie rozbijając meldunków.
    const safe = legal.filter((c) => !((rank(c) === KING || rank(c) === QUEEN) && hasMarriage(h, suit(c))) && suit(c) !== s.trump);
    return cheapest(safe.length ? safe : legal);
  }

  function followH(s, p, legal) {
    const h = s.hands[p];
    const wi = winningIndex(s.trick, s.trump);
    const w = s.trick[wi].c;
    const beats = (c) => (suit(c) === suit(w) ? str(c) > str(w) : suit(c) === s.trump);
    const winners = legal.filter(beats);
    const last = s.trick.length === s.k - 1;
    if (winners.length) {
      if (last) return winners.reduce((a, c) => (str(c) < str(a) ? c : a));
      const boss = winners.filter((c) => isBoss(s, h, c));
      if (boss.length) return boss.reduce((a, c) => (str(c) < str(a) ? c : a));
      const tp = s.trick.reduce((a, t) => a + pts(t.c), 0);
      const low = winners.reduce((a, c) => (str(c) < str(a) ? c : a));
      if (tp >= 10 || pts(low) <= 4) return low;
    }
    const keep = legal.filter((c) => !((rank(c) === KING || rank(c) === QUEEN) && hasMarriage(h, suit(c))));
    return cheapest(keep.length ? keep : legal);
  }

  /** Prosta strategia rozgrywki (też w symulacjach). */
  function playH(s, p, rng, rnd) {
    const legal = playable(s, p);
    if (legal.length === 1) return legal[0];
    if (rnd && rng() < rnd) return pickRandom(legal, rng);
    return s.trick.length ? followH(s, p, legal) : leadH(s, p, legal);
  }

  /* ---------------- losowanie ukrytych kart ---------------- */

  /**
   * Losowy układ kart zgodny z wiedzą gracza p: jego ręka, zagrane karty, musik,
   * karty, które dostał lub dał, oraz to, kto nie ma jakiego koloru.
   */
  function determinize(s, p, rng) {
    const d = clone(s);
    const k = s.k;
    const loc = new Int8Array(24).fill(-9); // -9 nieznane
    for (const c of s.hands[p]) loc[c] = p;
    for (const c of s.played) loc[c] = -3;
    for (const t of s.trick) loc[t.c] = -3;
    const need = new Array(k).fill(0);
    const fixed = s.hands.map(() => []);
    for (let q = 0; q < k; q++) if (q !== p) need[q] = s.hands[q].length;
    for (let c = 0; c < 24; c++) {
      if (loc[c] !== -9) continue;
      const q = s.known[p][c];
      if (q >= 0 && q !== p && need[q] > 0) { fixed[q].push(c); need[q]--; loc[c] = q; }
      else if (q === -2) loc[c] = -2; // odłożone przez grającego (wie tylko on)
    }
    // Ukryte stosy (2 graczy): niewybrany musik i – dla obrońcy – karty odłożone.
    let pile = 0;
    if (k === 2 && s.musikIdx >= 0) {
      pile = 2;
      if (p !== s.declarer && s.discard.length) pile += 2;
    }
    const pool = [];
    for (let c = 0; c < 24; c++) if (loc[c] === -9) pool.push(c);
    const ok = (q, c) => !(s.voids[q] & (1 << suit(c))) && str(c) < s.caps[q * 4 + suit(c)];

    let hands = null;
    for (let attempt = 0; attempt < 40 && !hands; attempt++) {
      const strict = attempt < 30;
      shuffle(pool, rng);
      const cap = need.slice();
      let pileLeft = pile;
      const out = s.hands.map(() => []);
      // Najpierw karty z najmniejszą liczbą możliwych miejsc.
      const order = pool.slice().sort((a, b) => countPlaces(a) - countPlaces(b));
      let fail = false;
      for (const c of order) {
        const opts = [];
        for (let q = 0; q < k; q++) if (q !== p && cap[q] > 0 && (!strict || ok(q, c))) opts.push(q);
        const total = opts.reduce((a, q) => a + cap[q], 0) + pileLeft;
        if (!total) { fail = true; break; }
        let x = rng() * total;
        let chosen = -1;
        for (const q of opts) { x -= cap[q]; if (x < 0) { chosen = q; break; } }
        if (chosen < 0) pileLeft--; else { out[chosen].push(c); cap[chosen]--; }
      }
      if (!fail) hands = out;
      function countPlaces(c) { let n = 0; for (let q = 0; q < k; q++) if (q !== p && ok(q, c)) n++; return n; }
    }
    if (!hands) return d; // awaryjnie: prawdziwy stan nie jest używany do decyzji, ale nie wywracamy gry
    for (let q = 0; q < k; q++) if (q !== p) d.hands[q] = fixed[q].concat(hands[q]);
    return d;
  }

  /* ---------------- ocena wyniku rozdania ---------------- */

  /** Użyteczność rozdania dla gracza q w skali 0..1. */
  function utility(s, q) {
    const d = s.declarer;
    const made = s.total[d] >= s.contract;
    if (q === d) return (made ? 0.75 : 0) + 0.25 * Math.min(s.total[d], 300) / 300;
    return (made ? 0 : 0.5) + 0.5 * Math.min(s.total[q], 160) / 160;
  }

  function rolloutPlay(d, rng) {
    while (!d.done) apply(d, { t: 'play', c: playH(d, d.turn, rng, 0.1) });
    return d;
  }

  /* ---------------- rozgrywka: PIMC i ISMCTS ---------------- */

  function pimcPlay(s, p, rng, opts) {
    const legal = playable(s, p);
    if (legal.length === 1) return legal[0];
    const budget = (opts && opts.budgetMs) || 220;
    const maxIter = (opts && opts.maxIter) || 400;
    const sum = new Float64Array(legal.length);
    const t0 = now();
    for (let it = 0; it < maxIter; it++) {
      const base = determinize(s, p, rng);
      for (let i = 0; i < legal.length; i++) {
        const d = clone(base);
        apply(d, { t: 'play', c: legal[i] });
        sum[i] += utility(rolloutPlay(d, rng), p);
      }
      if ((it & 3) === 3 && now() - t0 > budget) break;
    }
    let best = 0;
    for (let i = 1; i < legal.length; i++) if (sum[i] > sum[best]) best = i;
    return legal[best];
  }

  const UCB_C = 0.7;
  function ismctsPlay(s, p, rng, opts) {
    const legal = playable(s, p);
    if (legal.length === 1) return legal[0];
    const budget = (opts && opts.budgetMs) || 700;
    const maxIter = ((opts && opts.maxIter) || 1500) * legal.length;
    const root = { ch: new Map() };
    const t0 = now();
    for (let it = 0; it < maxIter; it++) {
      const d = determinize(s, p, rng);
      let node = root;
      const path = [];
      while (!d.done) {
        const moves = playable(d, d.turn);
        const untried = [];
        for (const c of moves) {
          const ch = node.ch.get(c);
          if (ch) ch.a++; else untried.push(c);
        }
        if (untried.length) {
          const c = pickRandom(untried, rng);
          const child = { ch: new Map(), n: 0, a: 1, w: 0, q: d.turn };
          node.ch.set(c, child);
          apply(d, { t: 'play', c });
          path.push(child);
          break;
        }
        let best = -1, bestU = -Infinity;
        for (const c of moves) {
          const ch = node.ch.get(c);
          const u = ch.w / ch.n + UCB_C * Math.sqrt(Math.log(ch.a) / ch.n);
          if (u > bestU) { bestU = u; best = c; }
        }
        node = node.ch.get(best);
        apply(d, { t: 'play', c: best });
        path.push(node);
      }
      rolloutPlay(d, rng);
      for (const nd of path) { nd.n++; nd.w += utility(d, nd.q); }
      if ((it & 7) === 7 && now() - t0 > budget) break;
    }
    let bestC = legal[0], bestN = -1;
    for (const [c, ch] of root.ch) if (ch.n > bestN && legal.includes(c)) { bestN = ch.n; bestC = c; }
    return bestC;
  }

  /* ---------------- licytacja i kontrakt ---------------- */

  /** Symulacje: rozkład punktów gracza p jako grającego (z obecnej wiedzy). */
  function simulateDeclarer(s, p, rng, opts) {
    const budget = (opts && opts.budgetMs) || 300;
    const maxN = (opts && opts.samples) || 200;
    const out = [];
    const t0 = now();
    const mine = s.hands[p];
    for (let i = 0; i < maxN; i++) {
      const d = clone(s);
      if (s.phase === 'bid') {
        // Rozdaj na nowo cudze karty i musik.
        const rest = [];
        for (let c = 0; c < 24; c++) if (!mine.includes(c)) rest.push(c);
        shuffle(rest, rng);
        let x = 0;
        for (let q = 0; q < s.k; q++) if (q !== p) d.hands[q] = rest.slice(x, x += s.hands[q].length);
        if (s.k === 3) d.musik = rest.slice(x, x + 3);
        else d.musik = [rest.slice(x, x + 2), rest.slice(x + 2, x + 4)];
        d.passed = d.passed.map((_, q) => q !== p);
        d.declarer = d.bidder = p;
        d.contract = d.bid;
        d.turn = p;
        if (s.k === 3) { for (const c of d.musik) d.hands[p].push(c); d.phase = 'give'; }
        else d.phase = 'musik';
      } else {
        const det = determinize(s, p, rng);
        d.hands = det.hands;
      }
      // Dalej prostymi decyzjami aż do końca rozdania.
      while (!d.done) {
        if (d.phase === 'play') apply(d, { t: 'play', c: playH(d, d.turn, rng, 0.05) });
        else apply(d, simpleSetup(d, rng));
      }
      out.push(d.total[p]);
      if ((i & 7) === 7 && now() - t0 > budget) break;
    }
    return out;
  }

  /** Decyzje po licytacji według prostych reguł (do symulacji i poziomu łatwego). */
  function simpleSetup(s, rng) {
    const h = s.hands[s.turn];
    switch (s.phase) {
      case 'musik': {
        const a = estimate(h.concat(s.musik[0]), 2), b = estimate(h.concat(s.musik[1]), 2);
        return { t: 'musik', i: a >= b ? 0 : 1 };
      }
      case 'give':
      case 'discard': {
        const sorted = h.slice().sort((x, y) => keepValue(h, x) - keepValue(h, y));
        return { t: s.phase, cards: sorted.slice(0, 2) };
      }
      case 'declare': return { t: 'declare', v: s.contract };
      case 'bid': return { t: 'pass' };
    }
    return null;
  }

  const successRate = (xs, v) => xs.filter((x) => x >= v).length / Math.max(1, xs.length);

  function chooseBid(s, p, level, rng, opts) {
    const next = s.bid + 10;
    const cap = maxBid(s.hands[p]);
    if (next > cap) return { t: 'pass' };
    const barrel = opts && opts.barrel;
    if (level === 'hard') {
      const xs = simulateDeclarer(s, p, rng, { budgetMs: (opts && opts.budgetMs) || 400 });
      const need = barrel ? 0.5 : 0.62;
      return successRate(xs, next) >= need ? { t: 'bid', v: next } : { t: 'pass' };
    }
    const musik = s.k === 3 ? 18 : 12;
    const e = estimate(s.hands[p], s.k) + musik;
    const margin = level === 'easy' ? 15 + (rng() - 0.5) * 30 : 5;
    return next <= e - margin + (barrel ? 15 : 0) ? { t: 'bid', v: next } : { t: 'pass' };
  }

  function chooseDeclare(s, p, level, rng, opts) {
    const h = s.hands[p];
    const cap = Math.max(s.contract, maxBid(h));
    if (level === 'hard') {
      const xs = simulateDeclarer(s, p, rng, { budgetMs: (opts && opts.budgetMs) || 400 });
      if (s.canBomb[p] && successRate(xs, s.contract) < 0.25) return { t: 'bomb' };
      let v = s.contract;
      while (v + 10 <= cap && successRate(xs, v + 10) >= 0.72) v += 10;
      return { t: 'declare', v };
    }
    const e = estimate(h, s.k) + (s.k === 2 ? T.handPts(s.discard) : 0);
    if (s.canBomb[p] && e < s.contract - (level === 'easy' ? 60 : 40)) return { t: 'bomb' };
    if (level === 'easy') return { t: 'declare', v: s.contract };
    let v = s.contract;
    while (v + 10 <= cap && v + 10 <= e - 20) v += 10;
    return { t: 'declare', v };
  }

  function chooseMusik(s, p, level, rng, opts) {
    if (level !== 'hard') return simpleSetup(s, rng);
    let best = 0, bestV = -1;
    for (let i = 0; i < 2; i++) {
      const d = clone(s);
      apply(d, { t: 'musik', i });
      const v = estimate(d.hands[p], 2);
      if (v > bestV) { bestV = v; best = i; }
    }
    return { t: 'musik', i: best };
  }

  /** Wybór akcji gracza p (= s.turn) na poziomie 'easy' | 'medium' | 'hard'. */
  function chooseAction(s, p, level, opts) {
    const rng = (opts && opts.rng) || Math.random;
    switch (s.phase) {
      case 'bid': return chooseBid(s, p, level, rng, opts);
      case 'musik': return chooseMusik(s, p, level, rng, opts);
      case 'give':
      case 'discard': return simpleSetup(s, rng);
      case 'declare': return chooseDeclare(s, p, level, rng, opts);
      case 'play': {
        let c;
        if (level === 'hard') c = ismctsPlay(s, p, rng, opts);
        else if (level === 'medium') c = pimcPlay(s, p, rng, opts);
        else c = playH(s, p, rng, 0.15);
        return { t: 'play', c };
      }
    }
    return null;
  }

  G.PAN.TAI = { chooseAction, determinize, estimate, playH, simulateDeclarer, keepValue };
})(typeof window !== 'undefined' ? window : globalThis);
