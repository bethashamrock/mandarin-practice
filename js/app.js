// App shell: navigation, setup screen, vocabulary and settings pages.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, ms || 3000);
  }

  // ---------- Navigation ----------
  function show(view) {
    if (view !== 'matching' && MatchingGame.isActive()) MatchingGame.quit();
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-' + view; });
    document.querySelectorAll('.topbar nav button').forEach((b) => b.classList.toggle('active', b.dataset.nav === view));
    document.body.classList.toggle('in-game', view === 'matching');
    if (view === 'home') renderHome();
    if (view === 'matching-setup') renderSetup();
    if (view === 'vocab') renderVocab();
    if (view === 'settings') renderSettings();
    window.scrollTo(0, 0);
  }
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) show(nav.dataset.nav);
  });

  const TYPE_NAMES = { english: 'Mandarin ↔ English', sound: 'Sound ↔ 汉字' };

  // Progress counts for one match type (each type is tracked separately).
  function counts(type) {
    const words = Store.getWords();
    const mastered = words.filter((w) => Scheduler.prog(w, type || 'english').status === 'review').length;
    return { total: words.length, active: words.length - mastered, review: mastered };
  }

  function renderHome() {
    const total = Store.getWords().length;
    $('home-stats').innerHTML = total
      ? Scheduler.TYPES.map((t) => {
        const c = counts(t);
        return `<div class="stat"><span class="stat-label">${TYPE_NAMES[t]}</span><b>${c.review} / ${c.total}</b><span>mastered · ${Store.getRound(t)} rounds</span></div>`;
      }).join('')
      : `<p class="hint">No words yet. <button class="link" data-nav="vocab">Upload your vocabulary</button> to get started.</p>`;
  }

  // ---------- Matching setup ----------
  function renderSetup() {
    const s = Store.getSettings();
    $('mode-audio').checked = !!s.audio;
    $('mode-pinyin').checked = !!s.pinyin;
    $('mode-hanzi').checked = !!s.hanzi;
    $('mode-error').hidden = true;
    $('voice-warn').hidden = !(s.audio && Speech.supported() && !Speech.hasChineseVoice());
    const c = counts();
    $('setup-summary').innerHTML = c.total
      ? `<p>Each round: <b>10 Mandarin words</b> (9 you're practising + 1 older review word) and <span id="setup-what"></span>.</p>
         <p class="hint"><span id="setup-counts"></span> A word is mastered after 3 correct rounds in a row. Words you miss come back in later rounds. Each match type tracks its own progress.</p>`
      : `<p>You don't have any words yet. <button class="link" data-nav="vocab">Upload vocabulary</button>.</p>`;
    $('start-matching').disabled = c.total < 2;
    applyMatchType();
  }

  // Show/hide the display options and update the round description for the chosen match type.
  function applyMatchType() {
    const s = Store.getSettings();
    const sound = s.matchType === 'sound';
    $('type-sound').checked = sound;
    $('type-english').checked = !sound;
    $('display-panel').hidden = sound;
    const needsVoice = sound || s.audio;
    $('voice-warn').hidden = !(needsVoice && Speech.supported() && !Speech.hasChineseVoice());
    const what = $('setup-what');
    if (what) what.innerHTML = sound ? '<b>15 sets of characters</b>, 5 of them look-alike or sound-alike decoys' : '<b>15 English meanings</b>, 5 of them decoys';
    const cnt = $('setup-counts');
    if (cnt) {
      const c = counts(sound ? 'sound' : 'english');
      cnt.textContent = `${TYPE_NAMES[sound ? 'sound' : 'english']}: ${c.active} practising · ${c.review} mastered.`;
    }
  }

  document.addEventListener('change', (e) => {
    const id = e.target.id;
    if (!['mode-audio', 'mode-pinyin', 'mode-hanzi', 'type-english', 'type-sound'].includes(id)) return;
    const s = Store.getSettings();
    s.audio = $('mode-audio').checked; s.pinyin = $('mode-pinyin').checked; s.hanzi = $('mode-hanzi').checked;
    s.matchType = $('type-sound').checked ? 'sound' : 'english';
    Store.saveSettings(s);
    $('mode-error').hidden = s.matchType === 'sound' || s.audio || s.pinyin || s.hanzi;
    applyMatchType();
  });

  function startRound() {
    const sound = $('type-sound').checked;
    const mode = { sound, audio: $('mode-audio').checked, pinyin: $('mode-pinyin').checked, hanzi: $('mode-hanzi').checked };
    if (!sound && !mode.audio && !mode.pinyin && !mode.hanzi) { $('mode-error').hidden = false; return; }
    const res = MatchingGame.start(mode);
    if (res.error) { toast(res.error); return; }
    $('game-hint').textContent = sound
      ? 'Tap a 🔊 card to listen, then drag it onto the matching characters.'
      : mode.audio && !mode.pinyin && !mode.hanzi
        ? 'Tap a 🔊 card to listen, then drag it onto the English meaning.'
        : 'Drag a Mandarin card onto its English meaning (or drag English onto Mandarin).';
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-matching'; });
    document.body.classList.add('in-game');
    window.scrollTo(0, 0);
  }
  $('start-matching').addEventListener('click', startRound);
  $('next-round').addEventListener('click', () => { show('matching-setup'); startRound(); });
  $('quit-round').addEventListener('click', () => {
    if (confirm('Quit this round? Progress in this round will not be saved.')) { MatchingGame.quit(); show('matching-setup'); }
  });

  // ---------- Summary ----------
  function showSummary(sum) {
    const missed = sum.results.filter((r) => r.missed);
    const changes = sum.results.filter((r) => r.change);
    let html = `<p class="big-num">${sum.results.length - missed.length} / ${sum.results.length} <span>first-try matches</span></p>`;
    if (missed.length) {
      html += `<div class="panel"><h2>To practise again</h2><p class="hint">These will come back in a couple of later rounds.</p><ul class="word-list">` +
        missed.map((r) => `<li><span class="hanzi-sm">${esc(r.w.hanzi)}</span> <span class="pinyin-sm">${esc(r.w.pinyin)}</span> = ${esc(r.w.english)}</li>`).join('') + '</ul></div>';
    }
    if (changes.length) {
      html += `<div class="panel"><h2>Progress</h2><ul class="word-list">` +
        changes.map((r) => `<li><span class="hanzi-sm">${esc(r.w.hanzi)}</span> ${esc(r.w.english)}: <b>${esc(r.change)}</b></li>`).join('') + '</ul></div>';
    }
    if (sum.decoys.length) {
      html += `<details class="panel"><summary>The decoys this round</summary><ul class="word-list">` +
        sum.decoys.map((d) => `<li><span class="hanzi-sm">${esc(d.hanzi)}</span> <span class="pinyin-sm">${esc(d.pinyin)}</span> = ${esc(d.english)} <small class="muted">(${esc(d.reason)})</small></li>`).join('') + '</ul></details>';
    }
    $('summary-title').textContent = `${TYPE_NAMES[sum.type] || ''}: round ${sum.R} complete`;
    $('summary-body').innerHTML = html;
    document.body.classList.remove('in-game');
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-summary'; });
    window.scrollTo(0, 0);
  }

  // ---------- Vocabulary ----------
  let pendingRows = null;

  function defaultListName() {
    const d = new Date();
    return 'Week of ' + d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function renderVocab() {
    if (!$('list-name').value) $('list-name').value = defaultListName();
    renderWordTable();
  }

  function showPreview(rows) {
    pendingRows = VocabImport.validate(rows, Store.getWords());
    renderPreview();
  }

  // Editable preview. Cells filled in from the dictionary are highlighted; pinyin-only rows get a
  // drop-down of other words with the same sound.
  function renderPreview() {
    const cell = (r, i, field, cls) =>
      `<td><input class="cell-input ${cls || ''} ${r.filled && r.filled[field] ? 'filled' : ''}" data-row="${i}" data-field="${field}" value="${esc(r[field])}" aria-label="${field}"></td>`;
    const altCell = (r, i) => {
      if (!r.alts || r.alts.length < 2) return '';
      return `<div class="alt-pick"><span class="small muted">"${esc(r.source)}" could also be:</span>
        <select data-alt="${i}">${r.alts.map((a, k) => `<option value="${k}" ${k === r.altIndex ? 'selected' : ''}>${esc(a.hanzi)} ${esc(a.pinyin)}: ${esc(a.english)}</option>`).join('')}</select></div>`;
    };
    let html = '<p id="preview-count"></p>';
    html += '<p class="hint">Yellow cells were filled in from the dictionary. Check them and edit anything that isn\'t right.</p>';
    html += '<div class="table-wrap"><table class="preview-table"><thead><tr><th>汉字</th><th>Pinyin</th><th>English</th><th></th></tr></thead><tbody>' +
      pendingRows.map((r, i) => `<tr data-row="${i}">${cell(r, i, 'hanzi', 'hanzi-input')}${cell(r, i, 'pinyin')}${cell(r, i, 'english')}<td class="small row-status"></td></tr>` +
        (r.alts && r.alts.length > 1 ? `<tr class="alt-row"><td colspan="4">${altCell(r, i)}</td></tr>` : '')).join('') +
      '</tbody></table></div>';
    html += `<div class="row-buttons"><button class="primary" id="confirm-import">Save</button><button class="ghost" id="cancel-import">Cancel</button></div>`;
    $('import-preview').innerHTML = html;
    refreshPreviewStatus();
  }

  // Update problems/notes and the Save button without re-rendering the inputs (keeps typing focus).
  function refreshPreviewStatus() {
    VocabImport.check(pendingRows, Store.getWords());
    const ok = pendingRows.filter((r) => r.ok).length;
    const bad = pendingRows.length - ok;
    $('preview-count').innerHTML = `<b>${ok}</b> word${ok === 1 ? '' : 's'} ready${bad ? `, <span class="error-text">${bad} with problems (fix them or they'll be skipped)</span>` : ''}.`;
    pendingRows.forEach((r, i) => {
      const tr = $('import-preview').querySelector(`tr[data-row="${i}"]`);
      if (!tr) return;
      tr.classList.toggle('bad', !r.ok);
      tr.querySelector('.row-status').textContent = r.ok ? (r.note || '') : '⚠ ' + r.issues.join(', ');
    });
    const btn = $('confirm-import');
    btn.disabled = !ok;
    btn.textContent = `Save ${ok} word${ok === 1 ? '' : 's'}`;
  }

  $('import-preview').addEventListener('input', (e) => {
    const inp = e.target.closest('.cell-input');
    if (!inp || !pendingRows) return;
    const r = pendingRows[+inp.dataset.row];
    r[inp.dataset.field] = inp.value.trim();
    if (r.filled) r.filled[inp.dataset.field] = false; // the user's own value now
    inp.classList.remove('filled');
    refreshPreviewStatus();
  });
  $('import-preview').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-alt]');
    if (!sel || !pendingRows) return;
    VocabImport.chooseAlt(pendingRows[+sel.dataset.alt], +sel.value);
    renderPreview();
  });

  $('vocab-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rows = await VocabImport.readFile(file);
      if (!rows.length) { toast('No words found in that file.'); return; }
      if (!$('list-name').value || $('list-name').value === defaultListName()) {
        $('list-name').value = file.name.replace(/\.[^.]+$/, '');
      }
      showPreview(rows);
    } catch (err) {
      toast('Could not read the file: ' + err.message, 5000);
    }
  });

  $('toggle-paste').addEventListener('click', () => { $('paste-box').hidden = !$('paste-box').hidden; });
  $('parse-paste').addEventListener('click', () => {
    const rows = VocabImport.parsePasted($('paste-text').value);
    if (!rows.length) { toast('Nothing to import.'); return; }
    showPreview(rows);
  });

  $('import-preview').addEventListener('click', async (e) => {
    if (e.target.id === 'cancel-import') { pendingRows = null; $('import-preview').innerHTML = ''; }
    if (e.target.id === 'confirm-import' && pendingRows) {
      e.target.disabled = true;
      e.target.textContent = 'Saving…';
      await new Promise((r) => setTimeout(r, 20)); // let the UI update before decoy search
      const name = $('list-name').value.trim() || defaultListName();
      pendingRows.forEach((r) => { r.pinyin = Pinyin.toMarks(r.pinyin); });
      const res = VocabImport.saveList(name, pendingRows);
      pendingRows = null;
      $('import-preview').innerHTML = `<p class="ok-text">Saved: ${res.added} new, ${res.updated} updated. These are now your main practice words.</p>`;
      $('paste-text').value = '';
      $('list-name').value = '';
      renderWordTable();
      runAI(true);
    }
  });

  function statusLabel(w, type) {
    const p = Scheduler.prog(w, type);
    if (p.status === 'review') return '<span class="pill pill-ok">mastered</span>';
    const streak = p.correctStreak || 0;
    return `<span class="pill">practising ${'●'.repeat(streak)}${'○'.repeat(Math.max(0, Scheduler.MASTERY_STREAK - streak))}</span>`;
  }

  function renderWordTable() {
    const filter = $('word-filter').value;
    const mastered = (w, t) => Scheduler.prog(w, t).status === 'review';
    const match = (w) => filter === 'all' ? true : filter.startsWith('review-') ? mastered(w, filter.slice(7)) : !mastered(w, filter.slice(7));
    const words = Store.getWords().filter(match)
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0) || (a.order || 0) - (b.order || 0));
    if (!words.length) { $('word-table').innerHTML = '<p class="hint">No words here yet.</p>'; return; }
    $('word-table').innerHTML = '<div class="table-wrap"><table><thead><tr><th>汉字</th><th>Pinyin</th><th>English</th><th>Meaning game</th><th>Sound game</th><th>List</th><th></th></tr></thead><tbody>' +
      words.map((w) => `<tr><td class="hanzi-sm"><button class="link say" data-say="${esc(w.hanzi)}" title="Listen">${esc(w.hanzi)}</button></td><td>${esc(w.pinyin)}</td><td>${esc(w.english)}</td><td>${statusLabel(w, 'english')}</td><td>${statusLabel(w, 'sound')}</td><td class="small muted">${esc(w.listName || '')}</td><td><button class="icon-btn" data-del="${esc(w.id)}" title="Delete">✕</button></td></tr>`).join('') +
      '</tbody></table></div>';
  }
  $('word-filter').addEventListener('change', renderWordTable);
  $('word-table').addEventListener('click', (e) => {
    const say = e.target.closest('[data-say]');
    if (say) Speech.speak(say.dataset.say);
    const del = e.target.closest('[data-del]');
    if (del && confirm('Delete this word?')) {
      Store.saveWords(Store.getWords().filter((w) => w.id !== del.dataset.del));
      renderWordTable();
    }
  });

  $('export-progress').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(Store.exportAll(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mandarin-practice-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  });
  $('import-progress').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (Store.getWords().length && !confirm('Replace the words and progress in this browser with the backup?')) return;
      Store.importAll(data);
      toast('Backup imported.');
      renderWordTable();
    } catch (err) {
      toast('Import failed: ' + err.message, 5000);
    }
  });

  // ---------- Settings ----------
  function renderSettings() {
    const s = Store.getSettings();
    $('api-key').value = s.apiKey || '';
    $('ai-model').value = s.aiModel || 'claude-haiku-5-5';
    $('voice-info').textContent = !Speech.supported()
      ? 'This browser cannot speak text.'
      : Speech.hasChineseVoice() ? 'Mandarin voice: ' + Speech.voiceName() : 'No Mandarin voice found on this device yet. Edge and Chrome usually have one.';
    const need = Store.getWords().filter((w) => (w.dictDecoys || []).length < 2 && !w.aiTried).length;
    $('ai-status').textContent = need ? `${need} word(s) have fewer than 2 dictionary decoys.` : 'Every word has enough dictionary decoys.';
  }
  $('save-settings').addEventListener('click', () => {
    const s = Store.getSettings();
    s.apiKey = $('api-key').value.trim();
    s.aiModel = $('ai-model').value;
    Store.saveSettings(s);
    toast('Settings saved.');
  });
  $('test-voice').addEventListener('click', () => Speech.speak('你好'));
  $('run-ai').addEventListener('click', () => runAI(false));
  $('reset-all').addEventListener('click', () => {
    if (!confirm('Delete ALL words and progress in this browser? This cannot be undone.')) return;
    Store.saveWords([]); Store.saveLists([]); Store.resetRounds();
    toast('Everything deleted.');
    renderSettings();
  });

  async function runAI(quiet) {
    const s = Store.getSettings();
    const words = Store.getWords();
    const need = words.filter((w) => (w.dictDecoys || []).length < 2 && !w.aiTried);
    if (!need.length) { if (!quiet) toast('No words need AI decoys.'); return; }
    if (!s.apiKey) { if (!quiet) toast('Add an API key first.'); return; }
    const status = $('ai-status');
    const res = await AI.fillMissing(words, (d, t) => { status.textContent = `Asking Claude for decoys… ${d}/${t}`; });
    // merge back (words may have changed meanwhile)
    const latest = Store.getWords();
    const byId = new Map(words.map((w) => [w.id, w]));
    latest.forEach((w) => { const u = byId.get(w.id); if (u && u.aiTried) { w.aiDecoys = u.aiDecoys; w.aiTried = true; } });
    Store.saveWords(latest);
    status.textContent = res.errors.length ? 'Some AI requests failed: ' + res.errors[0] : `AI decoys added for ${res.done} word(s).`;
    if (res.errors.length) toast(res.errors[0], 6000);
  }

  window.App = { show, showSummary, toast };
  show('home');
})();
