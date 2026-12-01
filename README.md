# Mandarin Practice

A small, offline-friendly web app for practising your weekly Mandarin vocabulary. It runs in any modern browser (Chrome, Edge or Safari) on a computer or phone. Nothing needs to be installed.

## Games

### Matching
- Each round has **10 Mandarin words** and **15 English meanings**. Five of the English meanings are **decoys**: meanings of words that *sound* or *look* like your words (马 mǎ "horse" vs 妈 mā "mother", 买 "buy" vs 卖 "sell", 水 vs 冰).
- Choose how the Mandarin is shown: 🔊 audio, pinyin, 汉字, or any mix.
- Or choose **🔊 Sound ↔ 汉字**: hear each word and drag it onto its characters (no English). There are 15 sets of characters, 5 of them decoys that look or sound similar. A decoy is never pronounced exactly like one of your words, because then you couldn't tell them apart by ear.
- Drag a Mandarin card onto its English meaning, or drag English onto Mandarin. A correct match turns both cards **green** until the round ends. A wrong match flashes **red** for 2 seconds.

**How repetition works** (tracked separately for Mandarin ↔ English and Sound ↔ 汉字. A word can be mastered in one and still be in practice in the other.)
- Your newest upload is your main practice list. Each round has 9 of those words plus 1 older review word.
- Any wrong drop counts as a miss. A missed word comes back in 2 later rounds, usually with a round's gap in between.
- A word is **mastered** after you match it correctly in 3 rounds in a row. A mastered word that you then miss in 3 rounds in a row goes back into practice.

## Uploading vocabulary
Go to **Vocabulary → Choose file**. You can use CSV or Excel (`.xlsx`) with three columns:

| 汉字 | pinyin | English |
|---|---|---|
| 你好 | ni3 hao3 | hello |
| 谢谢 | xièxie | thank you |

- Pinyin can use tone numbers or tone marks. If you leave it blank, it's filled in from the dictionary.
- A header row is optional. See [`sample-vocab.csv`](sample-vocab.csv).
- **Short lists work too.** Upload or paste just 汉字 or just pinyin, one word per line, and the app fills in the rest from the dictionary:
  - **汉字 only:** the pinyin and English are looked up.
  - **Pinyin only (tones optional):** the app picks the most common word with that sound. A "could also be" drop-down lets you choose another, which is handy for single syllables like `shi4`.
  - **Check before saving:** filled-in cells are highlighted yellow, and every cell can be edited in the preview. The dictionary's English isn't always the meaning your class uses (太 comes up as "highest" rather than "too").
- When saving a CSV from Excel, choose **CSV UTF-8**, or just upload the `.xlsx` file.

## Phone and computer
Your words and progress are saved in each browser separately. To move them between devices, use **Vocabulary → Export progress**, then **Import progress** on the other device.

## Optional AI decoys
Decoys come from the built-in dictionary. If a word has too few look-alikes or sound-alikes, you can add an Anthropic API key in **Settings**, and the app will ask Claude for extra decoys (once per word). The key is stored only in your browser.

## Development
- Plain HTML, CSS and JavaScript, with no build step. Open `index.html` directly, or host it as static files (for example on GitHub Pages).
- To rebuild the dictionary, run `powershell -ExecutionPolicy Bypass -File tools\build-dict.ps1`. This regenerates `data/cedict.js`.

## Credits
- Dictionary: [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cedict), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). `data/cedict.js` is a derived, filtered version and is shared under the same license.
- Excel reading: [SheetJS](https://sheetjs.com) Community Edition (Apache 2.0).
