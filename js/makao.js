/*
 * Makao — zasady rozdania i przebieg partii (bez interfejsu).
 *
 * Talia 52 kart: liczba 0..51, wartość = c >> 2 (0=2, 1=3, … 8=10, 9=W, 10=D, 11=K, 12=A),
 * kolor = c & 3 (0=♥, 1=♦, 2=♣, 3=♠).
 *
 * Karty funkcyjne:
 *  - 2 i 3 (waleczne): następny dobiera 2 / 3 karty, chyba że się obroni.
 *  - K♥ i K♠ (waleczne): 5 kart; K♥ dla następnego, K♠ dla poprzedniego gracza.
 *    Obrona: karta waleczna tej samej wartości albo tego samego koloru co karta na stosie.
 *  - 4: następny czeka kolejkę, chyba że położy 4 (wtedy czeka kolejny – o jedną kolejkę dłużej).
 *  - W: żądanie wartości 5–10 (albo bez żądania). Obowiązuje do powrotu kolejki do żądającego.
 *  - A: zmiana koloru. Obowiązuje, aż ktoś położy kartę w żądanym kolorze.
 *  - D: dama na wszystko, wszystko na damę (gdy nie ma ataku, czekania ani żądania).
 * Można położyć kilka kart tej samej wartości naraz: pierwsza musi pasować, ostatnia leży na wierzchu.
 * Kto nie może albo nie chce położyć karty, dobiera jedną i może ją od razu zagrać.
 * Zostając z jedną kartą, trzeba powiedzieć „makao” – inaczej 5 kart karnych.
 * Rozdanie kończy się, gdy ktoś pozbędzie się kart. Pozostali dostają karne punkty za karty na ręce.
 */
