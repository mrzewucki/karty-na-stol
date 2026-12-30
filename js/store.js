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
      settings: { players: 3, level: 'medium', spadesBack: false, minutes: 0, speed: 'normal', hints: true, theme: 'green' },
      history: [],
      top: [],
      saved: null,
    };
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
      minutes: m.timeLimit ? m.timeLimit / 60000 : 0, timeUp: !!r.timeUp,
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

  G.PAN.Store = { load, save, profile, addProfile, renameProfile, removeProfile, recordMatch, resetAll, AVATARS };
})(typeof window !== 'undefined' ? window : globalThis);
