// Text-to-speech with the browser's built-in Mandarin voice.
// Future speaking games can add speech recognition here (window.SpeechRecognition / webkitSpeechRecognition, lang zh-CN).
(function () {
  let voice = null;

  function pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = speechSynthesis.getVoices();
    const zh = voices.filter((v) => /^zh[-_](CN|Hans)/i.test(v.lang) || /^cmn/i.test(v.lang));
    const pool = zh.length ? zh : voices.filter((v) => /^zh/i.test(v.lang));
    const preferred = pool.find((v) => /xiaoxiao|yunxi|natural|online/i.test(v.name)) ||
      pool.find((v) => /google/i.test(v.name)) || pool.find((v) => /huihui|tingting/i.test(v.name)) || pool[0];
    voice = preferred || null;
    return voice;
  }

  if ('speechSynthesis' in window) {
    pickVoice();
    speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', pickVoice);
  }

  const Speech = {
    supported: () => 'speechSynthesis' in window,
    hasChineseVoice: () => !!(voice || pickVoice()),
    voiceName: () => (voice || pickVoice() || {}).name || '',
    speak(text, rate) {
      if (!('speechSynthesis' in window) || !text) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = rate || 0.85;
      const v = voice || pickVoice();
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    },
    recognitionSupported: () => !!(window.SpeechRecognition || window.webkitSpeechRecognition)
  };

  window.Speech = Speech;
})();
