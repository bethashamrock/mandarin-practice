// Matching game: 10 Mandarin cards, 15 English cards (5 decoys). Drag to match.
(function () {
  const DECOY_COUNT = 5;
  const WRONG_MS = 2000;

  let state = null; // {round, words, mandarin:[...], english:[...], matched:Set, missed:Set, mode}

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function start(mode) {
    const words = Store.getWords();
    if (words.length < 2) return { error: 'Upload at least 2 words on the Vocabulary page first.' };
    const type = mode.sound ? 'sound' : 'english'; // progress is tracked separately per match type
    const R = Store.getRound(type) + 1;
    const roundWords = Scheduler.buildRound(words, R, type);
    roundWords.forEach(Decoys.ensure);
    Store.saveWords(words); // buildRound may have shifted some schedules
    // mode.sound = "match the sound to the 汉字": left = audio only, right = characters (no English)
    const decoys = mode.sound
      ? Decoys.pickHanziForRound(roundWords, DECOY_COUNT)
      : Decoys.pickForRound(roundWords, DECOY_COUNT);
    const label = (x) => (mode.sound ? x.hanzi : x.english);

    state = {
      R, mode, type, words: roundWords,
      matched: new Set(), missed: new Set(),
      english: Decoys.shuffle(
        roundWords.map((w) => ({ key: 'c_' + w.id, text: label(w), wordId: w.id, sound: Decoys.soundKey(w.pinyinNum || w.pinyin) }))
          .concat(decoys.map((d, i) => ({ key: 'd_' + i, text: label(d), wordId: null, decoy: d })))
      ),
      mandarin: Decoys.shuffle(roundWords.slice())
    };
    render();
    return { ok: true };
  }

  function render() {
    const zh = document.getElementById('col-zh');
    const en = document.getElementById('col-en');
    zh.innerHTML = ''; en.innerHTML = '';
    const mode = state.mode.sound ? { audio: true, pinyin: false, hanzi: false } : state.mode;
    const audioOnly = mode.audio && !mode.pinyin && !mode.hanzi;
    document.getElementById('round-label').textContent = 'Round ' + state.R;
    updateProgress();

    state.mandarin.forEach((w, i) => {
      const card = el('div', 'card zh-card');
      card.dataset.side = 'zh';
      card.dataset.wordId = w.id;
      if (mode.audio) {
        const sp = el('span', 'speaker', '🔊');
        card.appendChild(sp);
      }
      if (audioOnly) card.appendChild(el('span', 'num', String(i + 1)));
      const txt = el('span', 'zh-text');
      if (mode.hanzi) txt.appendChild(el('span', 'hanzi', w.hanzi));
      if (mode.pinyin) txt.appendChild(el('span', 'pinyin', w.pinyin));
      card.appendChild(txt);
      card.setAttribute('aria-label', audioOnly ? 'Mandarin word ' + (i + 1) : w.hanzi);
      attachDrag(card);
      zh.appendChild(card);
    });

    state.english.forEach((item) => {
      const card = el('div', state.mode.sound ? 'card en-card hanzi-card' : 'card en-card', item.text);
      card.dataset.side = 'en';
      card.dataset.key = item.key;
      attachDrag(card);
      en.appendChild(card);
    });
  }

  function updateProgress() {
    document.getElementById('match-progress').textContent = `${state.matched.size} / ${state.words.length} matched`;
  }

  // ---------- Drag & drop with pointer events (mouse + touch) ----------
  let drag = null;

  function attachDrag(card) {
    card.addEventListener('pointerdown', (ev) => {
      if (card.classList.contains('correct') || card.classList.contains('wrong')) return;
      if (ev.button !== undefined && ev.button !== 0) return;
      ev.preventDefault();
      if (card.dataset.side === 'zh' && (state.mode.audio || state.mode.sound)) {
        const w = state.words.find((x) => x.id === card.dataset.wordId);
        Speech.speak(w.hanzi);
      }
      const rect = card.getBoundingClientRect();
      drag = {
        card, startX: ev.clientX, startY: ev.clientY, moved: false,
        offX: ev.clientX - rect.left, offY: ev.clientY - rect.top, ghost: null, pointerId: ev.pointerId, width: rect.width
      };
      card.setPointerCapture && card.setPointerCapture(ev.pointerId);
    });
    card.addEventListener('pointermove', onMove);
    card.addEventListener('pointerup', onUp);
    card.addEventListener('pointercancel', cancelDrag);
  }

  function onMove(ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const dx = ev.clientX - drag.startX, dy = ev.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      drag.ghost = drag.card.cloneNode(true);
      drag.ghost.classList.add('ghost-card');
      drag.ghost.style.width = drag.width + 'px';
      document.body.appendChild(drag.ghost);
      drag.card.classList.add('dragging');
    }
    drag.ghost.style.left = (ev.clientX - drag.offX) + 'px';
    drag.ghost.style.top = (ev.clientY - drag.offY) + 'px';
    highlightTarget(ev.clientX, ev.clientY);
    autoScroll(ev.clientY);
  }

  function targetAt(x, y) {
    if (drag.ghost) drag.ghost.style.display = 'none';
    const hit = document.elementFromPoint(x, y);
    if (drag.ghost) drag.ghost.style.display = '';
    const card = hit && hit.closest('.card');
    if (!card || card === drag.card) return null;
    if (card.dataset.side === drag.card.dataset.side) return null;
    if (card.classList.contains('correct') || card.classList.contains('wrong')) return null;
    return card;
  }

  let hoverCard = null;
  function highlightTarget(x, y) {
    const t = targetAt(x, y);
    if (hoverCard && hoverCard !== t) hoverCard.classList.remove('hover');
    if (t) t.classList.add('hover');
    hoverCard = t;
  }

  let scrollTimer = null;
  function autoScroll(y) {
    const edge = 70;
    const h = window.innerHeight;
    clearInterval(scrollTimer);
    let speed = 0;
    if (y < edge) speed = -Math.ceil((edge - y) / 5);
    else if (y > h - edge) speed = Math.ceil((y - (h - edge)) / 5);
    if (speed) scrollTimer = setInterval(() => window.scrollBy(0, speed), 16);
  }

  function onUp(ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const wasMoved = drag.moved;
    const target = wasMoved ? targetAt(ev.clientX, ev.clientY) : null;
    const source = drag.card;
    cancelDrag();
    if (target) evaluate(source, target);
  }

  function cancelDrag() {
    clearInterval(scrollTimer);
    if (hoverCard) hoverCard.classList.remove('hover');
    hoverCard = null;
    if (drag) {
      if (drag.ghost) drag.ghost.remove();
      drag.card.classList.remove('dragging');
    }
    drag = null;
  }

  // ---------- Matching ----------
  function evaluate(a, b) {
    const zhCard = a.dataset.side === 'zh' ? a : b;
    const enCard = a.dataset.side === 'en' ? a : b;
    const wordId = zhCard.dataset.wordId;
    const item = state.english.find((x) => x.key === enCard.dataset.key);
    const word = state.words.find((x) => x.id === wordId);
    // In sound mode, two round words pronounced identically (e.g. 他/她) are interchangeable.
    const sameSound = state.mode.sound && item && item.wordId && !state.matched.has(item.wordId) &&
      item.sound === Decoys.soundKey(word.pinyinNum || word.pinyin);
    if (item && (item.wordId === wordId || sameSound)) {
      zhCard.classList.add('correct');
      enCard.classList.add('correct');
      state.matched.add(wordId);
      updateProgress();
      if (state.matched.size === state.words.length) setTimeout(finish, 700);
    } else {
      state.missed.add(wordId);
      zhCard.classList.add('wrong');
      enCard.classList.add('wrong');
      setTimeout(() => { zhCard.classList.remove('wrong'); enCard.classList.remove('wrong'); }, WRONG_MS);
    }
  }

  function finish() {
    const all = Store.getWords();
    const byId = new Map(all.map((w) => [w.id, w]));
    const results = state.words.map((rw) => {
      const w = byId.get(rw.id) || rw;
      const missed = state.missed.has(rw.id);
      const change = Scheduler.recordResult(w, missed, state.R, state.type);
      return { w, missed, change };
    });
    Store.saveWords(all);
    Store.saveRound(state.type, state.R);
    const english = state.english.filter((x) => x.decoy).map((x) => x.decoy);
    const summary = { R: state.R, type: state.type, results, decoys: english };
    state = null;
    if (window.App) App.showSummary(summary);
  }

  function quit() { cancelDrag(); state = null; }

  window.MatchingGame = { start, quit, isActive: () => !!state };
})();
