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
    syllableSet = new Set();
    for (const e of entries) {
      for (const ch of e.h) charCount.set(ch, (charCount.get(ch) || 0) + 1);
      for (const s of e.t.split(' ')) syllableSet.add(s);
    }
    return true;
  }
  let syllableSet = null;

  // True if every syllable in the text is a real Mandarin syllable (so "hello" is not pinyin).
  function isPinyin(text) {
    if (!load() || !text || /[^a-zA-ZüÜ:āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙ1-5\s'·-]/.test(text)) return false;
    const syl = Pinyin.syllables(text.replace(/[-·]/g, ' '));
    return syl.length > 0 && syl.every((s) => syllableSet.has(Pinyin.parseSyllable(s).base));
  }

  // Words whose pronunciation matches the pinyin. Tones the user left out (or neutral) match any tone.
  // Ranked: most tones matching exactly, then most common. Returns [{h, p, e}] with unique hanzi.
  function findByPinyin(text, limit) {
    if (!load()) return [];
    const syl = Pinyin.syllables(text.replace(/[-·]/g, ' ')).map((s) => Pinyin.parseSyllable(s));
    if (!syl.length) return [];
    const key = syl.map((s) => s.base).join(' ');
    const wanted = syl.map((s) => s.tone % 5);
    const results = [];
    for (const e of byToneless.get(key) || []) {
      const tones = e.p.split(' ').map((s) => parseInt(s.slice(-1), 10) % 5);
      let exact = 0, ok = true;
      for (let i = 0; i < wanted.length; i++) {
        if (!wanted[i] || tones[i] === wanted[i]) { if (wanted[i]) exact++; continue; }
        if (tones[i] === 0) continue; // dictionary neutral tone: accept the user's tone
        ok = false; break;
      }
      if (ok) results.push({ e, exact, common: commonness(e.h) });
    }
    results.sort((a, b) => b.exact - a.exact || b.common - a.common);
    const seen = new Set();
    const out = [];
    for (const r of results) {
      if (seen.has(r.e.h)) continue;
      seen.add(r.e.h);
      out.push(r.e);
      if (out.length >= (limit || 10)) break;
    }
    return out;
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
    isPinyin,
    findByPinyin,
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
    // First useful meaning: skips ones that just spell the sound (妈 "ma" -> "mom"). t = toneless pinyin.
    shortGloss(e, t) {
      const segs = e.split(';').map((s) => s.trim()).filter(Boolean);
      const sound = (t || '').replace(/\s+/g, '').toLowerCase();
      const good = segs.find((s) => s.length >= 3 && s.toLowerCase().replace(/\s+/g, '') !== sound);
      return good || segs[0] || '';
    }
  };

  window.Dict = Dict;
})();