(function (G) {
  'use strict';

  const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'W', 'D', 'K', 'A'];
  const SUITS = ['♥', '♦', '♣', '♠'];
  const SUIT_NAMES = ['kier', 'karo', 'trefl', 'pik'];
  const SUIT_GEN = ['kiery', 'kara', 'trefle', 'piki'];
  const TWO = 0, THREE = 1, FOUR = 2, JACK = 9, QUEEN = 10, KING = 11, ACE = 12;
  const DEMANDABLE = [3, 4, 5, 6, 7, 8]; // 5..10
  const PTS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10, 11];
  const SHOW_ORDER = [1, 3, 2, 0];      // ♠ ♥ ♣ ♦
  const HAND = 5, MAKAO_FINE = 5, MAX_MOVES = 2500;

  const rank = (c) => c >> 2;
  const suit = (c) => c & 3;
  const isRed = (c) => (c & 3) < 2;
  const label = (c) => RANKS[c >> 2] + SUITS[c & 3];
  const pts = (c) => PTS[c >> 2];
  const handPts = (h) => h.reduce((a, c) => a + PTS[c >> 2], 0);
  const sortHand = (h) => h.sort((a, b) => SHOW_ORDER[suit(a)] - SHOW_ORDER[suit(b)] || rank(a) - rank(b));
  /** Karta waleczna: 2, 3, K♥, K♠. */
  const isBattle = (c) => { const r = c >> 2; return r === TWO || r === THREE || (r === KING && (suit(c) === 0 || suit(c) === 3)); };
  const battleValue = (c) => { const r = c >> 2; return r === TWO ? 2 : r === THREE ? 3 : isBattle(c) ? 5 : 0; };
  /** Karta zwykła (bez funkcji) – tylko takie mogą zacząć stos. */
  const isPlain = (c) => { const r = c >> 2; return r >= 3 && r <= 8; };

  function shuffle(a, rng) {
    rng = rng || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /** Nowe rozdanie dla k graczy; gracz 0 zaczyna. */
  function deal(k, opts) {
    opts = opts || {};
    const deck = shuffle(Array.from({ length: 52 }, (_, i) => i), opts.rng);
    const hands = [];
    for (let i = 0; i < k; i++) hands.push(sortHand(deck.splice(0, HAND)));
    // Pierwsza karta na stosie musi być zwykła; funkcyjne wracają pod spód talii.
    let guard = 0;
    while (!isPlain(deck[deck.length - 1]) && guard++ < 60) deck.unshift(deck.pop());
    const pile = [deck.pop()];
    return {
      k,
      hands,
      deck,            // dobiera się z końca
      pile,            // wierzch = ostatnia
      turn: 0,
      attack: 0,       // karty do dobrania (atak waleczny)
      stops: 0,        // kolejki czekania do przyjęcia (atak czwórką)
      waits: new Array(k).fill(0),
      jreq: -1, jby: -1, jleft: 0,  // żądanie waletem
      areq: -1,        // żądanie asem (kolor)
      drawn: -1,       // karta właśnie dobrana (gracz może ją zagrać albo spasować)
      makao: new Array(k).fill(false),
      done: false,
      winner: -1,
      moves: 0,
      reshuffles: 0,
      // Wiedza jawna dla komputera (bez podglądania): czego gracz nie miał przy dobieraniu.
      lack: Array.from({ length: k }, () => null), // { suits: [bool×4], ranks: [bool×13], fresh: n }
      drew: new Array(k).fill(0),
      played: new Array(k).fill(0),
    };
  }

  function clone(s) {
    return {
      k: s.k,
      hands: s.hands.map((h) => h.slice()),
      deck: s.deck.slice(),
      pile: s.pile.slice(),
      turn: s.turn, attack: s.attack, stops: s.stops, waits: s.waits.slice(),
      jreq: s.jreq, jby: s.jby, jleft: s.jleft, areq: s.areq, drawn: s.drawn,
      makao: s.makao.slice(), done: s.done, winner: s.winner, moves: s.moves, reshuffles: s.reshuffles,
      lack: s.lack.map((l) => l && { suits: l.suits.slice(), ranks: l.ranks.slice(), fresh: l.fresh }),
      drew: s.drew.slice(), played: s.played.slice(),
    };
  }

  const top = (s) => s.pile[s.pile.length - 1];
  const next = (s, p) => (p + 1) % s.k;
  const prev = (s, p) => (p + s.k - 1) % s.k;

  /** Czy karta c może być pierwszą kartą ruchu w obecnej sytuacji. */
  function canStart(s, c) {
    const t = top(s), r = rank(c);
    if (s.attack > 0) return isBattle(c) && (r === rank(t) || suit(c) === suit(t));
    if (s.stops > 0) return r === FOUR;
    if (s.jreq >= 0) return r === s.jreq || r === JACK;
    if (s.areq >= 0) return suit(c) === s.areq || r === ACE;
    return suit(c) === suit(t) || r === rank(t) || r === QUEEN || rank(t) === QUEEN;
  }

  /** Karty, którymi gracz może zacząć ruch. */
  function startable(s, p) {
    if (s.drawn >= 0) return canStart(s, s.drawn) ? [s.drawn] : [];
    return s.hands[p].filter((c) => canStart(s, c));
  }

  /**
   * Wszystkie dozwolone ruchy gracza na ruchu:
   *  { t:'play', cards:[…], req } – req: przy waleciu wartość 5–10 albo -1, przy asie kolor;
   *  { t:'draw' } – dobranie (1 karty, albo kart karnych przy ataku);
   *  { t:'wait' } – przyjęcie czekania przy ataku czwórką;
   *  { t:'pass' } – po dobraniu karty, gdy gracz jej nie zagrywa.
   * opts.reqs: ograniczenie wariantów żądań (dla komputera): 'own' = tylko wartości z ręki.
   */
  function legalMoves(s, p, opts) {
    const moves = [];
    if (s.done || p !== s.turn) return moves;
    const h = s.hands[p];
    const firsts = startable(s, p);
    for (const f of firsts) {
      const same = s.drawn >= 0 ? [] : h.filter((c) => c !== f && rank(c) === rank(f));
      // podzbiory pozostałych kart tej samej wartości; liczy się tylko, która leży na wierzchu
      const n = same.length;
      for (let mask = 0; mask < 1 << n; mask++) {
        const sub = same.filter((_, i) => mask & (1 << i));
        const lasts = sub.length ? sub : [f];
        for (const last of lasts) {
          const cards = [f].concat(sub.filter((c) => c !== last));
          if (sub.length) cards.push(last);
          pushWithReq(s, p, moves, cards, opts);
        }
      }
    }
    if (s.drawn >= 0) moves.push({ t: 'pass' });
    else if (s.stops > 0) moves.push({ t: 'wait' });
    else moves.push({ t: 'draw' });
    return moves;
  }

  function pushWithReq(s, p, moves, cards, opts) {
    const last = cards[cards.length - 1], r = rank(last);
    if (r === JACK) {
      let reqs = [-1].concat(DEMANDABLE);
      if (opts && opts.reqs === 'own') {
        const left = s.hands[p].filter((c) => !cards.includes(c));
        reqs = [-1].concat(DEMANDABLE.filter((x) => left.some((c) => rank(c) === x)));
      }
      for (const q of reqs) moves.push({ t: 'play', cards, req: q });
    } else if (r === ACE) {
      for (let q = 0; q < 4; q++) moves.push({ t: 'play', cards, req: q });
    } else moves.push({ t: 'play', cards, req: -1 });
  }

  /** Czy ruch jest dozwolony (porównanie z listą legalMoves). */
  function isLegal(s, p, a) {
    if (!a) return false;
    return legalMoves(s, p).some((m) => sameMove(m, a));
  }
  function sameMove(a, b) {
    if (a.t !== b.t) return false;
    if (a.t !== 'play') return true;
    const n = a.cards.length;
    if (n !== b.cards.length || a.cards[0] !== b.cards[0] || a.cards[n - 1] !== b.cards[n - 1]) return false;
    // kolejność kart pośrodku nie ma znaczenia
    const x = a.cards.slice().sort((p, q) => p - q), y = b.cards.slice().sort((p, q) => p - q);
    for (let i = 0; i < n; i++) if (x[i] !== y[i]) return false;
    const r = rank(a.cards[a.cards.length - 1]);
    return (r !== JACK && r !== ACE) || (a.req === undefined ? -1 : a.req) === (b.req === undefined ? -1 : b.req);
  }

  /** Dobiera n kart dla gracza p (z przetasowaniem stosu, gdy talia się skończy). */
  function drawCards(s, p, n, rng) {
    const got = [];
    for (let i = 0; i < n; i++) {
      if (!s.deck.length) {
        if (s.pile.length <= 1) break;
        const t = s.pile.pop();
        s.deck = shuffle(s.pile, rng);
        s.pile = [t];
        s.reshuffles++;
      }
      const c = s.deck.pop();
      s.hands[p].push(c);
      got.push(c);
    }
    s.drew[p] += got.length;
    if (s.lack[p]) s.lack[p].fresh += got.length;
    s.makao[p] = false;
    return got;
  }

  /** Zapamiętuje jawną informację: gracz dobrał, bo (najpewniej) nie miał czym zagrać. */
  function noteLack(s, p) {
    const t = top(s);
    const suits = [false, false, false, false], ranks = new Array(13).fill(false);
    if (s.jreq >= 0) { ranks[s.jreq] = true; ranks[JACK] = true; }
    else if (s.areq >= 0) { suits[s.areq] = true; ranks[ACE] = true; }
    else { suits[suit(t)] = true; ranks[rank(t)] = true; ranks[QUEEN] = true; }
    s.lack[p] = { suits, ranks, fresh: 0 };
  }

  /** Przejście kolejki do gracza q; czekający są pomijani. Zwraca listę pominiętych. */
  function passTurn(s, q, skipped) {
    let guard = 0;
    while (s.waits[q] > 0 && guard++ < 20) {
      s.waits[q]--;
      skipped.push(q);
      tickDemand(s, q);
      q = next(s, q);
    }
    s.turn = q;
  }

  /** Żądanie waleta trwa, aż każdy (z żądającym na końcu) odbędzie jedną kolejkę. */
  function tickDemand(s, p) {
    if (s.jreq < 0) return;
    s.jleft--;
    if (s.jleft <= 0) { s.jreq = -1; s.jby = -1; s.jleft = 0; }
  }

  /**
   * Wykonuje ruch gracza na ruchu. a.makao – czy gracz powiedział „makao”.
   * Zwraca zdarzenie: { t, p, cards?, req?, drawn?, fine?, skipped[], target?, finished? }.
   */
  function apply(s, a, rng) {
    const p = s.turn;
    const ev = { t: a.t, p, skipped: [] };
    s.moves++;
    if (a.t === 'draw') {
      if (s.attack > 0) {
        ev.n = s.attack;
        ev.drawn = drawCards(s, p, s.attack, rng);
        ev.penalty = true;
        s.attack = 0;
        tickDemand(s, p);
        passTurn(s, next(s, p), ev.skipped);
      } else {
        noteLack(s, p);
        const got = drawCards(s, p, 1, rng);
        ev.drawn = got;
        ev.n = got.length;
        if (got.length && canStart(s, got[0])) s.drawn = got[0];
        else { tickDemand(s, p); passTurn(s, next(s, p), ev.skipped); }
      }
      sortHand(s.hands[p]);
    } else if (a.t === 'pass') {
      s.drawn = -1;
      tickDemand(s, p);
      passTurn(s, next(s, p), ev.skipped);
    } else if (a.t === 'wait') {
      ev.n = s.stops;
      s.waits[p] += s.stops - 1;
      s.stops = 0;
      tickDemand(s, p);
      passTurn(s, next(s, p), ev.skipped);
    } else if (a.t === 'play') {
      const cards = a.cards;
      const h = s.hands[p];
      for (const c of cards) h.splice(h.indexOf(c), 1);
      s.pile.push(...cards);
      s.drawn = -1;
      s.played[p] += cards.length;
      if (s.lack[p]) s.lack[p].fresh = Math.min(s.lack[p].fresh, h.length);
      ev.cards = cards.slice();
      const last = cards[cards.length - 1], r = rank(last);
      let target = next(s, p);
      // żądanie asa spełnione kartą w kolorze
      if (s.areq >= 0 && suit(cards[0]) === s.areq && r !== ACE) s.areq = -1;
      tickDemand(s, p);
      if (r === TWO || r === THREE || r === KING) {
        let add = 0, lastBattle = -1;
        for (const c of cards) if (isBattle(c)) { add += battleValue(c); lastBattle = c; }
        if (add) {
          s.attack += add;
          if (suit(lastBattle) === 3 && rank(lastBattle) === KING) target = prev(s, p);
          ev.attack = s.attack;
        }
      } else if (r === FOUR) {
        s.stops += cards.length;
        ev.stops = s.stops;
      } else if (r === JACK) {
        s.areq = -1;
        if (a.req >= 0) { s.jreq = a.req; s.jby = p; s.jleft = s.k; } else { s.jreq = -1; s.jby = -1; s.jleft = 0; }
        ev.req = a.req;
      } else if (r === ACE) {
        s.jreq = -1; s.jby = -1; s.jleft = 0;
        s.areq = a.req;
        ev.req = a.req;
      }
      // makao
      if (h.length === 0) {
        s.done = true;
        s.winner = p;
        ev.finished = true;
        return ev;
      }
      if (h.length === 1) {
        if (a.makao) { s.makao[p] = true; ev.makao = true; }
        else {
          ev.fine = drawCards(s, p, MAKAO_FINE, rng);
          sortHand(h);
        }
      }
      ev.target = target;
      passTurn(s, target, ev.skipped);
      // atak skierowany na pominiętego (czekającego) przechodzi dalej – passTurn już to robi
    }
    if (s.moves > MAX_MOVES && !s.done) {
      // bezpiecznik: kończy rozdanie gracz z najmniejszą liczbą punktów na ręce
      s.done = true;
      let best = 0;
      for (let q = 1; q < s.k; q++) if (handPts(s.hands[q]) < handPts(s.hands[best])) best = q;
      s.winner = best;
      ev.timeout = true;
    }
    return ev;
  }

  /** Czy ruch zostawi graczowi dokładnie jedną kartę (trzeba powiedzieć „makao”). */
  function needsMakao(s, p, a) {
    return a.t === 'play' && s.hands[p].length - a.cards.length === 1;
  }

  /* ---------------- partia ---------------- */

  const LEVEL_NAMES = { easy: 'łatwy', medium: 'średni', hard: 'trudny' };
  const BOTS = [
    { name: 'Halina', avatar: '🦊' },
    { name: 'Zbyszek', avatar: '🐻' },
    { name: 'Krysia', avatar: '🦉' },
    { name: 'Marian', avatar: '🐺' },
    { name: 'Bożenka', avatar: '🐱' },
    { name: 'Czesiek', avatar: '🦔' },
  ];
  const LIMITS = [50, 100, 200];

  function createMatch(cfg) {
    const n = cfg.players;
    const bots = shuffle(BOTS.slice(), cfg.rng).slice(0, n - 1);
    const players = [{ name: cfg.name || 'Ty', avatar: cfg.avatar || '🙂', type: 'human', level: null, score: 0, wins: 0 }];
    for (let i = 0; i < n - 1; i++) players.push({ name: bots[i].name, avatar: bots[i].avatar, type: 'ai', level: cfg.level, score: 0, wins: 0 });
    return {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      game: 'makao',
      startedAt: Date.now(),
      level: cfg.level,
      limit: cfg.limit || 100,
      players,
      dealer: Math.floor((cfg.rng || Math.random)() * n),
      dealNo: 0,
      rows: [],
      seats: [],
      state: null,
      over: false,
      result: null,
    };
  }

  /** Miejsca w rozdaniu: od gracza po lewej rozdającego (on zaczyna). */
  function startDeal(m, rng) {
    const n = m.players.length;
    m.dealNo++;
    m.seats = [];
    for (let i = 1; i <= n; i++) m.seats.push((m.dealer + i) % n);
    m.state = deal(n, { rng });
    return m.state;
  }

  /** Zapisuje wynik rozdania: karne punkty za karty na ręce. Zwraca wiersz tabeli. */
  function closeDeal(m) {
    const s = m.state, n = m.players.length;
    const delta = new Array(n).fill(0), left = new Array(n).fill(0);
    const winner = m.seats[s.winner];
    m.seats.forEach((q, i) => {
      left[q] = s.hands[i].length;
      delta[q] = q === winner ? 0 : handPts(s.hands[i]);
    });
    m.players.forEach((pl, q) => { pl.score += delta[q]; });
    m.players[winner].wins++;
    const row = { no: m.dealNo, dealer: m.dealer, winner, delta, left, scores: m.players.map((pl) => pl.score) };
    m.rows.push(row);
    m.dealer = (m.dealer + 1) % n;
    if (m.players.some((pl) => pl.score >= m.limit)) finishMatch(m);
    return row;
  }

  function ranking(m) {
    return m.players.map((pl, i) => i).sort((a, b) =>
      m.players[a].score - m.players[b].score || m.players[b].wins - m.players[a].wins || a - b);
  }

  function finishMatch(m, surrendered) {
    m.over = true;
    const rk = ranking(m);
    if (surrendered) { rk.splice(rk.indexOf(0), 1); rk.push(0); }
    const humanRank = rk.indexOf(0);
    m.result = {
      ranking: rk,
      humanRank,
      winner: rk[0],
      outcome: humanRank === 0 ? 'win' : humanRank === rk.length - 1 ? 'loss' : 'middle',
      score: m.players[0].score,
      dealWins: m.players[0].wins,
      deals: m.rows.length,
      endedAt: Date.now(),
      surrendered: !!surrendered,
    };
  }

  const surrender = (m) => finishMatch(m, true);

  G.PAN = G.PAN || {};
  G.PAN.MK = {
    RANKS, SUITS, SUIT_NAMES, SUIT_GEN, PTS, TWO, THREE, FOUR, JACK, QUEEN, KING, ACE, DEMANDABLE, HAND, MAKAO_FINE, LEVEL_NAMES, LIMITS,
    rank, suit, isRed, label, pts, handPts, sortHand, isBattle, battleValue, isPlain, shuffle,
    deal, clone, top, next, prev, canStart, startable, legalMoves, isLegal, sameMove, drawCards, apply, needsMakao,
    createMatch, startDeal, closeDeal, ranking, surrender,
  };
})(typeof window !== 'undefined' ? window : globalThis);
