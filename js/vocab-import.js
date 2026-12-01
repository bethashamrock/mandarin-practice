// Reads CSV / Excel vocabulary files into rows of {hanzi, pinyin, english}.
(function () {
  function parseCSV(text) {
    const rows = [];
    let row = [], field = '', inQuotes = false;
    const delim = detectDelimiter(text);
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
        } else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((f) => f.trim()));
  }

  function detectDelimiter(text) {
    const first = text.split(/\r?\n/)[0] || '';
    const counts = { ',': (first.match(/,/g) || []).length, '\t': (first.match(/\t/g) || []).length, ';': (first.match(/;/g) || []).length, '，': (first.match(/，/g) || []).length };
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  }

  function decodeText(buffer) {
    let text = new TextDecoder('utf-8').decode(buffer);
    if (text.includes('�')) {
      // Excel's plain "CSV" on Chinese Windows uses GBK
      try { text = new TextDecoder('gbk').decode(buffer); } catch (e) { /* keep utf-8 */ }
    }
    return text.replace(/^﻿/, '');
  }

  const HAN = /[㐀-鿿]/;
  const isHeader = (cells) => cells.some((c) => /^(hanzi|汉字|漢字|chinese|mandarin|character|characters|pinyin|拼音|english|英文|meaning|translation)$/i.test(c.trim()));

  const TONED = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]|[a-zü][1-5]/i;

  // Work out which cell is which in a row without headers.
  function classifyRow(cells) {
    const c = cells.map((x) => (x || '').trim()).filter(Boolean);
    const out = { hanzi: '', pinyin: '', english: '' };
    if (c.length >= 3) return { hanzi: c[0], pinyin: c[1], english: c[2] };
    if (c.length === 1) {
      if (HAN.test(c[0])) out.hanzi = c[0];
      else if (TONED.test(c[0]) || Dict.isPinyin(c[0])) out.pinyin = c[0];
      else out.english = c[0];
      return out;
    }
    if (c.length === 2) {
      const hi = c.findIndex((x) => HAN.test(x));
      if (hi >= 0) {
        out.hanzi = c[hi];
        const other = c[1 - hi];
        if (TONED.test(other)) out.pinyin = other; else out.english = other;
      } else { out.pinyin = c[0]; out.english = c[1]; }
    }
    return out;
  }

  // Map columns: use headers if present, otherwise detect each row's cells by content.
  function rowsToWords(rows) {
    if (!rows.length) return [];
    if (isHeader(rows[0])) {
      const h = rows[0].map((c) => c.trim().toLowerCase());
      const find = (re) => h.findIndex((c) => re.test(c));
      const map = {
        hanzi: find(/^(hanzi|汉字|漢字|chinese|mandarin|character|characters)$/),
        pinyin: find(/^(pinyin|拼音)$/),
        english: find(/^(english|英文|meaning|translation)$/)
      };
      const cell = (r, i) => (i >= 0 ? (r[i] || '').trim() : '');
      return rows.slice(1).map((r, i) => ({ line: i + 2, hanzi: cell(r, map.hanzi), pinyin: cell(r, map.pinyin), english: cell(r, map.english) }));
    }
    return rows.map((r, i) => Object.assign({ line: i + 1 }, classifyRow(r)));
  }

  // Fill in whatever is missing from the dictionary. Marks filled fields in r.filled.
  // Pinyin-only rows get r.alts: other words with that pronunciation, most common first.
  function fill(r) {
    r.filled = {};
    r.alts = null;
    if (r.hanzi) {
      const entries = Dict.lookup(r.hanzi);
      let entry = entries[0];
      if (r.pinyin && entries.length > 1) {
        const pn = Pinyin.toNumbered(r.pinyin);
        entry = entries.find((e) => e.p === pn) || entry;
      }
      if (!r.pinyin) {
        const guess = entry ? entry.p : Dict.guessPinyin(r.hanzi);
        if (guess) { r.pinyin = guess; r.filled.pinyin = true; }
      }
      if (!r.english && entry) { r.english = Dict.shortGloss(entry.e, entry.t); r.filled.english = true; }
    } else if (r.pinyin) {
      r.source = r.pinyin;
      const cands = Dict.findByPinyin(r.pinyin, 12);
      if (cands.length) {
        r.alts = cands.map((c) => ({ hanzi: c.h, pinyin: Pinyin.toMarks(c.p), english: Dict.shortGloss(c.e, c.t) }));
        r.filled.english = !r.english;
        chooseAlt(r, 0);
        r.filled.hanzi = true;
      }
    }
    r.pinyin = Pinyin.toMarks(r.pinyin);
  }

  // Switch a pinyin-only row to another candidate word.
  function chooseAlt(r, idx) {
    const a = r.alts && r.alts[idx];
    if (!a) return;
    r.altIndex = idx;
    r.hanzi = a.hanzi;
    r.pinyin = a.pinyin;
    if (r.filled.english || !r.english) { r.english = a.english; r.filled.english = true; }
  }

  // Recompute problems for every row (call after any edit).
  function check(rows, existingWords) {
    const known = new Map(existingWords.map((w) => [w.hanzi, w]));
    const seen = new Set();
    rows.forEach((r) => {
      const issues = [];
      if (!r.hanzi || !HAN.test(r.hanzi)) issues.push(r.source ? `no word found for "${r.source}"` : 'missing Chinese characters');
      if (!r.pinyin) issues.push('missing pinyin');
      if (!r.english) issues.push('missing English');
      // keep the first copy of a word; later copies are skipped
      if (r.hanzi && seen.has(r.hanzi)) issues.push('already earlier in this list');
      if (r.hanzi) seen.add(r.hanzi);
      const notes = [];
      if (known.has(r.hanzi)) notes.push('already saved: will be practised again');
      r.note = notes.join('; ');
      r.ok = issues.length === 0;
      r.issues = issues;
    });
    return rows;
  }

  function validate(rows, existingWords) {
    rows = rows.filter((r) => r.hanzi || r.pinyin || r.english);
    rows.forEach(fill);
    return check(rows, existingWords);
  }

  async function readFile(file) {
    const name = file.name.toLowerCase();
    const buffer = await file.arrayBuffer();
    let rows;
    if (/\.(xlsx|xls|ods)$/.test(name)) {
      if (!window.XLSX) throw new Error('Excel reader did not load.');
      const wb = XLSX.read(buffer, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' })
        .map((r) => r.map((c) => String(c))).filter((r) => r.some((c) => c.trim()));
    } else {
      rows = parseCSV(decodeText(buffer));
    }
    return rowsToWords(rows);
  }

  function parsePasted(text) { return rowsToWords(parseCSV(text)); }

  // Save validated rows into the word store as a new list.
  function saveList(listName, rows) {
    const words = Store.getWords();
    const byHanzi = new Map(words.map((w) => [w.hanzi, w]));
    const now = Date.now();
    let added = 0, updated = 0;
    rows.filter((r) => r.ok).forEach((r, i) => {
      const existing = byHanzi.get(r.hanzi);
      if (existing) {
        Object.assign(existing, { pinyin: r.pinyin, pinyinNum: Pinyin.toNumbered(r.pinyin), english: r.english, listName, addedAt: now, order: i });
        Scheduler.reactivate(existing); // practise again in both match types
        if (existing.dictDecoys && existing.english !== r.english) existing.dictDecoys = null;
        updated++;
      } else {
        const w = {
          id: 'w' + now.toString(36) + '_' + i + Math.random().toString(36).slice(2, 6),
          hanzi: r.hanzi, pinyin: r.pinyin, pinyinNum: Pinyin.toNumbered(r.pinyin), english: r.english,
          listName, addedAt: now, order: i,
          progress: { english: Scheduler.freshProgress(), sound: Scheduler.freshProgress() }
        };
        words.push(w);
        byHanzi.set(w.hanzi, w);
        added++;
      }
    });
    // compute dictionary decoys now so rounds start instantly
    words.forEach(Decoys.ensure);
    Store.saveWords(words);
    const lists = Store.getLists();
    lists.push({ name: listName, addedAt: now, count: added + updated });
    Store.saveLists(lists);
    return { added, updated, words };
  }

  window.VocabImport = { readFile, parsePasted, validate, check, chooseAlt, saveList, parseCSV };
})();
