/*
 * PAN — silnik zasad gry (bez interfejsu).
 *
 * Karta to liczba 0..23: wartość = c >> 2 (0=9, 1=10, 2=J, 3=D, 4=K, 5=A),
 * kolor = c & 3 (0=♥, 1=♦, 2=♣, 3=♠). Dziewiątka kier to 0.
 *
 * Stan rozdania (s):
 *   n        liczba graczy
 *   hands    karty w rękach graczy (posortowane rosnąco)
 *   stack    stos; stack[0] to zawsze 9♥ (od pierwszego ruchu)
 *   out      czy gracz pozbył się już kart
 *   order    kolejność, w jakiej gracze wychodzili (ostatni = przegrany)
 *   turn     czyj ruch
 *   known    karty, które inni widzieli u gracza (wzięte ze stosu)
 *   done     koniec rozdania; loser = kto dostaje literkę (null przy remisie)
 */
(function (G) {
  'use strict';

  const RANKS = ['9', '10', 'W', 'D', 'K', 'A'];
  const RANK_NAMES = ['dziewiątka', 'dziesiątka', 'walet', 'dama', 'król', 'as'];
  const RANK_NAMES_PL4 = ['dziewiątki', 'dziesiątki', 'walety', 'damy', 'króle', 'asy'];
  const SUITS = ['♥', '♦', '♣', '♠'];
  const NINE_HEARTS = 0;
  const SPADE = 3;
  const MAX_MOVES = 2000; // bezpiecznik przeciw nieskończonym rozdaniom

  const rank = (c) => c >> 2;
  const suit = (c) => c & 3;
  const isRed = (c) => suit(c) < 2;
  const cardLabel = (c) => RANKS[rank(c)] + SUITS[suit(c)];
  const byNum = (a, b) => a - b;

  function shuffle(a, rng) {
    rng = rng || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /** Nowe rozdanie: 24 karty po równo (2 graczy po 12, 3 po 8, 4 po 6). */
  function deal(n, opts) {
    opts = opts || {};
    if (n < 2 || n > 4) throw new Error('Liczba graczy musi wynosić 2–4');
    const deck = shuffle(Array.from({ length: 24 }, (_, i) => i), opts.rng);
    const per = 24 / n;
    const hands = [];
    for (let i = 0; i < n; i++) hands.push(deck.slice(i * per, (i + 1) * per).sort(byNum));
    const starter = hands.findIndex((h) => h.includes(NINE_HEARTS));
    return {
      n,
      hands,
      stack: [],
      out: new Array(n).fill(false),
      order: [],
      turn: starter,
      starter,
      spadesBack: !!opts.spadesBack,
      known: hands.map(() => []),
      done: false,
      loser: null,
      remis: false,
      moves: 0,
    };
  }

  function clone(s) {
    return {
      n: s.n,
      hands: s.hands.map((h) => h.slice()),
      stack: s.stack.slice(),
      out: s.out.slice(),
      order: s.order.slice(),
      turn: s.turn,
      starter: s.starter,
      spadesBack: s.spadesBack,
      known: s.known.map((k) => k.slice()),
      done: s.done,
      loser: s.loser,
      remis: s.remis,
      moves: s.moves,
    };
  }

  const topCard = (s) => (s.stack.length ? s.stack[s.stack.length - 1] : -1);
  const drawCount = (s) => Math.min(3, Math.max(0, s.stack.length - 1));

  /**
   * Kolejność kart kładzionych na stos (ostatnia ląduje na wierzchu).
   * Rosnąco: 9♥ na spodzie, pik na wierzchu. Przy ruchu kilkoma kartami
   * z spadeTop === false pik idzie pod kartę o kolor niższą, więc nie cofa kolejki.
   */
  function playOrder(move) {
    const cards = move.cards.slice().sort(byNum);
    const n = cards.length;
    if (move.spadeTop === false && n > 1 && suit(cards[n - 1]) === SPADE) {
      const t = cards[n - 1]; cards[n - 1] = cards[n - 2]; cards[n - 2] = t;
    }
    return cards;
  }

  /**
   * Wszystkie dozwolone ruchy gracza p: {t:'play', cards:[...]} albo {t:'draw'}.
   * W wariancie „piki cofane” ruch kilkoma kartami występuje dwa razy:
   * z pikiem na wierzchu (spadeTop: true, cofa kolejkę) i bez (spadeTop: false).
   */
  function legalMoves(s, p) {
    const moves = baseMoves(s, p);
    if (!s.spadesBack) return moves;
    const out = [];
    for (const m of moves) {
      if (m.t === 'play' && m.cards.length > 1) {
        out.push({ t: 'play', cards: m.cards, spadeTop: true });
        out.push({ t: 'play', cards: m.cards.slice(), spadeTop: false });
      } else {
        out.push(m);
      }
    }
    return out;
  }

  function baseMoves(s, p) {
    if (p === undefined) p = s.turn;
    const h = s.hands[p];
    const moves = [];
    if (s.done || s.out[p]) return moves;

    // Otwarcie: tylko 9♥ albo wszystkie cztery dziewiątki.
    if (s.stack.length === 0) {
      if (h.includes(NINE_HEARTS)) {
        moves.push({ t: 'play', cards: [NINE_HEARTS] });
        if (h.includes(1) && h.includes(2) && h.includes(3)) moves.push({ t: 'play', cards: [0, 1, 2, 3] });
      }
      return moves;
    }

    const topR = rank(topCard(s));
    const byRank = [[], [], [], [], [], []];
    for (const c of h) byRank[rank(c)].push(c);

    for (const c of h) if (rank(c) >= topR) moves.push({ t: 'play', cards: [c] });
    for (let r = topR; r < 6; r++) if (byRank[r].length === 4) moves.push({ t: 'play', cards: byRank[r].slice() });
    // Na samą 9♥ można dołożyć trzy pozostałe dziewiątki naraz.
    if (s.stack.length === 1 && byRank[0].length === 3) moves.push({ t: 'play', cards: byRank[0].slice() });
    if (s.stack.length > 1) moves.push({ t: 'draw' });
    return moves;
  }

  function sameMove(a, b) {
    if (a.t !== b.t) return false;
    if (a.t === 'draw') return true;
    if (a.cards.length !== b.cards.length) return false;
    if (a.cards.length > 1 && (a.spadeTop !== false) !== (b.spadeTop !== false)) return false;
    const x = a.cards.slice().sort(byNum), y = b.cards.slice().sort(byNum);
    return x.every((c, i) => c === y[i]);
  }

  function isLegal(s, move) {
    return legalMoves(s).some((m) => sameMove(m, move));
  }

  function nextActive(s, p) {
    for (let i = 1; i <= s.n; i++) {
      const q = (p + i) % s.n;
      if (!s.out[q]) return q;
    }
    return -1;
  }

  function prevActive(s, p) {
    for (let i = 1; i <= s.n; i++) {
      const q = (p - i + s.n * 2) % s.n;
      if (!s.out[q]) return q;
    }
    return -1;
  }

  function removeCards(arr, cards) {
    for (const c of cards) {
      const i = arr.indexOf(c);
      if (i >= 0) arr.splice(i, 1);
    }
  }

  /**
   * Wykonuje ruch gracza, którego jest kolej. Zmienia s w miejscu.
   * Zwraca opis zdarzenia: {p, t, cards, spade, out, back, remis, done, loser}.
   * Nie sprawdza legalności (zrób to wcześniej isLegal), żeby symulacje były szybkie.
   */
  function applyMove(s, move) {
    const p = s.turn;
    const h = s.hands[p];
    const ev = { p, t: move.t, cards: [], spade: false, out: false, back: false, remis: null, done: false, loser: null };

    if (move.t === 'play') {
      const cards = playOrder(move);
      removeCards(h, cards);
      removeCards(s.known[p], cards);
      for (const c of cards) s.stack.push(c);
      ev.cards = cards;
      if (h.length === 0) {
        s.out[p] = true;
        s.order.push(p);
        ev.out = true;
      }
    } else {
      const k = drawCount(s);
      const taken = s.stack.splice(s.stack.length - k, k);
      for (const c of taken) { h.push(c); s.known[p].push(c); }
      h.sort(byNum);
      ev.cards = taken;
    }
    s.moves++;

    // „Piki cofane”: pik na wierzchu (wyłożony albo odkryty po braniu) cofa kolejkę.
    ev.spade = s.stack.length > 0 && suit(topCard(s)) === SPADE;

    // Koniec rozdania, gdy z kartami został jeden gracz.
    let active = 0, last = -1;
    for (let q = 0; q < s.n; q++) if (!s.out[q]) { active++; last = q; }
    if (active <= 1 || s.moves >= MAX_MOVES) {
      finishDeal(s, ev, last);
      return ev;
    }

    if (s.spadesBack && ev.spade) {
      s.turn = prevActive(s, p);
      ev.back = true;
    } else {
      s.turn = nextActive(s, p);
    }
    return ev;
  }

  function finishDeal(s, ev, last) {
    ev.done = true;
    if (last < 0) { s.done = true; return; }
    // Remis: ostatni gracz ma swoją kolej i może wyłożyć całą rękę jednym ruchem.
    const h = s.hands[last];
    const whole = s.moves < MAX_MOVES && legalMoves(s, last).find((m) => m.t === 'play' && m.cards.length === h.length);
    if (whole) {
      const cards = h.slice();
      s.stack.push(...cards);
      s.hands[last] = [];
      s.out[last] = true;
      s.order.push(last);
      s.remis = true;
      s.loser = null;
      ev.remis = { p: last, cards };
      s.done = true;
    } else {
      s.done = true;
      // Bezpiecznik: przy zapętleniu przegrywa ten, kto ma najwięcej kart.
      if (s.moves >= MAX_MOVES) {
        const rest = [];
        for (let q = 0; q < s.n; q++) if (!s.out[q]) rest.push(q);
        rest.sort((a, b) => s.hands[a].length - s.hands[b].length);
        for (const q of rest) { s.out[q] = true; s.order.push(q); }
        last = rest[rest.length - 1];
      } else {
        s.order.push(last);
      }
      s.loser = last;
    }
    ev.loser = s.loser;
  }

  /** Opis ruchu po polsku, np. „kładzie damę ♠”, „bierze 3 karty”. */
  function describe(ev) {
    if (ev.t === 'draw') {
      const k = ev.cards.length;
      return 'bierze ' + k + ' ' + (k === 1 ? 'kartę' : 'karty');
    }
    const c = ev.cards;
    if (c.length === 1) return 'kładzie ' + cardLabel(c[0]);
    if (c.length === 3) return 'kładzie trzy dziewiątki';
    return 'kładzie cztery ' + RANK_NAMES_PL4[rank(c[0])];
  }

  G.PAN = Object.assign(G.PAN || {}, {
    RANKS, RANK_NAMES, SUITS, NINE_HEARTS, SPADE,
    rank, suit, isRed, cardLabel, shuffle,
    deal, clone, playOrder, legalMoves, isLegal, sameMove, applyMove, nextActive, prevActive,
    topCard, drawCount, describe,
  });
})(typeof window !== 'undefined' ? window : globalThis);
