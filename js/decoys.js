// Finds decoy words that sound or look like a target word, and picks 5 for a round.
(function () {
  // Commonly confused, look-alike characters. Each group = characters easily mistaken for each other.
  const LOOKALIKE_GROUPS = [
    '大太犬天夫', '人入八', '己已巳', '未末', '土士', '日曰目', '千干于', '刀力', '王玉主', '木本术禾',
    '贝见', '鸟乌', '午牛', '田由甲申电', '白自百', '今令', '找我', '休体', '住往', '狠很', '的得地',
    '买卖', '左右', '东车', '问间', '尤龙', '处外', '名各', '去丢', '儿几', '万方', '早旱', '主住注柱',
    '请情清晴睛', '吗妈马码骂', '他她它', '那哪', '在再', '做作', '坐座', '以已', '哥歌', '饭板版',
    '说话', '读续', '朋明', '爸巴吧把', '茶荼', '是足', '星生', '冷今', '好奵', '们门', '水永冰',
    '牛午年', '风凤', '夕多', '口回四', '小少', '上止正', '中申', '米来', '火灭', '亲新', '钱线',
    '岁梦', '快块', '候侯', '客容', '视现', '热熟', '思想', '情请', '运远', '进近', '还环'
  ];
  const LOOKALIKE = new Map();
  LOOKALIKE_GROUPS.forEach((g) => {
    for (const ch of g) {
      if (!LOOKALIKE.has(ch)) LOOKALIKE.set(ch, new Set());
      for (const other of g) if (other !== ch) LOOKALIKE.get(ch).add(other);
    }
  });

  // Sound-alike swaps for initials and finals
  const INITIAL_SWAPS = { zh: ['z', 'j'], z: ['zh', 'c'], ch: ['c', 'q'], c: ['ch', 'z'], sh: ['s', 'x'], s: ['sh', 'x'],
    n: ['l'], l: ['n', 'r'], r: ['l'], j: ['q', 'zh'], q: ['j', 'ch'], x: ['sh', 's'], b: ['p'], p: ['b'],
    d: ['t'], t: ['d'], g: ['k'], k: ['g'], f: ['h'], h: ['f'] };
  const FINAL_SWAPS = { an: ['ang'], ang: ['an'], en: ['eng'], eng: ['en'], in: ['ing'], ing: ['in'],
    ian: ['iang'], iang: ['ian'], uan: ['uang'], uang: ['uan'], ou: ['uo'], uo: ['ou'], ei: ['ai'], ai: ['ei'] };

  const MIN_COMMONNESS = 25;
  // Dictionary glosses that are notes rather than meanings, or that are not suitable to show.
  const META_RE = /\bpr\.|\[|\]|taiwan|\btone\b|radical|classifier|variant|surname|particle|onomatopoeia|abbr|kangxi|unit of|ancient|dialect|archaic|literary|buddhis|taoist|\bcf\b|\bsee\b|\bsb's\b/i;
  const RUDE_RE = /fuck|shit|cunt|bitch|dick|cock|pussy|whore|slut|bastard|penis|vagina|genital|\bsex|porn|prostitut|\bass\b|arse|bugger|masturbat|molest|abuse|kill|suicide|drug|testicle|anus|feces|semen|rape|nigg|retard|idiot|moron|damn/i;
  function usableGloss(english) {
    return english.length >= 3 && english.length <= 32 && !META_RE.test(english) && !RUDE_RE.test(english) && !/[^\x20-\x7E]/.test(english);
  }

  const STOP = new Set(['to', 'a', 'an', 'the', 'of', 'be', 'is', 'and', 'or', 'in', 'on', 'for', 'with', 'one', 'sb', 'sth', 'at', 'by', 'up']);
  function contentWords(text) {
    return (text || '').toLowerCase().replace(/[^a-z0-9\s']/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w))
      .map((w) => w.replace(/(ing|ed|es|s)$/, ''));
  }
  function overlaps(a, b) {
    const A = new Set(contentWords(a));
    return contentWords(b).some((w) => A.has(w));
  }

  // Returns ranked candidate decoys for a word: [{hanzi, pinyin, english, reason, score}]
  function candidatesFor(word, limit) {
    limit = limit || 15;
    if (!Dict.ready()) return [];
    const hanzi = word.hanzi;
    const pnum = word.pinyinNum || Pinyin.toNumbered(word.pinyin);
    const tless = pnum.replace(/[1-5]/g, '');
    const found = new Map();

    function add(entry, reason, score) {
      if (entry.h === hanzi) return;
      const english = Dict.shortGloss(entry.e, entry.t);
      if (!usableGloss(english)) return;
      const common = Dict.commonness(entry.h);
      if (common < MIN_COMMONNESS) return;          // skip rare / obscure characters
      score += Math.min(20, Math.log2(common) * 2);  // prefer everyday words
      if (overlaps(english, word.english) || english.toLowerCase() === word.english.toLowerCase()) return;
      const prev = found.get(entry.h);
      if (prev && prev.score >= score) return;
      found.set(entry.h, { hanzi: entry.h, pinyin: Pinyin.toMarks(entry.p), english, reason, score: score + Math.random() * 5 });
    }

    // (a) same syllables, different (or same) tones
    Dict.sameToneless(tless).forEach((e) => {
      if (e.h.length !== hanzi.length) return;
      add(e, e.p === pnum ? 'sounds the same' : 'same sound, different tone', e.p === pnum ? 92 : 100);
    });

    // (c) look-alike character substitutions
    const chars = Array.from(hanzi);
    chars.forEach((ch, i) => {
      const alts = LOOKALIKE.get(ch);
      if (!alts) return;
      alts.forEach((alt) => {
        const variant = chars.slice(0, i).concat(alt, chars.slice(i + 1)).join('');
        Dict.lookup(variant).forEach((e) => add(e, 'looks similar', 90));
      });
    });

    // (d) similar initials / finals, same tones
    const sylls = pnum.split(' ');
    sylls.forEach((syl, i) => {
      const tone = syl.slice(-1);
      const base = syl.replace(/[1-5]$/, '');
      const [ini, fin] = Pinyin.splitInitial(base);
      const variants = [];
      (INITIAL_SWAPS[ini] || []).forEach((n) => variants.push(n + fin));
      Object.keys(FINAL_SWAPS).forEach((f) => {
        if (fin === f || (fin.endsWith(f) && fin.length > f.length && !FINAL_SWAPS[fin])) {
          FINAL_SWAPS[f].forEach((nf) => variants.push(ini + fin.slice(0, fin.length - f.length) + nf));
        }
      });
      variants.forEach((v) => {
        const target = sylls.slice(0, i).concat(v + tone, sylls.slice(i + 1)).join(' ');
        Dict.sameToneless(target.replace(/[1-5]/g, '')).forEach((e) => {
          if (e.h.length === hanzi.length) add(e, 'similar sound', e.p === target ? 75 : 65);
        });
      });
    });

    // (b) shares a character in the same position (multi-char words) / contains the character (single char)
    if (chars.length > 1) {
      const all = Dict.all();
      for (const e of all) {
        if (e.h.length !== chars.length) continue;
        let shared = 0;
        for (let i = 0; i < chars.length; i++) if (e.h[i] === chars[i]) shared++;
        if (shared >= 1 && shared < chars.length) add(e, 'shares a character', 70 + shared * 5);
      }
    } else {
      // single character: two-character words are not similar enough; use other readings of the same character
      Dict.lookup(hanzi).forEach((e) => { if (e.p !== pnum) add(e, 'same character, other reading', 60); });
    }

    return Array.from(found.values()).sort((a, b) => b.score - a.score).slice(0, limit);
  }

  // Pick `count` decoys for a round, spread across target words, not clashing with any correct answer.
  function pickForRound(words, count) {
    const corrects = words.map((w) => w.english);
    const used = new Set(corrects.map((e) => e.toLowerCase()));
    const pools = words.map((w) => {
      const list = (w.dictDecoys || []).concat(w.aiDecoys || []);
      return shuffle(list.slice(0, 8)).filter((d) => d.english);
    });
    const clash = (eng) => used.has(eng.toLowerCase()) || corrects.some((c) => overlaps(c, eng));
    const picked = [];
    const order = shuffle(words.map((_, i) => i));
    // round-robin: one decoy per target word, then a second pass
    for (let pass = 0; pass < 3 && picked.length < count; pass++) {
      for (const i of order) {
        if (picked.length >= count) break;
        const pool = pools[i];
        while (pool.length) {
          const d = pool.shift();
          if (clash(d.english)) continue;
          used.add(d.english.toLowerCase());
          picked.push(Object.assign({ target: words[i].id }, d));
          break;
        }
      }
    }
    // last resort: random dictionary words of similar length
    if (picked.length < count && Dict.ready()) {
      const all = Dict.all();
      let guard = 0;
      while (picked.length < count && guard++ < 500) {
        const e = all[Math.floor(Math.random() * all.length)];
        const english = Dict.shortGloss(e.e, e.t);
        if (!usableGloss(english) || english.length > 25 || Dict.commonness(e.h) < 200 || clash(english)) continue;
        used.add(english.toLowerCase());
        picked.push({ hanzi: e.h, pinyin: Pinyin.toMarks(e.p), english, reason: 'random', target: null });
      }
    }
    return picked;
  }

  // Sound key used to tell whether two words are pronounced identically (neutral tone ignored).
  function soundKey(pinyin) {
    return Pinyin.toNumbered(pinyin).replace(/5/g, '');
  }

  // Sound -> 汉字 mode: pick `count` decoy characters/words. Decoys must look or sound SIMILAR to a
  // round word but never be pronounced IDENTICALLY to one (otherwise the audio can't tell them apart).
  function pickHanziForRound(words, count) {
    const roundHanzi = new Set(words.map((w) => w.hanzi));
    const roundSounds = new Set(words.map((w) => soundKey(w.pinyinNum || w.pinyin)));
    const used = new Set();
    const ok = (d) => d.hanzi && !roundHanzi.has(d.hanzi) && !used.has(d.hanzi) && !roundSounds.has(soundKey(d.pinyin));
    const pools = words.map((w) => shuffle((w.dictDecoys || []).concat(w.aiDecoys || []).slice(0, 10)));
    const picked = [];
    const order = shuffle(words.map((_, i) => i));
    for (let pass = 0; pass < 3 && picked.length < count; pass++) {
      for (const i of order) {
        if (picked.length >= count) break;
        const pool = pools[i];
        while (pool.length) {
          const d = pool.shift();
          if (!ok(d)) continue;
          used.add(d.hanzi);
          picked.push(Object.assign({ target: words[i].id }, d));
          break;
        }
      }
    }
    // last resort: common dictionary words with the same length as a round word
    if (picked.length < count && Dict.ready()) {
      const lengths = new Set(words.map((w) => w.hanzi.length));
      const all = Dict.all();
      let guard = 0;
      while (picked.length < count && guard++ < 2000) {
        const e = all[Math.floor(Math.random() * all.length)];
        const d = { hanzi: e.h, pinyin: Pinyin.toMarks(e.p), english: Dict.shortGloss(e.e, e.t), reason: 'random' };
        if (!lengths.has(e.h.length) || Dict.commonness(e.h) < 200 || !ok(d)) continue;
        used.add(d.hanzi);
        picked.push(Object.assign({ target: null }, d));
      }
    }
    return picked;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // Bump when the decoy rules change so cached decoys are recomputed.
  const VERSION = 3;
  function ensure(word) {
    if (!word.dictDecoys || word.decoyVersion !== VERSION) {
      word.dictDecoys = candidatesFor(word, 12);
      word.decoyVersion = VERSION;
    }
  }

  window.Decoys = { candidatesFor, pickForRound, pickHanziForRound, soundKey, shuffle, overlaps, ensure };
})();
