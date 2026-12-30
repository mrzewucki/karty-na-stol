/*
 * Makao — komputer.
 *  - łatwy: prosta strategia (pozbywa się kart, broni się, czasem zapomina „makao”);
 *  - średni: Monte Carlo (PIMC) – rozgrywa w myślach rozdanie z losowym rozkładem ukrytych kart;
 *  - trudny: to samo dłużej, z lepszą strategią w symulacjach i z pamięcią, czego kto nie miał,
 *    gdy dobierał kartę.
 * Żaden poziom nie podgląda cudzych kart ani kolejności talii.
 */
(function (G) {
  'use strict';
  const MK = G.PAN.MK;
  const { rank, suit, isBattle } = MK;
  const R_TWO = MK.TWO, R_THREE = MK.THREE, R_FOUR = MK.FOUR, R_J = MK.JACK, R_Q = MK.QUEEN, R_K = MK.KING, R_A = MK.ACE;

  const EASY = { noise: 6, aggro: 0.5, save: 0.5, smart: false, forget: 0.08 };
  const GOOD = { noise: 1.5, aggro: 1, save: 1, smart: true, forget: 0, rel: !globalThis.NOREL };

  /** Najliczniejszy kolor w kartach (z pominięciem podanych). */
  function bestSuit(h, skip) {
    const cnt = [0, 0, 0, 0];
    for (const c of h) if (!skip || !skip.includes(c)) cnt[suit(c)] += rank(c) === R_A ? 0.2 : 1 + MK.pts(c) / 20;
    let b = 0;
    for (let i = 1; i < 4; i++) if (cnt[i] > cnt[b]) b = i;
    return b;
  }
  /** Wartość 5–10, której gracz ma najwięcej (albo -1). */
  function bestDemand(h, skip) {
    const cnt = new Array(13).fill(0);
    for (const c of h) if (!skip || !skip.includes(c)) cnt[rank(c)]++;
    let b = -1, bc = 0;
    for (const r of MK.DEMANDABLE) if (cnt[r] > bc) { b = r; bc = cnt[r]; }
    return b;
  }

  /** Ocena ruchu prostą strategią (im więcej, tym lepiej). */
  function scoreMove(s, p, a, cfg, rng) {
    const h = s.hands[p];
    const nextP = MK.next(s, p), prevP = MK.prev(s, p);
    const minOpp = Math.min(...s.hands.map((x, i) => (i === p ? 99 : x.length)));
    const noise = (rng() - 0.5) * cfg.noise;
    if (a.t === 'draw') return s.attack > 0 ? -3 * s.attack + noise : -4 + noise;
    if (a.t === 'wait') return -6 - 3 * s.stops + noise;
    if (a.t === 'pass') return -3 + noise;
    const cards = a.cards, n = cards.length;
    const last = cards[n - 1], r = rank(last);
    if (n === h.length) return 1000;
    let sc = 10 + 4 * n + cards.reduce((x, c) => x + MK.pts(c), 0) / 4;
    const left = h.filter((c) => !cards.includes(c));
    // karty waleczne
    if (r === R_TWO || r === R_THREE || r === R_K) {
      const battle = cards.some(isBattle);
      if (s.attack > 0) sc += 30;
      else if (battle) {
        const target = suit(last) === 3 && r === R_K ? prevP : nextP;
        const tn = s.hands[target].length;
        sc += tn <= 2 ? 14 * cfg.aggro : tn <= 4 ? 2 * cfg.aggro : -4 * cfg.save;
        if (target === prevP && rank(last) === R_K && s.k > 2) sc += 1;
      }
    } else if (r === R_FOUR) {
      if (s.stops > 0) sc += 22;
      else sc += s.hands[nextP].length <= 2 ? 10 * cfg.aggro : -3 * cfg.save;
    } else if (r === R_Q) {
      sc -= left.length > 2 ? 7 * cfg.save : 0;
    } else if (r === R_A) {
      sc -= left.length > 2 ? 5 * cfg.save : 0;
      if (cfg.smart) sc += left.filter((c) => suit(c) === a.req).length * 2;
    } else if (r === R_J) {
      if (a.req >= 0) {
        const mine = left.filter((c) => rank(c) === a.req).length;
        sc += mine ? 3 + mine * 3 : -6;
      } else sc -= 1;
      sc -= left.length > 2 ? 2 * cfg.save : 0;
    }
    if (cfg.smart) {
      // zostaw sobie dalszą grę: karty w kolorze i wartości leżącej na wierzchu
      const ns = r === R_A ? a.req : suit(last);
      const follow = left.filter((c) => suit(c) === ns || rank(c) === r || rank(c) === R_Q).length;
      sc += Math.min(follow, 3) * 1.5;
      // przeciwnik blisko końca – nie zostawiaj mu łatwego koloru
      if (minOpp <= 2 && !isBattle(last) && r !== R_FOUR) sc -= 3;
      // zachowaj obronę, gdy ręka mała
      if (left.length <= 2 && isBattle(last) && s.attack === 0) sc -= 2;
    }
    return sc + noise;
  }

  /** Ruch prostą strategią. Żądania wybierane są od razu najlepsze. */
  function heuristicMove(s, p, cfg, rng) {
    rng = rng || Math.random;
    const moves = legalMoves(s, p);
    let best = moves[0], bs = -Infinity;
    for (const a of moves) {
      const v = scoreMove(s, p, a, cfg, rng);
      if (v > bs) { bs = v; best = a; }
    }
    return best;
  }

  /** Ruchy z przyciętymi żądaniami: as – najlepszy kolor, walet – najlepsza wartość albo bez żądania. */
  function legalMoves(s, p) {
    const all = MK.legalMoves(s, p);
    const h = s.hands[p];
    return all.filter((a) => {
      if (a.t !== 'play') return true;
      const r = rank(a.cards[a.cards.length - 1]);
      if (r === R_A) return a.req === bestSuit(h, a.cards);
      if (r === R_J) { const d = bestDemand(h, a.cards); return a.req === d || a.req === -1; }
      return true;
    });
  }

  /* ---------------- Monte Carlo ---------------- */

  /** Losowy rozkład ukrytych kart zgodny z tym, co gracz p widzi. */
  function determinize(s, p, rng, useLack) {
    const d = MK.clone(s);
    const seen = new Uint8Array(52);
    for (const c of s.hands[p]) seen[c] = 1;
    for (const c of s.pile) seen[c] = 1;
    const pool = [];
    for (let c = 0; c < 52; c++) if (!seen[c]) pool.push(c);
    MK.shuffle(pool, rng);
    const used = new Uint8Array(52);
    // najpierw gracze z ograniczeniami (czego nie mieli)
    const order = [];
    for (let q = 0; q < s.k; q++) if (q !== p) order.push(q);
    if (useLack) order.sort((a, b) => (s.lack[b] ? 1 : 0) - (s.lack[a] ? 1 : 0));
    for (const q of order) {
      const n = s.hands[q].length;
      const hand = [];
      const L = useLack ? s.lack[q] : null;
      if (L) {
        const constrained = n - Math.min(L.fresh, n);
        for (let i = 0; i < pool.length && hand.length < constrained; i++) {
          const c = pool[i];
          if (used[c] || L.suits[suit(c)] || L.ranks[rank(c)]) continue;
          used[c] = 1; hand.push(c);
        }
      }
      for (let i = 0; i < pool.length && hand.length < n; i++) {
        const c = pool[i];
        if (used[c]) continue;
        used[c] = 1; hand.push(c);
      }
      d.hands[q] = hand;
    }
    d.deck = MK.shuffle(pool.filter((c) => !used[c]), rng);
    return d;
  }

  function utility(s, p, rel) {
    const me = MK.handPts(s.hands[p]);
    if (rel) {
      // punkty karne względem przeciwników (to decyduje o wyniku partii)
      let o = 0;
      for (let q = 0; q < s.k; q++) if (q !== p) o += s.done && s.winner === q ? 0 : MK.handPts(s.hands[q]);
      o /= s.k - 1;
      const mine = s.done && s.winner === p ? 0 : me;
      return (o - mine) / 60 + (s.done ? (s.winner === p ? 0.5 : 0) : 0.1 * (s.k > 2 ? 0 : 0));
    }
    if (s.done) return (s.winner === p ? 1 : 0) - me / 120;
    let opp = 0, n = 0;
    for (let q = 0; q < s.k; q++) if (q !== p) { opp += s.hands[q].length; n++; }
    return 0.4 - me / 120 + 0.08 * (opp / n - s.hands[p].length);
  }

  function rollout(d, p, cfg, rng, maxSteps) {
    let steps = 0;
    while (!d.done && steps++ < maxSteps) {
      const q = d.turn;
      const a = heuristicMove(d, q, cfg, rng);
      a.makao = true;
      MK.apply(d, a, rng);
    }
    return utility(d, p, cfg.rel);
  }

  function now() { return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now(); }

  function pimc(s, p, opts, cfg, useLack) {
    const rng = opts.rng || Math.random;
    const cands = legalMoves(s, p);
    if (cands.length === 1) return cands[0];
    const sum = new Float64Array(cands.length);
    let samples = 0;
    const t0 = now(), budget = opts.budgetMs || 200, maxSamples = opts.samples || 400;
    while (samples < maxSamples) {
      const det = determinize(s, p, rng, useLack);
      for (let i = 0; i < cands.length; i++) {
        const d = MK.clone(det);
        const a = Object.assign({}, cands[i], { makao: true });
        MK.apply(d, a, rng);
        sum[i] += rollout(d, p, cfg, rng, 160);
      }
      samples++;
      if (samples >= 4 && now() - t0 > budget) break;
    }
    let bi = 0;
    for (let i = 1; i < cands.length; i++) if (sum[i] > sum[bi]) bi = i;
    return cands[bi];
  }

  /**
   * Ruch komputera. opts: { budgetMs, samples, rng }.
   * Zwraca akcję z polem makao (łatwy czasem zapomina).
   */
  function chooseMove(s, p, level, opts) {
    opts = opts || {};
    const rng = opts.rng || Math.random;
    let a;
    if (level === 'easy') a = heuristicMove(s, p, EASY, rng);
    else if (level === 'medium') a = pimc(s, p, opts, EASY, false);
    else a = pimc(s, p, opts, GOOD, true);
    a = Object.assign({}, a);
    if (a.t === 'play') a.makao = !(level === 'easy' && rng() < EASY.forget);
    return a;
  }

  G.PAN.MKAI = { chooseMove, heuristicMove, determinize, legalMoves, bestSuit, bestDemand, EASY, GOOD };
})(typeof window !== 'undefined' ? window : globalThis);
