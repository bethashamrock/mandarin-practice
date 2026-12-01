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

  // Map columns: use headers if present, else detect by content, else assume hanzi, pinyin, english.
  function rowsToWords(rows) {
    if (!rows.length) return [];
    let map = { hanzi: 0, pinyin: 1, english: 2 };
    let start = 0;
    if (isHeader(rows[0])) {
      start = 1;
      const h = rows[0].map((c) => c.trim().toLowerCase());
      const find = (re) => h.findIndex((c) => re.test(c));
      const hz = find(/^(hanzi|汉字|漢字|chinese|mandarin|character|characters)$/);
      const py = find(/^(pinyin|拼音)$/);
      const en = find(/^(english|英文|meaning|translation)$/);
      map = { hanzi: hz >= 0 ? hz : 0, pinyin: py, english: en >= 0 ? en : 2 };
    } else {
      // two-column file: hanzi + english
      const sample = rows.slice(0, 5);
      if (sample.every((r) => r.length === 2)) map = { hanzi: 0, pinyin: -1, english: 1 };
    }
    return rows.slice(start).map((r, i) => ({
      line: i + start + 1,
      hanzi: (r[map.hanzi] || '').trim(),
      pinyin: map.pinyin >= 0 ? (r[map.pinyin] || '').trim() : '',
      english: (r[map.english] || '').trim()
    }));
  }

  // Check rows; fill missing pinyin from the dictionary. Returns {rows, errors}
  function validate(rows, existingWords) {
    const known = new Map(existingWords.map((w) => [w.hanzi, w]));
    const seen = new Set();
    return rows.map((r) => {
      const issues = [];
      if (!r.hanzi || !HAN.test(r.hanzi)) issues.push('missing Chinese characters');
      if (!r.english) issues.push('missing English');
      if (!r.pinyin && r.hanzi) {
        const guess = Dict.guessPinyin(r.hanzi);
        if (guess) { r.pinyin = guess; r.note = 'pinyin filled in from dictionary'; }
        else issues.push('missing pinyin');
      }
      r.pinyin = Pinyin.toMarks(r.pinyin);
      if (seen.has(r.hanzi)) issues.push('duplicate in this file');
      seen.add(r.hanzi);
      if (known.has(r.hanzi) && !issues.length) r.note = (r.note ? r.note + '; ' : '') + 'already saved, will be practised again';
      r.ok = issues.length === 0;
      r.issues = issues;
      return r;
    });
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

  window.VocabImport = { readFile, parsePasted, validate, saveList, parseCSV };
})();
