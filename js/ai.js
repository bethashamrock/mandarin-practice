// AI fallback for decoys: asks Claude for words that sound or look like the target word.
// Only used when the dictionary finds fewer than 2 candidates and an API key is saved in Settings.
(function () {
  const SCHEMA = {
    type: 'object',
    properties: {
      decoys: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            hanzi: { type: 'string' },
            pinyin: { type: 'string' },
            english: { type: 'string' },
            reason: { type: 'string' }
          },
          required: ['hanzi', 'pinyin', 'english', 'reason'],
          additionalProperties: false
        }
      }
    },
    required: ['decoys'],
    additionalProperties: false
  };

  async function decoysFor(word) {
    const s = Store.getSettings();
    if (!s.apiKey) return null;
    const prompt =
      'I am a learner practising Mandarin vocabulary with a matching game. For the word below, list 4 different real Mandarin words or phrases ' +
      'that a learner could confuse with it because they SOUND similar (same syllables with different tones, or near-identical syllables) ' +
      'or LOOK similar (share or resemble characters). Each must have a clearly different meaning from the target. ' +
      'Give a short English meaning (1-4 words, lowercase, no Chinese) for each, pinyin with tone marks, and the reason ("similar sound" or "looks similar").\n\n' +
      `Target: ${word.hanzi} (${word.pinyin}) = "${word.english}"`;

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': s.apiKey,
        'anthropic-version': '2026-10-21',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: s.aiModel || 'claude-haiku-5-5',
        max_tokens: 4000,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        messages: [{ role: 'user', content: prompt }]
      })
    });
    if (!res.ok) {
      let msg = res.status + '';
      try { const j = await res.json(); msg += ' ' + (j.error && j.error.message); } catch (e) { /* ignore */ }
      throw new Error('Claude API error: ' + msg);
    }
    const data = await res.json();
    if (data.stop_reason === 'refusal') return [];
    const textBlock = (data.content || []).find((b) => b.type === 'text');
    if (!textBlock) return [];
    const parsed = JSON.parse(textBlock.text);
    return (parsed.decoys || [])
      .filter((d) => d.hanzi && d.english && d.hanzi !== word.hanzi && !Decoys.overlaps(d.english, word.english))
      .map((d) => ({ hanzi: d.hanzi, pinyin: Pinyin.toMarks(d.pinyin), english: d.english, reason: 'AI: ' + d.reason, score: 50 }));
  }

  // Fill AI decoys for words that need them. Calls onProgress(done, total). Results are cached on each word.
  async function fillMissing(words, onProgress) {
    const s = Store.getSettings();
    if (!s.apiKey) return { done: 0, errors: [] };
    const need = words.filter((w) => (w.dictDecoys || []).length < 2 && !w.aiTried);
    const errors = [];
    let done = 0;
    for (const w of need) {
      try {
        w.aiDecoys = (await decoysFor(w)) || [];
        w.aiTried = true;
      } catch (e) {
        errors.push(e.message);
        if (/401|403|authentication/i.test(e.message)) break; // bad key: stop trying
      }
      done++;
      if (onProgress) onProgress(done, need.length);
    }
    return { done, errors };
  }

  window.AI = { decoysFor, fillMissing };
})();
