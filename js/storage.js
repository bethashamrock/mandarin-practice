// localStorage wrapper. Every access is guarded so the app still runs if storage is blocked.
(function () {
  const PREFIX = 'mp.';
  const memory = {};

  function get(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      if (raw == null) return key in memory ? memory[key] : fallback;
      return JSON.parse(raw);
    } catch (e) {
      return key in memory ? memory[key] : fallback;
    }
  }

  function set(key, value) {
    memory[key] = value;
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.warn('Could not save to localStorage', e);
      return false;
    }
  }

  const Store = {
    getWords: () => get('words', []),
    saveWords: (words) => set('words', words),
    getLists: () => get('lists', []),
    saveLists: (lists) => set('lists', lists),
    getSettings: () => Object.assign({ audio: true, pinyin: true, hanzi: true, apiKey: '', aiModel: 'claude-haiku-5-5' }, get('settings', {})),
    saveSettings: (s) => set('settings', s),
    // Round counters are kept per match type ('english' | 'sound').
    getRounds() {
      const r = get('rounds', null);
      if (r) return r;
      return { english: get('roundNumber', 0), sound: 0 }; // migrate old single counter
    },
    getRound: (type) => Store.getRounds()[type || 'english'] || 0,
    saveRound(type, n) { const r = Store.getRounds(); r[type] = n; set('rounds', r); },
    resetRounds: () => set('rounds', { english: 0, sound: 0 }),

    exportAll() {
      const s = Store.getSettings();
      return {
        app: 'mandarin-practice', version: 1, exportedAt: new Date().toISOString(),
        words: Store.getWords(), lists: Store.getLists(), rounds: Store.getRounds(),
        settings: { audio: s.audio, pinyin: s.pinyin, hanzi: s.hanzi } // never export the API key
      };
    },
    importAll(data) {
      if (!data || data.app !== 'mandarin-practice' || !Array.isArray(data.words)) {
        throw new Error('This file is not a Mandarin Practice backup.');
      }
      Store.saveWords(data.words);
      Store.saveLists(data.lists || []);
      set('rounds', data.rounds || { english: data.roundNumber || 0, sound: 0 });
      if (data.settings) Store.saveSettings(Object.assign(Store.getSettings(), data.settings));
    }
  };

  window.Store = Store;
})();
