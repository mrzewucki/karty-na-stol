/*
 * Pasjans (Klondike) — zasady, cofanie ruchów i solver (bez interfejsu).
 *
 * Karty: liczba 0..51, wartość = c >> 2 (0=A, 1=2, … 9=10, 10=W, 11=D, 12=K), kolor = c & 3 (0=♥, 1=♦, 2=♣, 3=♠).
 * Stos bazowy i przypisany jest do koloru i (od asa do króla).
 *
 * Poziomy:
 *  - łatwy: dobieranie po 1 karcie, bez limitu przejść, rozdanie zawsze do ułożenia (sprawdzone solverem);
 *  - średni: dobieranie po 3 karty, bez limitu przejść, rozdanie zawsze do ułożenia;
 *  - trudny: dobieranie po 3 karty, najwyżej 3 przejścia przez talię, rozdanie losowe.
 *
 * Joker (łatwy i średni): karta 52, wtasowana do talii. Można go położyć na dowolnej odkrytej karcie
 * albo na wolnym miejscu w kolumnach, a na niego – dowolną kartę. Przeniesiony na stos bazowy
 * znika z gry (nie jest potrzebny do wygranej).
 */
(function (G) {
  'use strict';

  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'W', 'D', 'K'];
  const SUITS = ['♥', '♦', '♣', '♠'];
  const LEVELS = {
    easy: { draw: 1, passes: 0, solvable: true, joker: true },
    medium: { draw: 3, passes: 0, solvable: true, joker: true },
    hard: { draw: 3, passes: 3, solvable: false, joker: false },
  };
  const LEVEL_NAMES = { easy: 'łatwy', medium: 'średni', hard: 'trudny' };
  const KING = 12, JOKER = 52;
  const isJ = (c) => c === JOKER;

  const rank = (c) => c >> 2;
  const suit = (c) => c & 3;
  const red = (c) => (c & 3) < 2;
  const label = (c) => (c === JOKER ? 'joker' : RANKS[c >> 2] + SUITS[c & 3]);

  /** Generator liczb losowych z ziarnem (xorshift). */
  function rngFrom(seed) {
    let x = seed >>> 0 || 1;
    return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  }
  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /** Nowe rozdanie. opts: { level, seed }. */
  function deal(opts) {
    const lv = LEVELS[opts.level] || LEVELS.easy;
    const rng = rngFrom(opts.seed);
    const deck = shuffle(Array.from({ length: 52 }, (_, i) => i), rng);
    const tab = [];
    for (let i = 0; i < 7; i++) tab.push({ down: [], up: [] });
    for (let i = 0; i < 7; i++) {
      for (let j = i; j < 7; j++) {
        const c = deck.pop();
        if (j === i) tab[j].up.push(c); else tab[j].down.push(c);
      }
    }
    if (lv.joker) deck.splice(Math.floor(rng() * (deck.length + 1)), 0, JOKER);
    return {
      level: opts.level, seed: opts.seed, draw: lv.draw, passesMax: lv.passes,
      stock: deck, waste: [], found: [[], [], [], []], tab,
      passes: 0, moves: 0, jout: !lv.joker,
    };
  }

  function clone(s) {
    return {
      level: s.level, seed: s.seed, draw: s.draw, passesMax: s.passesMax,
      stock: s.stock.slice(), waste: s.waste.slice(), found: s.found.map((f) => f.slice()),
      tab: s.tab.map((t) => ({ down: t.down.slice(), up: t.up.slice() })),
      passes: s.passes, moves: s.moves, jout: s.jout,
    };
  }

  const last = (a) => a[a.length - 1];
  const won = (s) => s.found.every((f) => f.length === 13);
  /** Czy można jeszcze przełożyć odkryte karty z powrotem do talii. */
  const canRecycle = (s) => !s.stock.length && s.waste.length > 0 && (!s.passesMax || s.passes < s.passesMax - 1);

  /** Czy kartę c można położyć na stos bazowy. */
  const fitsFound = (s, c) => !isJ(c) && s.found[suit(c)].length === rank(c);
  /** Czy kartę c (z ewentualnymi kartami na niej) można położyć na kolumnę i. */
  function fitsTab(s, c, i) {
    const t = s.tab[i];
    if (!t.up.length) return !t.down.length && (rank(c) === KING || isJ(c));
    const top = last(t.up);
    if (isJ(c) || isJ(top)) return true; // joker pasuje wszędzie i wszystko pasuje na niego
    return red(top) !== red(c) && rank(top) === rank(c) + 1;
  }

  /** Karty, które bierze ruch ze źródła (pile: { k:'w'|'t'|'f', i, n }). */
  function takeCards(s, from) {
    if (from.k === 'w') return s.waste.length ? [last(s.waste)] : [];
    if (from.k === 'f') return s.found[from.i].length ? [last(s.found[from.i])] : [];
    const up = s.tab[from.i].up;
    const n = from.n || 1;
    return n <= up.length ? up.slice(up.length - n) : [];
  }

  /** Czy ruch jest dozwolony. a = { t:'draw' } | { t:'move', from, to:{ k:'t'|'f', i } } */
  function canMove(s, a) {
    if (a.t === 'draw') return s.stock.length > 0 || canRecycle(s);
    const cards = takeCards(s, a.from);
    if (!cards.length) return false;
    if (a.from.k === a.to.k && a.from.i === a.to.i) return false;
    if (a.to.k === 'f') return cards.length === 1 && (isJ(cards[0]) ? a.from.k !== 'f' : a.to.i === suit(cards[0]) && fitsFound(s, cards[0]));
    return fitsTab(s, cards[0], a.to.i);
  }

  /** Wykonuje ruch (bez sprawdzania). Zwraca { flipped, recycled }. */
  function apply(s, a) {
    const ev = {};
    s.moves++;
    if (a.t === 'draw') {
      if (s.stock.length) {
        const n = Math.min(s.draw, s.stock.length);
        for (let i = 0; i < n; i++) s.waste.push(s.stock.pop());
        ev.drawn = n;
      } else {
        while (s.waste.length) s.stock.push(s.waste.pop());
        s.passes++;
        ev.recycled = true;
      }
      return ev;
    }
    const n = a.from.k === 't' ? a.from.n || 1 : 1;
    let cards;
    if (a.from.k === 'w') cards = [s.waste.pop()];
    else if (a.from.k === 'f') cards = [s.found[a.from.i].pop()];
    else cards = s.tab[a.from.i].up.splice(s.tab[a.from.i].up.length - n, n);
    if (a.to.k === 'f' && isJ(cards[0])) { s.jout = true; ev.jokerOut = true; }
    else if (a.to.k === 'f') s.found[a.to.i].push(cards[0]);
    else s.tab[a.to.i].up.push(...cards);
    if (a.from.k === 't') {
      const t = s.tab[a.from.i];
      if (!t.up.length && t.down.length) { t.up.push(t.down.pop()); ev.flipped = last(t.up); }
    }
    return ev;
  }

  /** Wszystkie dozwolone ruchy. */
  function legalMoves(s) {
    const out = [];
    const tryMove = (from, to) => { const a = { t: 'move', from, to }; if (canMove(s, a)) out.push(a); };
    // na stosy bazowe
    if (s.waste.length) tryMove({ k: 'w' }, { k: 'f', i: suit(last(s.waste)) });
    for (let i = 0; i < 7; i++) if (s.tab[i].up.length) tryMove({ k: 't', i, n: 1 }, { k: 'f', i: suit(last(s.tab[i].up)) });
    // na kolumny
    for (let j = 0; j < 7; j++) {
      if (s.waste.length) tryMove({ k: 'w' }, { k: 't', i: j });
      for (let i = 0; i < 7; i++) {
        if (i === j) continue;
        const up = s.tab[i].up;
        for (let n = 1; n <= up.length; n++) tryMove({ k: 't', i, n }, { k: 't', i: j });
      }
      for (let f = 0; f < 4; f++) tryMove({ k: 'f', i: f }, { k: 't', i: j });
    }
    if (canMove(s, { t: 'draw' })) out.push({ t: 'draw' });
    return out;
  }

  /** Najlepsze miejsce dla karty dotkniętej palcem (stos bazowy, potem kolumna). */
  function autoTarget(s, from) {
    const cards = takeCards(s, from);
    if (!cards.length) return null;
    const c = cards[0];
    if (isJ(c)) return null; // jokera trzeba przeciągnąć tam, gdzie ma pomóc
    if (cards.length === 1 && from.k !== 'f' && fitsFound(s, c)) return { k: 'f', i: suit(c) };
    let best = null, bestScore = -1;
    for (let j = 0; j < 7; j++) {
      if (from.k === 't' && from.i === j) continue;
      if (!fitsTab(s, c, j)) continue;
      const t = s.tab[j];
      // wolimy kolumnę z kartami; na pustą tylko król, który coś odsłoni albo przychodzi z talii
      let sc = t.up.length ? 10 + t.down.length : 2;
      if (!t.up.length && from.k === 't' && !s.tab[from.i].down.length && from.n === s.tab[from.i].up.length) continue; // bez sensu
      if (sc > bestScore) { bestScore = sc; best = { k: 't', i: j }; }
    }
    return best;
  }

  /** Czy można dokończyć automatycznie (wszystkie karty odkryte, talia pusta). */
  const canAutoFinish = (s) => !s.stock.length && s.waste.every(isJ) && s.tab.every((t) => !t.down.length) && !won(s);

  /** Następny ruch automatycznego kończenia: najniższa karta na stos bazowy. */
  function autoFinishMove(s) {
    // najpierw odłóż jokera, jeśli leży na wierzchu
    if (s.waste.length && isJ(last(s.waste))) return { t: 'move', from: { k: 'w' }, to: { k: 'f', i: 0 } };
    for (let i = 0; i < 7; i++) if (s.tab[i].up.length && isJ(last(s.tab[i].up))) return { t: 'move', from: { k: 't', i, n: 1 }, to: { k: 'f', i: 0 } };
    let best = null, br = 99;
    for (let i = 0; i < 7; i++) {
      const up = s.tab[i].up;
      if (!up.length) continue;
      const c = last(up);
      if (fitsFound(s, c) && rank(c) < br) { br = rank(c); best = { t: 'move', from: { k: 't', i, n: 1 }, to: { k: 'f', i: suit(c) } }; }
    }
    return best;
  }

  /* ---------------- solver ---------------- */

  /** Karta jest „bezpieczna” na stos bazowy, gdy nie będzie już potrzebna w kolumnach. */
  function safeToFound(s, c) {
    if (isJ(c)) return false;
    const r = rank(c);
    if (r <= 1) return true;
    const opp = red(c) ? [2, 3] : [0, 1];
    return s.found[opp[0]].length >= r - 1 && s.found[opp[1]].length >= r - 1;
  }

  function key(s) {
    let k = s.found.map((f) => f.length).join(',') + '|' + s.stock.join(',') + '|' + s.waste.join(',') + '|' + (s.passesMax ? s.passes : 0);
    const cols = s.tab.map((t) => t.down.length + ':' + t.up.join(','));
    cols.sort();
    return k + '|' + cols.join(';');
  }

  /** Ruchy rozważane przez solver, w kolejności od najbardziej obiecujących. */
  function solverMoves(s) {
    const out = [];
    const push = (a, pri) => { if (canMove(s, a)) { a.pri = pri; out.push(a); } };
    // na stosy bazowe
    for (let i = 0; i < 7; i++) {
      const t = s.tab[i];
      if (t.up.length && !isJ(last(t.up))) push({ t: 'move', from: { k: 't', i, n: 1 }, to: { k: 'f', i: suit(last(t.up)) } }, t.up.length === 1 && t.down.length ? 90 : 70);
    }
    if (s.waste.length && !isJ(last(s.waste))) push({ t: 'move', from: { k: 'w' }, to: { k: 'f', i: suit(last(s.waste)) } }, 75);
    // joker: z talii na kolumnę (pod spodem coś odsłoni, albo przyjmie kartę) albo z gry
    if (s.waste.length && isJ(last(s.waste))) {
      for (let j = 0; j < 7; j++) push({ t: 'move', from: { k: 'w' }, to: { k: 't', i: j } }, 30);
      push({ t: 'move', from: { k: 'w' }, to: { k: 'f', i: 0 } }, 25);
    }
    for (let i = 0; i < 7; i++) if (s.tab[i].up.length && isJ(last(s.tab[i].up))) push({ t: 'move', from: { k: 't', i, n: 1 }, to: { k: 'f', i: 0 } }, 15);
    // między kolumnami: tylko gdy coś odsłania albo zwalnia kartę na stos bazowy
    for (let i = 0; i < 7; i++) {
      const t = s.tab[i];
      const up = t.up;
      for (let n = 1; n <= up.length; n++) {
        const whole = n === up.length;
        const c = up[up.length - n];
        let pri = -1;
        if (whole && t.down.length) pri = 80 + t.down.length;
        else if (!whole && fitsFound(s, up[up.length - n - 1])) pri = 50;
        if (pri < 0) continue;
        for (let j = 0; j < 7; j++) {
          if (j === i) continue;
          if (!s.tab[j].up.length && rank(c) === KING && whole && !t.down.length) continue; // król z pustej na pustą
          push({ t: 'move', from: { k: 't', i, n }, to: { k: 't', i: j } }, pri);
        }
      }
    }
    // z odkrytej talii na kolumnę
    if (s.waste.length && !isJ(last(s.waste))) for (let j = 0; j < 7; j++) push({ t: 'move', from: { k: 'w' }, to: { k: 't', i: j } }, s.tab[j].up.length ? 60 : 40);
    // ze stosu bazowego z powrotem (rzadko potrzebne)
    for (let f = 0; f < 4; f++) for (let j = 0; j < 7; j++) if (s.tab[j].up.length) push({ t: 'move', from: { k: 'f', i: f }, to: { k: 't', i: j } }, 5);
    if (canMove(s, { t: 'draw' })) out.push({ t: 'draw', pri: 20 });
    out.sort((a, b) => b.pri - a.pri);
    return out;
  }

  /**
   * Szuka rozwiązania (DFS z pamięcią odwiedzonych stanów). opts: { maxNodes }.
   * Zwraca { solved, moves (lista ruchów od stanu s), nodes } albo { solved:false } po przekroczeniu limitu.
   */
  function solve(s0, opts) {
    const maxNodes = (opts && opts.maxNodes) || 60000;
    const seen = new Set();
    let nodes = 0;
    const path = [];
    function dfs(s) {
      // ruchy bezpieczne na stos bazowy wykonujemy od razu
      const forced = [];
      for (let changed = true; changed;) {
        changed = false;
        const cand = [];
        if (s.waste.length) cand.push({ t: 'move', from: { k: 'w' }, to: { k: 'f', i: suit(last(s.waste)) } });
        for (let i = 0; i < 7; i++) if (s.tab[i].up.length) cand.push({ t: 'move', from: { k: 't', i, n: 1 }, to: { k: 'f', i: suit(last(s.tab[i].up)) } });
        for (const a of cand) {
          const c = takeCards(s, a.from)[0];
          if (canMove(s, a) && safeToFound(s, c)) { apply(s, a); forced.push(a); changed = true; break; }
        }
      }
      if (won(s)) { path.push(...forced); return true; }
      const k = key(s);
      if (seen.has(k)) return false;
      seen.add(k);
      if (++nodes > maxNodes) return false;
      for (const a of solverMoves(s)) {
        const d = clone(s);
        apply(d, a);
        if (dfs(d)) { path.unshift(...forced, a); return true; }
        if (nodes > maxNodes) return false;
      }
      return false;
    }
    const s = clone(s0);
    const ok = dfs(s);
    return { solved: ok, moves: ok ? path.map(stripPri) : null, nodes, limit: nodes > maxNodes };
  }
  const stripPri = (a) => (a.t === 'draw' ? { t: 'draw' } : { t: 'move', from: a.from, to: a.to });

  /**
   * Rozdanie zgodne z poziomem: na łatwym i średnim tylko takie, które solver ułożył.
   * opts: { level, seed (pierwsze ziarno), maxNodes, tries }. Zwraca stan (z polem solvedNodes).
   */
  function newGame(opts) {
    const lv = LEVELS[opts.level] || LEVELS.easy;
    let seed = opts.seed >>> 0 || 1;
    if (!lv.solvable) return deal({ level: opts.level, seed });
    const tries = opts.tries || 40;
    let s = null;
    for (let t = 0; t < tries; t++) {
      s = deal({ level: opts.level, seed });
      const r = solve(s, { maxNodes: opts.maxNodes || 20000 });
      if (r.solved) { s.verified = true; return s; }
      seed = (seed * 1103515245 + 12345) >>> 0 || 1;
    }
    return s;
  }

  G.PAN = G.PAN || {};
  G.PAN.PS = {
    RANKS, SUITS, LEVELS, LEVEL_NAMES, KING, JOKER, isJ,
    rank, suit, red, label, rngFrom, deal, clone, won, canRecycle, fitsFound, fitsTab, takeCards,
    canMove, apply, legalMoves, autoTarget, canAutoFinish, autoFinishMove, safeToFound, solve, newGame,
  };
})(typeof window !== 'undefined' ? window : globalThis);
