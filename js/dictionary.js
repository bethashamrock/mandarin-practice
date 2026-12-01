// Parses window.CEDICT_DATA (built by tools/build-dict.ps1) into searchable entries.
(function () {
  let entries = null;      // [{h, p, t, e}]  hanzi, numbered pinyin, toneless, english
  let byToneless = null;   // Map toneless -> [entry]
  let byHanzi = null;      // Map hanzi -> [entry]

  function load() {
    if (entries) return true;
    if (typeof window.CEDICT_DATA !== 'string') return false;
    entries = [];
    byToneless = new Map();
    byHanzi = new Map();
    const lines = window.CEDICT_DATA.split('\n');
    for (const line of lines) {
      if (!line) continue;
      const [h, p, e] = line.split('\t');
      if (!h || !p || !e) continue;
      const t = p.replace(/[1-5]/g, '');
      const entry = { h, p, t, e };
      entries.push(entry);
      if (!byToneless.has(t)) byToneless.set(t, []);
      byToneless.get(t).push(entry);
      if (!byHanzi.has(h)) byHanzi.set(h, []);
      byHanzi.get(h).push(entry);
    }
    // Commonness proxy: how many dictionary words each character appears in.
    charCount = new Map();
    for (const e of entries) for (const ch of e.h) charCount.set(ch, (charCount.get(ch) || 0) + 1);
    return true;
  }
  let charCount = null;

  // Lowest character count in the word: common words are built from common characters.
  function commonness(hanzi) {
    if (!load()) return 0;
    let min = Infinity;
    for (const ch of hanzi) min = Math.min(min, charCount.get(ch) || 0);
    return min === Infinity ? 0 : min;
  }

  const Dict = {
    ready: () => load(),
    all: () => (load() ? entries : []),
    commonness,
    lookup: (hanzi) => (load() ? byHanzi.get(hanzi) || [] : []),
    sameToneless: (t) => (load() ? byToneless.get(t) || [] : []),
    // Best-effort pinyin for a hanzi string: whole word, else char by char.
    guessPinyin(hanzi) {
      if (!load()) return '';
      const whole = byHanzi.get(hanzi);
      if (whole && whole.length) return whole[0].p;
      const parts = [];
      for (const ch of hanzi) {
        const hit = byHanzi.get(ch);
        if (hit && hit.length) parts.push(hit[0].p);
        else if (/[一-鿿]/.test(ch)) return '';
      }
      return parts.join(' ');
    },
    // short English: first segment before ';'
    shortGloss: (e) => e.split(';')[0].trim()
  };

  window.Dict = Dict;
})();
