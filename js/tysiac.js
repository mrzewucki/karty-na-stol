/*
 * Tysiąc — zasady rozdania i przebieg partii (bez interfejsu).
 *
 * Karty jak w PANie: liczba 0..23, wartość = c >> 2 (0=9, 1=10, 2=W, 3=D, 4=K, 5=A),
 * kolor = c & 3 (0=♥, 1=♦, 2=♣, 3=♠).
 * W lewie starszeństwo: 9 < W < D < K < 10 < A. Punkty: A 11, 10 10, K 4, D 3, W 2, 9 0.
 * Meldunki (król + dama w kolorze): ♥ 100, ♦ 80, ♣ 60, ♠ 40.
 *
 * Rozdanie gra 2 albo 3 graczy (przy 4 rozdający pauzuje). Indeksy w rozdaniu
 * liczone są od gracza po lewej rozdającego: 0 zawsze licytuje „z musiku” od 100.
 *
 * Fazy: bid (licytacja) → musik (tylko 2 graczy: wybór musiku) → give (3: grający
 * daje po karcie) / discard (2: grający odkłada 2 karty) → declare (ostateczny
 * kontrakt albo bomba) → play (lewy) → done.
 */
(function (G) {
  'use strict';

  const STR = [0, 4, 1, 2, 3, 5];      // siła w lewie według wartości
  const PTS = [0, 10, 2, 3, 4, 11];     // punkty według wartości
  const MELD = [100, 80, 60, 40];       // meldunek według koloru
  const KING = 4, QUEEN = 3;
  const SUIT_NAMES = ['kier', 'karo', 'trefl', 'pik'];
  const SUITS = ['♥', '♦', '♣', '♠'];
  const SHOW_ORDER = [1, 3, 2, 0];      // kolejność kolorów w ręce: ♠ ♥ ♣ ♦ (na przemian)

  const rank = (c) => c >> 2;
  const suit = (c) => c & 3;
  const str = (c) => STR[c >> 2];
  const pts = (c) => PTS[c >> 2];
  const sortHand = (h) => h.sort((a, b) => SHOW_ORDER[suit(a)] - SHOW_ORDER[suit(b)] || str(b) - str(a));

  function shuffle(a, rng) {
    rng = rng || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  const hasMarriage = (h, s) => h.includes(s + KING * 4) && h.includes(s + QUEEN * 4);
  function marriages(h) {
    let sum = 0;
    for (let s = 0; s < 4; s++) if (hasMarriage(h, s)) sum += MELD[s];
    return sum;
  }
  /** Najwyższa możliwa licytacja: ponad 120 tylko z meldunkiem na ręce. */
  const maxBid = (h) => 120 + marriages(h);
  const round10 = (x) => Math.round(x / 10) * 10;
  const handPts = (cards) => cards.reduce((a, c) => a + pts(c), 0);

  /** Nowe rozdanie dla k = 2 albo 3 graczy. opts: { rng, canBomb: [bool…], meldFirst } */
  function deal(k, opts) {
    opts = opts || {};
    if (k !== 2 && k !== 3) throw new Error('Rozdanie gra 2 albo 3 graczy');
    const deck = shuffle(Array.from({ length: 24 }, (_, i) => i), opts.rng);
    const per = k === 3 ? 7 : 10;
    const hands = [];
    for (let i = 0; i < k; i++) hands.push(sortHand(deck.slice(i * per, (i + 1) * per)));
    const rest = deck.slice(k * per);
    const unknown = () => new Array(24).fill(-1);
    return {
      k,
      hands,
      musik: k === 3 ? rest : [rest.slice(0, 2), rest.slice(2, 4)],
      phase: 'bid',
      turn: 1,
      bid: 100,
      bidder: 0,
      passed: new Array(k).fill(false),
      bids: [100].concat(new Array(k - 1).fill(null)), // ostatnia deklaracja (null = jeszcze nic, 0 = pas)
      declarer: -1,
      contract: 0,
      canBomb: opts.canBomb ? opts.canBomb.slice() : new Array(k).fill(true),
      meldFirst: !!opts.meldFirst, // meldunek dozwolony już w pierwszej lewie
      bomb: false,
      musikIdx: -1,       // 2 graczy: który musik wybrany
      given: [],          // 3 graczy: [karta dla następnego, karta dla kolejnego]
      discard: [],        // 2 graczy: karty odłożone przez grającego
      trump: -1,
      trick: [],          // [{ p, c }]
      lastTrick: null,
      leader: -1,
      trickNo: 0,
      tricks: new Array(k).fill(0),
      cardPts: new Array(k).fill(0),
      meldPts: new Array(k).fill(0),
      melds: [],          // [{ p, s }]
      played: [],
      known: hands.map(() => unknown()), // known[o][c] = u kogo gracz o wie, że jest karta c
      voids: new Array(k).fill(0),       // brak koloru (maska), wiadomy wszystkim
      caps: new Array(k * 4).fill(6),    // gracz nie ma w kolorze kart o sile ≥ caps[p*4+s]
      done: false,
      total: null,
    };
  }

  function clone(s) {
    return {
      k: s.k,
      hands: s.hands.map((h) => h.slice()),
      musik: s.k === 3 ? s.musik.slice() : s.musik.map((m) => m.slice()),
      phase: s.phase, turn: s.turn, bid: s.bid, bidder: s.bidder,
      passed: s.passed.slice(), bids: s.bids.slice(),
      declarer: s.declarer, contract: s.contract, canBomb: s.canBomb.slice(), bomb: s.bomb, meldFirst: s.meldFirst,
      musikIdx: s.musikIdx, given: s.given.slice(), discard: s.discard.slice(),
      trump: s.trump,
      trick: s.trick.map((t) => ({ p: t.p, c: t.c })),
      lastTrick: s.lastTrick,
      leader: s.leader, trickNo: s.trickNo,
      tricks: s.tricks.slice(), cardPts: s.cardPts.slice(), meldPts: s.meldPts.slice(),
      melds: s.melds.slice(), played: s.played.slice(),
      known: s.known.map((k) => k.slice()),
      voids: s.voids.slice(), caps: s.caps.slice(),
      done: s.done, total: s.total ? s.total.slice() : null,
    };
  }

  /** Karta wygrywająca lewę do tej pory (indeks w trick). */
  function winningIndex(trick, trump) {
    let best = 0;
    for (let i = 1; i < trick.length; i++) {
      const x = trick[i].c, b = trick[best].c;
      if (suit(x) === suit(b) ? str(x) > str(b) : suit(x) === trump) best = i;
    }
    return best;
  }

  /** Karty, które gracz p może teraz zagrać (obowiązek koloru i przebijania). */
  function playable(s, p) {
    const h = s.hands[p];
    if (!s.trick.length) return h.slice();
    const lead = suit(s.trick[0].c);
    const w = s.trick[winningIndex(s.trick, s.trump)].c;
    const inLead = h.filter((c) => suit(c) === lead);
    if (inLead.length) {
      if (suit(w) === lead) {
        const hi = inLead.filter((c) => str(c) > str(w));
        return hi.length ? hi : inLead;
      }
      return inLead; // lewa już przebita atutem – wystarczy dołożyć do koloru
    }
    if (s.trump >= 0) {
      const tr = h.filter((c) => suit(c) === s.trump);
      if (tr.length) {
        if (suit(w) === s.trump) {
          const hi = tr.filter((c) => str(c) > str(w));
          return hi.length ? hi : tr;
        }
        return tr;
      }
    }
    return h.slice();
  }

  /** Czy zagranie karty c (na wyjściu) będzie meldunkiem. */
  const isMeld = (s, p, c) => !s.trick.length && (s.trickNo > 0 || s.meldFirst) &&
    (rank(c) === KING || rank(c) === QUEEN) && hasMarriage(s.hands[p], suit(c));

  function choose2(cards) {
    const out = [];
    for (let i = 0; i < cards.length; i++) for (let j = 0; j < cards.length; j++) if (i !== j) out.push([cards[i], cards[j]]);
    return out;
  }

  /** Wszystkie dozwolone akcje gracza s.turn. */
  function legalActions(s) {
    const p = s.turn;
    const h = s.hands[p];
    switch (s.phase) {
      case 'bid': {
        const out = [{ t: 'pass' }];
        const cap = maxBid(h);
        for (let v = s.bid + 10; v <= cap; v += 10) out.push({ t: 'bid', v });
        return out;
      }
      case 'musik': return [{ t: 'musik', i: 0 }, { t: 'musik', i: 1 }];
      case 'give': return choose2(h).map((cards) => ({ t: 'give', cards }));
      case 'discard': {
        const out = [];
        for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) out.push({ t: 'discard', cards: [h[i], h[j]] });
        return out;
      }
      case 'declare': {
        const out = [];
        const cap = Math.max(s.contract, maxBid(h));
        for (let v = s.contract; v <= cap; v += 10) out.push({ t: 'declare', v });
        if (s.canBomb[p]) out.push({ t: 'bomb' });
        return out;
      }
      case 'play': return playable(s, p).map((c) => ({ t: 'play', c }));
      default: return [];
    }
  }

  function removeCard(h, c) {
    const i = h.indexOf(c);
    if (i >= 0) h.splice(i, 1);
  }

  function nextBidder(s, p) {
    for (let i = 1; i <= s.k; i++) {
      const q = (p + i) % s.k;
      if (!s.passed[q]) return q;
    }
    return p;
  }

  /**
   * Wykonuje akcję gracza s.turn (zmienia s w miejscu). Nie sprawdza legalności.
   * Zwraca zdarzenie dla interfejsu.
   */
  function apply(s, a) {
    const p = s.turn;
    const ev = { p, t: a.t };
    switch (a.t) {
      case 'pass':
      case 'bid': {
        if (a.t === 'pass') { s.passed[p] = true; s.bids[p] = 0; }
        else { s.bid = a.v; s.bidder = p; s.bids[p] = a.v; ev.v = a.v; }
        const active = s.passed.filter((x) => !x).length;
        if (active <= 1) {
          s.declarer = s.bidder;
          s.contract = s.bid;
          s.turn = s.declarer;
          ev.won = { p: s.declarer, v: s.contract };
          if (s.k === 3) takeMusik(s, s.musik);
          else s.phase = 'musik';
        } else {
          s.turn = nextBidder(s, p);
        }
        break;
      }
      case 'musik': {
        s.musikIdx = a.i;
        takeMusik(s, s.musik[a.i]);
        s.phase = 'discard';
        ev.i = a.i;
        break;
      }
      case 'give': {
        const d = s.declarer;
        s.given = a.cards.slice();
        a.cards.forEach((c, i) => {
          const q = (d + 1 + i) % 3;
          removeCard(s.hands[d], c);
          s.hands[q].push(c);
          sortHand(s.hands[q]);
          s.known[d][c] = q;
          s.known[q][c] = q;
        });
        s.phase = 'declare';
        break;
      }
      case 'discard': {
        const d = s.declarer;
        s.discard = a.cards.slice();
        for (const c of a.cards) {
          removeCard(s.hands[d], c);
          s.known[d][c] = -2; // odłożona
          s.cardPts[d] += pts(c);
        }
        s.phase = 'declare';
        break;
      }
      case 'declare': {
        s.contract = a.v;
        s.phase = 'play';
        s.leader = s.turn = s.declarer;
        ev.v = a.v;
        break;
      }
      case 'bomb': {
        s.bomb = true;
        s.phase = 'done';
        s.done = true;
        s.total = new Array(s.k).fill(0);
        break;
      }
      case 'play': {
        const c = a.c;
        ev.c = c;
        if (isMeld(s, p, c)) {
          s.meldPts[p] += MELD[suit(c)];
          s.trump = suit(c);
          s.melds.push({ p, s: suit(c) });
          ev.meld = suit(c);
        }
        if (s.trick.length) inferFromPlay(s, p, c);
        removeCard(s.hands[p], c);
        s.trick.push({ p, c });
        s.played.push(c);
        if (s.trick.length < s.k) {
          s.turn = (p + 1) % s.k;
        } else {
          const w = s.trick[winningIndex(s.trick, s.trump)].p;
          const gain = s.trick.reduce((acc, t) => acc + pts(t.c), 0);
          s.tricks[w]++;
          s.cardPts[w] += gain;
          s.lastTrick = { cards: s.trick, winner: w };
          s.trick = [];
          s.trickNo++;
          s.leader = s.turn = w;
          ev.trick = { winner: w, pts: gain };
          if (!s.hands[w].length) {
            s.phase = 'done';
            s.done = true;
            s.total = s.cardPts.map((x, i) => x + s.meldPts[i]);
          }
        }
        break;
      }
    }
    ev.done = s.done;
    return ev;
  }

  function takeMusik(s, cards) {
    const d = s.declarer;
    for (const c of cards) {
      s.hands[d].push(c);
      for (let o = 0; o < s.k; o++) s.known[o][c] = d; // musik jest odkrywany
    }
    sortHand(s.hands[d]);
    s.phase = s.k === 3 ? 'give' : s.phase;
  }

  /** Wnioski z dołożenia karty: brak koloru, brak wyższych kart. */
  function inferFromPlay(s, p, c) {
    const lead = suit(s.trick[0].c);
    const w = s.trick[winningIndex(s.trick, s.trump)].c;
    if (suit(c) !== lead) {
      s.voids[p] |= 1 << lead;
      if (s.trump >= 0 && suit(c) !== s.trump) s.voids[p] |= 1 << s.trump;
      else if (s.trump >= 0 && suit(w) === s.trump && str(c) < str(w)) s.caps[p * 4 + s.trump] = Math.min(s.caps[p * 4 + s.trump], str(w));
    } else if (suit(w) === lead && str(c) < str(w)) {
      s.caps[p * 4 + lead] = Math.min(s.caps[p * 4 + lead], str(w));
    }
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
  const BARREL = 800, GOAL = 1000, BARREL_DEALS = 3, BARREL_FINE = 120, BOMB_PTS = 60;

  function createMatch(cfg) {
    const n = cfg.players;
    const bots = shuffle(BOTS.slice(), cfg.rng).slice(0, n - 1);
    const players = [{ name: cfg.name || 'Ty', avatar: cfg.avatar || '🙂', type: 'human', level: null, score: 0, barrel: 0, bombUsed: false }];
    for (let i = 0; i < n - 1; i++) players.push({ name: bots[i].name, avatar: bots[i].avatar, type: 'ai', level: cfg.level, score: 0, barrel: 0, bombUsed: false });
    return {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      game: 'tysiac',
      startedAt: Date.now(),
      level: cfg.level,
      meldFirst: !!cfg.meldFirst,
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

  /** Miejsca przy stole biorące udział w rozdaniu, od gracza po lewej rozdającego. */
  function activeSeats(m) {
    const n = m.players.length;
    const out = [];
    for (let i = 1; i <= n; i++) {
      const q = (m.dealer + i) % n;
      if (n === 4 && q === m.dealer) continue;
      out.push(q);
    }
    return out;
  }

  function startDeal(m, rng) {
    m.dealNo++;
    m.seats = activeSeats(m);
    m.state = deal(m.seats.length, { rng, canBomb: m.seats.map((q) => !m.players[q].bombUsed), meldFirst: m.meldFirst });
    return m.state;
  }

  const onBarrel = (pl) => pl.score >= BARREL && pl.score < GOAL;

  /** Zapisuje wynik rozdania (z beczką i bombą). Zwraca wiersz tabeli. */
  function closeDeal(m) {
    const s = m.state;
    const n = m.players.length;
    const before = m.players.map((pl) => pl.score);
    const delta = new Array(n).fill(0);
    const decl = m.seats[s.declarer];
    const row = {
      no: m.dealNo, dealer: m.dealer, declarer: decl, contract: s.contract, bomb: s.bomb,
      made: null, raw: new Array(n).fill(null), delta, fell: [], scores: null, sitOut: n === 4 ? m.dealer : -1,
    };
    // Punkty obrońców: na beczce nic, ponad 800 nie wejdą.
    const defend = (q, x) => {
      const pl = m.players[q];
      if (pl.score >= BARREL) return 0;
      return Math.min(pl.score + x, BARREL) - pl.score;
    };
    if (s.bomb) {
      m.players[decl].bombUsed = true;
      m.seats.forEach((q) => { if (q !== decl) delta[q] = defend(q, BOMB_PTS); });
    } else {
      m.seats.forEach((q, i) => {
        row.raw[q] = s.total[i];
        if (q === decl) {
          row.made = s.total[i] >= s.contract;
          delta[q] = row.made ? s.contract : -s.contract;
        } else {
          delta[q] = defend(q, round10(s.total[i]));
        }
      });
    }
    m.players.forEach((pl, q) => { pl.score += delta[q]; });
    // Beczka: 3 rozdania na dojście do 1000, potem kara.
    m.seats.forEach((q) => {
      const pl = m.players[q];
      if (before[q] >= BARREL && before[q] < GOAL && pl.score < GOAL) {
        pl.barrel++;
        if (pl.barrel >= BARREL_DEALS) {
          pl.score -= BARREL_FINE;
          delta[q] -= BARREL_FINE;
          pl.barrel = 0;
          row.fell.push(q);
        }
      }
      if (pl.score < BARREL) pl.barrel = 0;
    });
    row.scores = m.players.map((pl) => pl.score);
    m.rows.push(row);
    m.dealer = (m.dealer + 1) % n;
    if (m.players.some((pl) => pl.score >= GOAL)) finishMatch(m);
    return row;
  }

  function finishMatch(m, surrendered) {
    m.over = true;
    const ranking = m.players.map((pl, i) => i).sort((a, b) => m.players[b].score - m.players[a].score || a - b);
    if (surrendered) { ranking.splice(ranking.indexOf(0), 1); ranking.push(0); }
    const humanRank = ranking.indexOf(0);
    m.result = {
      ranking,
      humanRank,
      winner: ranking[0],
      outcome: humanRank === 0 ? 'win' : humanRank === ranking.length - 1 ? 'loss' : 'middle',
      score: m.players[0].score,
      deals: m.rows.length,
      endedAt: Date.now(),
      surrendered: !!surrendered,
    };
  }

  const surrender = (m) => finishMatch(m, true);

  G.PAN = G.PAN || {};
  G.PAN.T = {
    STR, PTS, MELD, KING, QUEEN, SUITS, SUIT_NAMES, BARREL, GOAL, BARREL_DEALS, BARREL_FINE, BOMB_PTS, LEVEL_NAMES,
    rank, suit, str, pts, sortHand, hasMarriage, marriages, maxBid, round10, handPts, shuffle,
    deal, clone, legalActions, playable, winningIndex, isMeld, apply,
    createMatch, startDeal, closeDeal, surrender, onBarrel, activeSeats,
  };
})(typeof window !== 'undefined' ? window : globalThis);
