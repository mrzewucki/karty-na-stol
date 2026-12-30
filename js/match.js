/*
 * PAN — partia: kolejne rozdania, literki P‑A‑N, punkty, wynik końcowy.
 * Gracz 0 to zawsze człowiek.
 */
(function (G) {
  'use strict';
  const P = G.PAN;

  const LETTERS = ['P', 'A', 'N'];
  const LEVEL_MULT = { easy: 1, medium: 1.5, hard: 2 };
  const LEVEL_NAMES = { easy: 'łatwy', medium: 'średni', hard: 'trudny' };

  const BOTS = [
    { name: 'Halina', avatar: '🦊' },
    { name: 'Zbyszek', avatar: '🐻' },
    { name: 'Krysia', avatar: '🦉' },
    { name: 'Marian', avatar: '🐺' },
    { name: 'Bożenka', avatar: '🐱' },
    { name: 'Czesiek', avatar: '🦔' },
  ];

  function create(cfg) {
    const n = cfg.players;
    const bots = P.shuffle(BOTS.slice()).slice(0, n - 1);
    const players = [{ name: cfg.name || 'Ty', avatar: cfg.avatar || '🙂', type: 'human', level: null, letters: 0, points: 0, placeSum: 0 }];
    for (let i = 0; i < n - 1; i++) {
      players.push({ name: bots[i].name, avatar: bots[i].avatar, type: 'ai', level: cfg.level, letters: 0, points: 0, placeSum: 0 });
    }
    return {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      startedAt: Date.now(),
      level: cfg.level,
      spadesBack: !!cfg.spadesBack,
      // Gra na czas: limit w ms (0 = bez limitu), czas rozdań, czy czas minął.
      timeLimit: (cfg.minutes || 0) * 60000,
      elapsed: 0,
      timeUp: false,
      players,
      dealNo: 0,
      deals: [],
      state: null,
      over: false,
      result: null,
    };
  }

  function startDeal(m, rng) {
    m.dealNo++;
    m.state = P.deal(m.players.length, { spadesBack: m.spadesBack, rng });
    return m.state;
  }

  /** Punkty człowieka za miejsce w rozdaniu (0 = pierwszy). */
  function dealPoints(m, place, gotLetter) {
    if (gotLetter) return 0;
    const n = m.players.length;
    const base = 10 + 20 * (n - 1 - place);
    return Math.round(base * LEVEL_MULT[m.level] * (1 + (n - 2) * 0.25));
  }

  /** Zapisuje wynik zakończonego rozdania. Zwraca jego podsumowanie. */
  function closeDeal(m) {
    const s = m.state;
    const n = m.players.length;
    const summary = { no: m.dealNo, order: s.order.slice(), loser: s.loser, remis: s.remis, points: 0, letter: null };
    s.order.forEach((p, place) => { m.players[p].placeSum += place; });
    if (s.loser !== null) {
      const pl = m.players[s.loser];
      summary.letter = LETTERS[pl.letters];
      pl.letters++;
    }
    const humanPlace = s.order.indexOf(0);
    summary.points = dealPoints(m, humanPlace, s.loser === 0);
    m.players[0].points += summary.points;
    m.deals.push(summary);

    const loser = m.players.findIndex((p) => p.letters >= 3);
    if (loser >= 0) finishMatch(m, loser);
    else if (m.timeUp) finishMatch(m, null);
    return summary;
  }

  /** Pozostały czas gry w ms (Infinity bez limitu). */
  function timeLeft(m) {
    return m.timeLimit ? Math.max(0, m.timeLimit - (m.elapsed || 0)) : Infinity;
  }

  /** Dolicza czas rozdania; zwraca true, gdy właśnie minął limit. */
  function addTime(m, ms) {
    if (!m.timeLimit || m.timeUp || m.over) return false;
    m.elapsed = (m.elapsed || 0) + ms;
    if (m.elapsed >= m.timeLimit) { m.timeUp = true; return true; }
    return false;
  }

  /**
   * Koniec partii. loser = kto ma P‑A‑N; null = minął czas i przegrywa
   * ostatni w rankingu.
   */
  function finishMatch(m, loser) {
    m.over = true;
    // Ranking: mniej literek lepiej, potem lepsze miejsca w rozdaniach.
    const ranking = m.players.map((p, i) => i).sort((a, b) => {
      const A = m.players[a], B = m.players[b];
      return A.letters - B.letters || A.placeSum - B.placeSum || a - b;
    });
    const timeUp = loser === null;
    if (timeUp) loser = ranking[ranking.length - 1];
    const me = m.players[0];
    const humanRank = ranking.indexOf(0);
    let bonus = 0;
    if (loser !== 0) bonus += Math.round(50 * LEVEL_MULT[m.level]);
    if (me.letters === 0) bonus += Math.round(100 * LEVEL_MULT[m.level]);
    me.points += bonus;
    m.result = {
      loser,
      ranking,
      humanRank,
      outcome: loser === 0 ? 'loss' : humanRank === 0 ? 'win' : 'survived',
      bonus,
      score: me.points,
      deals: m.dealNo,
      endedAt: Date.now(),
      timeUp,
    };
  }

  /** Poddanie partii: liczy się jak przegrana, punkty bez premii. */
  function surrender(m) {
    m.over = true;
    const ranking = m.players.map((p, i) => i).filter((i) => i !== 0)
      .sort((a, b) => m.players[a].letters - m.players[b].letters || a - b).concat([0]);
    m.result = {
      loser: 0, ranking, humanRank: ranking.length - 1, outcome: 'loss', bonus: 0,
      score: m.players[0].points, deals: m.deals.length, endedAt: Date.now(), surrendered: true,
    };
  }

  G.PAN.Match = { create, startDeal, closeDeal, surrender, timeLeft, addTime, LETTERS, LEVEL_NAMES, LEVEL_MULT, dealPoints };
})(typeof window !== 'undefined' ? window : globalThis);
