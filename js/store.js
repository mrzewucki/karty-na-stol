/*
 * Karty na stół — zapis w pamięci telefonu (localStorage): gracze, statystyki,
 * historia partii, lista najlepszych wyników, ustawienia i przerwana partia.
 */
(function (G) {
  'use strict';
  const KEY = 'pan.v1';
  const AVATARS = ['🙂', '😎', '🤠', '🧔', '👩', '👨', '👵', '👴', '🧒', '🐸', '🦁', '🐼'];
  const TOP_SIZE = 20;
  const HISTORY_SIZE = 100;

  function defaults() {
    return {
      version: 1,
      profile: 'Gracz',
      profiles: { Gracz: newProfile('Gracz', '🙂') },
      settings: { players: 3, level: 'medium', spadesBack: false, speed: 'normal', hints: true, theme: 'green' },
      history: [],
      top: [],
      saved: null,
      tysiac: tysiacDefaults(),
      makao: makaoDefaults(),
      pasjans: pasjansDefaults(),
    };
  }

  /* ---- tysiąc: osobne statystyki, historia, wyniki i przerwana partia ---- */
  function tysiacDefaults() {
    return { stats: {}, history: [], top: [], saved: null, settings: { players: 3, level: 'medium', meldFirst: false } };
  }
  function newTStats() {
    return {
      matches: 0, wins: 0, losses: 0, deals: 0, played: 0, made: 0, bombs: 0,
      bestScore: null, highestMade: 0, points: 0, streak: 0, bestStreak: 0,
      byLevel: { easy: { m: 0, w: 0 }, medium: { m: 0, w: 0 }, hard: { m: 0, w: 0 } },
    };
  }
  const tStats = (data, name) => data.tysiac.stats[name] || (data.tysiac.stats[name] = newTStats());

  function makaoDefaults() {
    return { stats: {}, history: [], top: [], saved: null, settings: { players: 3, level: 'medium', limit: 100 } };
  }
  function newMStats() {
    return {
      matches: 0, wins: 0, losses: 0, deals: 0, dealWins: 0, makao: 0, forgot: 0, drawn: 0,
      bestScore: null, points: 0, streak: 0, bestStreak: 0,
      byLevel: { easy: { m: 0, w: 0 }, medium: { m: 0, w: 0 }, hard: { m: 0, w: 0 } },
    };
  }
  const mStats = (data, name) => data.makao.stats[name] || (data.makao.stats[name] = newMStats());

  function pasjansDefaults() {
    return { stats: {}, history: [], top: { easy: [], medium: [], hard: [] }, saved: null, settings: { level: 'easy' } };
  }
  function newPStats() {
    const lv = () => ({ m: 0, w: 0, best: null, bestMoves: null });
    return { games: 0, wins: 0, streak: 0, bestStreak: 0, time: 0, moves: 0, byLevel: { easy: lv(), medium: lv(), hard: lv() } };
  }
  const pStats = (data, name) => data.pasjans.stats[name] || (data.pasjans.stats[name] = newPStats());

  /** Zapisuje rozegrany pasjans: { level, won, time (ms), moves, seed }. Zwraca nowe rekordy. */
  function recordPasjans(data, g) {
    const p = profile(data);
    const st = pStats(data, p.name);
    const b = st.byLevel[g.level];
    const news = [];
    st.games++; b.m++;
    st.time += g.time; st.moves += g.moves;
    if (g.won) {
      st.wins++; b.w++; st.streak++;
      if (st.streak > st.bestStreak) { st.bestStreak = st.streak; if (st.streak >= 2) news.push('Najdłuższa seria wygranych: ' + st.streak); }
      if (b.best === null || g.time < b.best) { if (b.best !== null) news.push('Twój najlepszy czas na tym poziomie'); b.best = g.time; }
      if (b.bestMoves === null || g.moves < b.bestMoves) { if (b.bestMoves !== null) news.push('Najmniej ruchów na tym poziomie: ' + g.moves); b.bestMoves = g.moves; }
    } else st.streak = 0;
    const entry = { name: p.name, avatar: p.avatar, level: g.level, won: !!g.won, time: g.time, moves: g.moves, date: Date.now() };
    const t = data.pasjans;
    t.history.unshift(entry);
    if (t.history.length > HISTORY_SIZE) t.history.length = HISTORY_SIZE;
    let topRank = -1;
    if (g.won) {
      const top = t.top[g.level];
      top.push(entry);
      top.sort((a, c) => a.time - c.time || a.moves - c.moves || a.date - c.date);
      if (top.length > TOP_SIZE) top.length = TOP_SIZE;
      topRank = top.indexOf(entry);
      if (topRank === 0 && top.length > 1) news.unshift('Nowy rekord wszech czasów!');
      else if (topRank >= 0 && topRank < 10) news.push('Miejsce ' + (topRank + 1) + ' na liście najszybszych');
    }
    t.saved = null;
    save(data);
    return { news, topRank };
  }

  /** Zapisuje zakończoną partię makao. Lista najlepszych: wygrane, najmniej punktów karnych. */
  function recordMakao(data, m) {
    const p = profile(data);
    const st = mStats(data, p.name);
    const r = m.result;
    const news = [];
    st.matches++;
    st.byLevel[m.level].m++;
    if (r.outcome === 'win') {
      st.wins++; st.byLevel[m.level].w++; st.streak++;
      if (st.streak > st.bestStreak) { st.bestStreak = st.streak; if (st.streak >= 2) news.push('Najdłuższa seria wygranych: ' + st.streak); }
      if (!r.surrendered && (st.bestScore === null || r.score < st.bestScore)) {
        if (st.bestScore !== null) news.push('Twoja najlepsza wygrana: ' + r.score + ' pkt karnych');
        st.bestScore = r.score;
      }
    } else {
      st.streak = 0;
      if (r.outcome === 'loss') st.losses++;
    }
    st.deals += m.rows.length;
    st.dealWins += m.rows.filter((row) => row.winner === 0).length;
    const ms = m.stats || {};
    st.makao += ms.makao || 0;
    st.forgot += ms.forgot || 0;
    st.drawn += ms.drawn || 0;
    st.points += r.score;
    const entry = {
      id: m.id, name: p.name, avatar: p.avatar, score: r.score, outcome: r.outcome, place: r.humanRank + 1,
      players: m.players.length, level: m.level, limit: m.limit, deals: r.deals, dealWins: r.dealWins, date: r.endedAt, surrendered: !!r.surrendered,
    };
    const t = data.makao;
    t.history.unshift(entry);
    if (t.history.length > HISTORY_SIZE) t.history.length = HISTORY_SIZE;
    let topRank = -1;
    if (!r.surrendered && r.outcome === 'win') {
      t.top.push(entry);
      t.top.sort((a, b) => a.score - b.score || b.players - a.players || a.date - b.date);
      if (t.top.length > TOP_SIZE) t.top.length = TOP_SIZE;
      topRank = t.top.indexOf(entry);
      if (topRank === 0 && t.top.length > 1) news.unshift('Nowy rekord wszech czasów!');
      else if (topRank >= 0 && topRank < 10) news.push('Miejsce ' + (topRank + 1) + ' na liście najlepszych');
    }
    t.saved = null;
    save(data);
    return { news, topRank };
  }

  /** Zapisuje zakończoną partię tysiąca. Zwraca nowe rekordy. */
  function recordTysiac(data, m) {
    const p = profile(data);
    const st = tStats(data, p.name);
    const r = m.result;
    const news = [];
    st.matches++;
    st.byLevel[m.level].m++;
    if (r.outcome === 'win') {
      st.wins++; st.byLevel[m.level].w++; st.streak++;
      if (st.streak > st.bestStreak) { st.bestStreak = st.streak; if (st.streak >= 2) news.push('Najdłuższa seria wygranych: ' + st.streak); }
    } else {
      st.streak = 0;
      if (r.outcome === 'loss') st.losses++;
    }
    for (const row of m.rows) {
      if (row.sitOut === 0) continue;
      st.deals++;
      if (row.declarer === 0) {
        if (row.bomb) st.bombs++;
        else { st.played++; if (row.made) { st.made++; if (row.contract > st.highestMade) { if (st.highestMade) news.push('Najwyższy ugrany kontrakt: ' + row.contract); st.highestMade = row.contract; } } }
      }
    }
    st.points += r.score;
    if (st.bestScore === null || r.score > st.bestScore) {
      if (st.bestScore !== null) news.push('Twój najlepszy wynik: ' + r.score + ' pkt');
      st.bestScore = r.score;
    }
    const entry = {
      id: m.id, name: p.name, avatar: p.avatar, score: r.score, outcome: r.outcome, place: r.humanRank + 1,
      players: m.players.length, level: m.level, deals: r.deals, date: r.endedAt, surrendered: !!r.surrendered,
    };
    const t = data.tysiac;
    t.history.unshift(entry);
    if (t.history.length > HISTORY_SIZE) t.history.length = HISTORY_SIZE;
    let topRank = -1;
    if (!r.surrendered && r.score > 0) {
      t.top.push(entry);
      t.top.sort((a, b) => b.score - a.score || a.date - b.date);
      if (t.top.length > TOP_SIZE) t.top.length = TOP_SIZE;
      topRank = t.top.indexOf(entry);
      if (topRank === 0 && t.top.length > 1) news.unshift('Nowy rekord wszech czasów!');
      else if (topRank >= 0 && topRank < 10) news.push('Miejsce ' + (topRank + 1) + ' na liście najlepszych');
    }
    t.saved = null;
    save(data);
    return { news, topRank };
  }

  function newProfile(name, avatar) {
    return {
      name, avatar, created: Date.now(),
      matches: 0, wins: 0, survived: 0, losses: 0,
      deals: 0, dealWins: 0, letters: 0, remisy: 0,
      points: 0, bestScore: 0, streak: 0, bestStreak: 0, fastestWin: null,
      byLevel: { easy: { m: 0, w: 0, l: 0 }, medium: { m: 0, w: 0, l: 0 }, hard: { m: 0, w: 0, l: 0 } },
    };
  }

  function load() {
    const d = defaults();
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return d;
      const x = JSON.parse(raw);
      x.settings = Object.assign(d.settings, x.settings || {});
      x.profiles = x.profiles && Object.keys(x.profiles).length ? x.profiles : d.profiles;
      for (const k in x.profiles) x.profiles[k] = Object.assign(newProfile(k, '🙂'), x.profiles[k]);
      if (!x.profiles[x.profile]) x.profile = Object.keys(x.profiles)[0];
      x.history = x.history || [];
      x.top = x.top || [];
      x.tysiac = Object.assign(tysiacDefaults(), x.tysiac || {});
      x.makao = Object.assign(makaoDefaults(), x.makao || {});
      x.makao.settings = Object.assign(makaoDefaults().settings, x.makao.settings);
      x.pasjans = Object.assign(pasjansDefaults(), x.pasjans || {});
      x.pasjans.top = Object.assign(pasjansDefaults().top, x.pasjans.top);
      return Object.assign(d, x);
    } catch (e) {
      return d;
    }
  }

  function save(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* brak miejsca / tryb prywatny */ }
  }

  const profile = (data) => data.profiles[data.profile];

  function addProfile(data, name, avatar) {
    name = String(name || '').trim().slice(0, 16);
    if (!name) return 'Podaj imię.';
    if (data.profiles[name]) return 'Taki gracz już jest.';
    data.profiles[name] = newProfile(name, avatar || AVATARS[0]);
    data.profile = name;
    save(data);
    return null;
  }

  /** Zmienia imię gracza; statystyki, historia, rekordy i przerwana partia idą za nim. */
  function renameProfile(data, oldName, newName) {
    newName = String(newName || '').trim().slice(0, 16);
    if (!newName) return 'Podaj imię.';
    if (!data.profiles[oldName]) return 'Nie ma takiego gracza.';
    if (newName === oldName) return null;
    if (data.profiles[newName]) return 'Taki gracz już jest.';
    const profiles = {};
    for (const k of Object.keys(data.profiles)) {
      if (k === oldName) {
        profiles[newName] = data.profiles[k];
        profiles[newName].name = newName;
      } else {
        profiles[k] = data.profiles[k];
      }
    }
    data.profiles = profiles;
    for (const e of data.history) if (e.name === oldName) e.name = newName;
    for (const e of data.top) if (e.name === oldName) e.name = newName;
    if (data.saved && data.saved.players[0].name === oldName) data.saved.players[0].name = newName;
    const t = data.tysiac;
    if (t.stats[oldName]) { t.stats[newName] = t.stats[oldName]; delete t.stats[oldName]; }
    for (const e of t.history) if (e.name === oldName) e.name = newName;
    for (const e of t.top) if (e.name === oldName) e.name = newName;
    if (t.saved && t.saved.players[0].name === oldName) t.saved.players[0].name = newName;
    const mk = data.makao;
    if (mk.stats[oldName]) { mk.stats[newName] = mk.stats[oldName]; delete mk.stats[oldName]; }
    for (const e of mk.history) if (e.name === oldName) e.name = newName;
    for (const e of mk.top) if (e.name === oldName) e.name = newName;
    if (mk.saved && mk.saved.players[0].name === oldName) mk.saved.players[0].name = newName;
    const ps = data.pasjans;
    if (ps.stats[oldName]) { ps.stats[newName] = ps.stats[oldName]; delete ps.stats[oldName]; }
    for (const e of ps.history) if (e.name === oldName) e.name = newName;
    for (const l of Object.keys(ps.top)) for (const e of ps.top[l]) if (e.name === oldName) e.name = newName;
    if (ps.saved && ps.saved.name === oldName) ps.saved.name = newName;
    if (data.profile === oldName) data.profile = newName;
    save(data);
    return null;
  }

  function removeProfile(data, name) {
    if (Object.keys(data.profiles).length <= 1) return;
    delete data.profiles[name];
    data.top = data.top.filter((t) => t.name !== name);
    data.history = data.history.filter((h) => h.name !== name);
    if (data.saved && data.saved.players[0].name === name) data.saved = null;
    const t = data.tysiac;
    delete t.stats[name];
    t.top = t.top.filter((e) => e.name !== name);
    t.history = t.history.filter((e) => e.name !== name);
    if (t.saved && t.saved.players[0].name === name) t.saved = null;
    const mk = data.makao;
    delete mk.stats[name];
    mk.top = mk.top.filter((e) => e.name !== name);
    mk.history = mk.history.filter((e) => e.name !== name);
    if (mk.saved && mk.saved.players[0].name === name) mk.saved = null;
    const ps = data.pasjans;
    delete ps.stats[name];
    for (const l of Object.keys(ps.top)) ps.top[l] = ps.top[l].filter((e) => e.name !== name);
    ps.history = ps.history.filter((e) => e.name !== name);
    if (ps.saved && ps.saved.name === name) ps.saved = null;
    if (data.profile === name) data.profile = Object.keys(data.profiles)[0];
    save(data);
  }

  /** Zapisuje zakończoną partię. Zwraca listę pobitych rekordów. */
  function recordMatch(data, m) {
    const p = profile(data);
    const r = m.result;
    const me = m.players[0];
    const news = [];

    p.matches++;
    p.byLevel[m.level].m++;
    if (r.outcome === 'win') { p.wins++; p.byLevel[m.level].w++; }
    else if (r.outcome === 'survived') p.survived++;
    else { p.losses++; p.byLevel[m.level].l++; }
    for (const d of m.deals) {
      p.deals++;
      if (d.order[0] === 0) p.dealWins++;
      if (d.loser === 0) p.letters++;
      if (d.remis) p.remisy++;
    }
    p.points += r.score;

    if (r.outcome === 'win') {
      p.streak++;
      if (p.streak > p.bestStreak) {
        p.bestStreak = p.streak;
        if (p.streak >= 2) news.push('Najdłuższa seria wygranych: ' + p.streak);
      }
      if (p.fastestWin === null || r.deals < p.fastestWin) {
        if (p.fastestWin !== null) news.push('Najszybsza wygrana: ' + r.deals + ' rozdań');
        p.fastestWin = r.deals;
      }
    } else if (r.outcome === 'loss') {
      p.streak = 0;
    }
    if (r.score > p.bestScore) {
      if (p.bestScore > 0) news.push('Twój najlepszy wynik: ' + r.score + ' pkt');
      p.bestScore = r.score;
    }

    const entry = {
      id: m.id, name: p.name, avatar: p.avatar, score: r.score, outcome: r.outcome,
      players: m.players.length, level: m.level, deals: r.deals, letters: me.letters,
      spadesBack: m.spadesBack, date: r.endedAt, surrendered: !!r.surrendered,
    };
    data.history.unshift(entry);
    if (data.history.length > HISTORY_SIZE) data.history.length = HISTORY_SIZE;

    let topRank = -1;
    if (r.score > 0) {
      data.top.push(entry);
      data.top.sort((a, b) => b.score - a.score || a.date - b.date);
      if (data.top.length > TOP_SIZE) data.top.length = TOP_SIZE;
      topRank = data.top.indexOf(entry);
      if (topRank === 0 && data.top.length > 1) news.unshift('Nowy rekord wszech czasów!');
      else if (topRank >= 0 && topRank < 10) news.push('Miejsce ' + (topRank + 1) + ' na liście najlepszych');
    }
    data.saved = null;
    save(data);
    return { news, topRank };
  }

  function resetAll() {
    try { localStorage.removeItem(KEY); } catch (e) { /* nic */ }
    return defaults();
  }

  G.PAN.Store = { load, save, profile, addProfile, renameProfile, removeProfile, recordMatch, resetAll, AVATARS, tStats, recordTysiac, mStats, recordMakao, pStats, recordPasjans };
})(typeof window !== 'undefined' ? window : globalThis);
