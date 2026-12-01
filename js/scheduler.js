// Decides which words go into each round and updates learning progress afterwards.
//
// Rules:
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

  function pickWeighted(items, weightFn) {
    const weights = items.map(weightFn);
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  }

  // Build the word list for round R. Returns array of word objects (up to 10).
  function buildRound(words, R) {
    const selected = [];
    const has = (w) => selected.includes(w);
    const active = words.filter((w) => w.status !== 'review');
    const review = words.filter((w) => w.status === 'review');
    const activeSlots = review.length ? ROUND_SIZE - 1 : ROUND_SIZE;

    // 1. words scheduled for this round (repeats of missed words)
    const due = words.filter((w) => (w.scheduledRounds || []).includes(R))
      .sort((a, b) => (b.missStreak || 0) - (a.missStreak || 0));
    for (const w of due) {
      if (selected.length >= activeSlots) {
        // too many due: push this repeat back one round
        w.scheduledRounds = w.scheduledRounds.map((r) => (r === R ? R + 1 : r));
        continue;
      }
      selected.push(w);
    }

    // 2. fill with active words: least seen first, newest list first, upload order; avoid last round's words
    const fill = active.filter((w) => !has(w)).sort((a, b) =>
      ((a.lastSeenRound === R - 1) - (b.lastSeenRound === R - 1)) ||
      ((a.timesSeen || 0) - (b.timesSeen || 0)) ||
      ((b.addedAt || 0) - (a.addedAt || 0)) ||
      ((a.order || 0) - (b.order || 0)));
    for (const w of fill) { if (selected.length >= activeSlots) break; selected.push(w); }

    // 3. one older review word, weighted to words missed more and seen longest ago
    const reviewPool = review.filter((w) => !has(w));
    const hasReview = selected.some((w) => w.status === 'review');
    if (reviewPool.length && !hasReview) {
      selected.push(pickWeighted(reviewPool, (w) => (1 + (w.totalMisses || 0)) * (1 + Math.min(20, R - (w.lastSeenRound || 0)))));
    }

    // 4. top up if still short
    const rest = Decoys.shuffle(words.filter((w) => !has(w)));
    for (const w of rest) { if (selected.length >= ROUND_SIZE) break; selected.push(w); }

    return selected.slice(0, ROUND_SIZE);
  }

  function randomOffset(options) { return options[Math.floor(Math.random() * options.length)]; }

  // Apply a round's result to one word. Returns a short description of any status change.
  function recordResult(w, missed, R) {
    w.timesSeen = (w.timesSeen || 0) + 1;
    w.lastSeenRound = R;
    w.scheduledRounds = (w.scheduledRounds || []).filter((r) => r > R);
    let change = null;
    if (missed) {
      w.correctStreak = 0;
      w.missStreak = (w.missStreak || 0) + 1;
      w.totalMisses = (w.totalMisses || 0) + 1;
      // schedule 2 future repeats with varied spacing (only add what's missing)
      const future = w.scheduledRounds;
      if (future.length < 2) {
        let last = future.length ? Math.max(...future) : R;
        const first = future.length ? null : R + randomOffset([1, 2, 2, 3, 3]);
        if (first) { future.push(first); last = first; }
        if (future.length < 2) future.push(last + randomOffset([2, 3]));
      }
      w.scheduledRounds = future.sort((a, b) => a - b);
      if (w.status === 'review' && w.missStreak >= DEMOTE_MISSES) {
        w.status = 'active';
        change = 'back to active practice';
      }
    } else {
      w.missStreak = 0;
      w.correctStreak = (w.correctStreak || 0) + 1;
      if (w.status !== 'review' && w.correctStreak >= MASTERY_STREAK) {
        w.status = 'review';
        change = 'mastered!';
      }
    }
    return change;
  }

  window.Scheduler = { buildRound, recordResult, ROUND_SIZE, MASTERY_STREAK };
})();
