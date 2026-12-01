// Decides which words go into each round and updates learning progress afterwards.
//
// Progress is tracked SEPARATELY for each match type ('english' = Mandarin <-> English,
// 'sound' = Sound <-> 汉字). Each word stores word.progress[type] = { status, correctStreak, ... }
// and each type has its own round counter.
//
// Rules (per match type):
// - Newly uploaded words are "active" (primary). Each round = 9 active words + 1 older "review" word.
// - Any wrong drop of a word in a round = a miss. A missed word is repeated in 2 later rounds,
//   usually skipping a round in between (first repeat 1-3 rounds later, weighted toward 2-3;
//   second repeat 2-3 rounds after that).
// - An active word matched correctly in 3 rounds in a row becomes "review" (mastered).
// - A review word missed in 3 rounds in a row goes back to "active".
(function () {
  const ROUND_SIZE = 10;
  const MASTERY_STREAK = 3;
  const DEMOTE_MISSES = 3;
  const TYPES = ['english', 'sound'];
  const FIELDS = ['status', 'correctStreak', 'missStreak', 'totalMisses', 'timesSeen', 'lastSeenRound', 'scheduledRounds'];

  function freshProgress() {
    return { status: 'active', correctStreak: 0, missStreak: 0, totalMisses: 0, timesSeen: 0, lastSeenRound: 0, scheduledRounds: [] };
  }

  // Progress record for a word and match type. Migrates old single-track data into 'english'.
  function prog(w, type) {
    if (!w.progress) {
      w.progress = {};
      if (w.status) {
        const old = {};
        FIELDS.forEach((f) => { if (f in w) old[f] = w[f]; });
        w.progress.english = Object.assign(freshProgress(), old);
      }
      FIELDS.forEach((f) => { delete w[f]; });
    }
    if (!w.progress[type]) w.progress[type] = freshProgress();
    return w.progress[type];
  }

  // Make a word active again in every match type (used when it is re-uploaded).
  function reactivate(w) {
    TYPES.forEach((t) => { const p = prog(w, t); p.status = 'active'; p.correctStreak = 0; });
  }

  function migrateAll(words) { words.forEach((w) => TYPES.forEach((t) => prog(w, t))); return words; }

  function pickWeighted(items, weightFn) {
    const weights = items.map(weightFn);
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  }

  // Build the word list for round R of a match type. Returns array of word objects (up to 10).
  function buildRound(words, R, type) {
    const P = (w) => prog(w, type);
    const selected = [];
    const has = (w) => selected.includes(w);
    const active = words.filter((w) => P(w).status !== 'review');
    const review = words.filter((w) => P(w).status === 'review');
    const activeSlots = review.length ? ROUND_SIZE - 1 : ROUND_SIZE;

    // 1. words scheduled for this round (repeats of missed words)
    const due = words.filter((w) => P(w).scheduledRounds.includes(R))
      .sort((a, b) => P(b).missStreak - P(a).missStreak);
    for (const w of due) {
      if (selected.length >= activeSlots) {
        // too many due: push this repeat back one round
        P(w).scheduledRounds = P(w).scheduledRounds.map((r) => (r === R ? R + 1 : r));
        continue;
      }
      selected.push(w);
    }

    // 2. fill with active words: least seen first, newest list first, upload order; avoid last round's words
    const fill = active.filter((w) => !has(w)).sort((a, b) =>
      ((P(a).lastSeenRound === R - 1) - (P(b).lastSeenRound === R - 1)) ||
      (P(a).timesSeen - P(b).timesSeen) ||
      ((b.addedAt || 0) - (a.addedAt || 0)) ||
      ((a.order || 0) - (b.order || 0)));
    for (const w of fill) { if (selected.length >= activeSlots) break; selected.push(w); }

    // 3. one older review word, weighted to words missed more and seen longest ago
    const reviewPool = review.filter((w) => !has(w));
    const hasReview = selected.some((w) => P(w).status === 'review');
    if (reviewPool.length && !hasReview) {
      selected.push(pickWeighted(reviewPool, (w) => (1 + P(w).totalMisses) * (1 + Math.min(20, R - P(w).lastSeenRound))));
    }

    // 4. top up if still short
    const rest = Decoys.shuffle(words.filter((w) => !has(w)));
    for (const w of rest) { if (selected.length >= ROUND_SIZE) break; selected.push(w); }

    return selected.slice(0, ROUND_SIZE);
  }

  function randomOffset(options) { return options[Math.floor(Math.random() * options.length)]; }

  // Apply a round's result to one word for a match type. Returns a short description of any status change.
  function recordResult(w, missed, R, type) {
    const p = prog(w, type);
    p.timesSeen++;
    p.lastSeenRound = R;
    p.scheduledRounds = p.scheduledRounds.filter((r) => r > R);
    let change = null;
    if (missed) {
      p.correctStreak = 0;
      p.missStreak++;
      p.totalMisses++;
      // schedule 2 future repeats with varied spacing (only add what's missing)
      const future = p.scheduledRounds;
      if (future.length < 2) {
        let last = future.length ? Math.max(...future) : R;
        if (!future.length) { last = R + randomOffset([1, 2, 2, 3, 3]); future.push(last); }
        if (future.length < 2) future.push(last + randomOffset([2, 3]));
      }
      p.scheduledRounds = future.sort((a, b) => a - b);
      if (p.status === 'review' && p.missStreak >= DEMOTE_MISSES) {
        p.status = 'active';
        change = 'back to active practice';
      }
    } else {
      p.missStreak = 0;
      p.correctStreak++;
      if (p.status !== 'review' && p.correctStreak >= MASTERY_STREAK) {
        p.status = 'review';
        change = 'mastered!';
      }
    }
    return change;
  }

  window.Scheduler = { buildRound, recordResult, prog, reactivate, migrateAll, freshProgress, TYPES, ROUND_SIZE, MASTERY_STREAK };
})();
