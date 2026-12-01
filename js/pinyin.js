// Pinyin helpers: tone numbers <-> tone marks, toneless keys.
(function () {
  const MARKS = {
    a: ['a', 'ā', 'á', 'ǎ', 'à'], e: ['e', 'ē', 'é', 'ě', 'è'], i: ['i', 'ī', 'í', 'ǐ', 'ì'],
    o: ['o', 'ō', 'ó', 'ǒ', 'ò'], u: ['u', 'ū', 'ú', 'ǔ', 'ù'], v: ['ü', 'ǖ', 'ǘ', 'ǚ', 'ǜ']
  };
  // reverse map: marked vowel -> [base, tone]
  const REVERSE = {};
  Object.keys(MARKS).forEach((base) => MARKS[base].forEach((ch, tone) => { if (tone) REVERSE[ch] = [base, tone]; }));
  REVERSE['ü'] = ['v', 0];

  // "ma3" -> "mǎ", "lv4" -> "lǜ", "ma5"/"ma" -> "ma"
  function syllableToMarks(syl) {
    const m = /^([a-zü:]+?)([1-5])?$/i.exec(syl);
    if (!m) return syl;
    let body = m[1].replace(/u:/gi, 'v').replace(/ü/g, 'v');
    const tone = m[2] ? parseInt(m[2], 10) : 5;
    const lower = body.toLowerCase();
    if (tone === 5 || tone === 0) return body.replace(/v/g, 'ü').replace(/V/g, 'Ü');
    let idx = -1;
    if (lower.indexOf('a') >= 0) idx = lower.indexOf('a');
    else if (lower.indexOf('e') >= 0) idx = lower.indexOf('e');
    else if (lower.indexOf('ou') >= 0) idx = lower.indexOf('o');
    else {
      for (let i = lower.length - 1; i >= 0; i--) if ('aeiouv'.indexOf(lower[i]) >= 0) { idx = i; break; }
    }
    if (idx < 0) return body;
    const v = lower[idx];
    let marked = MARKS[v][tone];
    if (body[idx] !== v) marked = marked.toUpperCase();
    return (body.slice(0, idx) + marked + body.slice(idx + 1)).replace(/v/g, 'ü').replace(/V/g, 'Ü');
  }

  // Convert any numbered pinyin string to tone marks. Leaves already-marked text alone.
  function toMarks(text) {
    if (!text) return '';
    return text.replace(/[a-zü:]+[1-5]/gi, (s) => syllableToMarks(s)).replace(/u:/g, 'ü');
  }

  // "mǎ" or "ma3" -> {base:"ma", tone:3}
  function parseSyllable(syl) {
    syl = syl.toLowerCase();
    const num = /^([a-zü:]+)([1-5])$/.exec(syl);
    if (num) return { base: num[1].replace(/u:|ü/g, 'v'), tone: parseInt(num[2], 10) % 5 };
    let tone = 0, base = '';
    for (const ch of syl) {
      if (REVERSE[ch]) { base += REVERSE[ch][0]; if (REVERSE[ch][1]) tone = REVERSE[ch][1]; }
      else base += ch;
    }
    return { base: base.replace(/u:/g, 'v'), tone };
  }

  // Split a pinyin string into syllables (handles "nǐ hǎo", "ni3hao3", "nǐhǎo" loosely)
  function syllables(text) {
    if (!text) return [];
    const cleaned = text.toLowerCase().replace(/[^a-zü:āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ1-5\s']/g, ' ');
    const out = [];
    cleaned.split(/[\s']+/).filter(Boolean).forEach((chunk) => {
      if (/[1-5]/.test(chunk)) {
        (chunk.match(/[a-zü:]+[1-5]?/g) || []).forEach((s) => out.push(s));
      } else {
        out.push(...splitMarked(chunk));
      }
    });
    return out;
  }

  // Greedy splitter for unspaced tone-marked pinyin like "nǐhǎo"
  const INITIALS = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's', 'y', 'w'];
  function splitMarked(chunk) {
    const plain = chunk.split('').map((c) => (REVERSE[c] ? REVERSE[c][0] : c)).join('');
    const res = [];
    let i = 0;
    while (i < plain.length) {
      let best = 1;
      for (let len = Math.min(6, plain.length - i); len >= 1; len--) {
        const piece = plain.substr(i, len);
        const next = plain[i + len];
        if (/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?[aeiouv]+(ng|n|r)?$/.test(piece)) {
          // don't steal the initial of the next syllable ("xian" + "g" vs "xi" + "ang")
          if ((piece.endsWith('n') || piece.endsWith('ng')) && next && /[aeiouv]/.test(next)) continue;
          best = len; break;
        }
      }
      res.push(chunk.substr(i, best));
      i += best;
    }
    return res;
  }

  // Toneless key: "nǐ hǎo" -> "ni hao"
  function toneless(text) {
    return syllables(text).map((s) => parseSyllable(s).base).join(' ');
  }

  // Tones array
  function tones(text) {
    return syllables(text).map((s) => parseSyllable(s).tone);
  }

  // Normalise any input pinyin to numbered form "ni3 hao3" (tone 5 for neutral)
  function toNumbered(text) {
    return syllables(text).map((s) => { const p = parseSyllable(s); return p.base + (p.tone || 5); }).join(' ');
  }

  function splitInitial(base) {
    for (const ini of INITIALS) if (base.startsWith(ini) && base.length > ini.length) return [ini, base.slice(ini.length)];
    return ['', base];
  }

  window.Pinyin = { toMarks, toneless, tones, toNumbered, syllables, parseSyllable, splitInitial };
})();
