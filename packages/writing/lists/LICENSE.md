# Where the word lists come from

- `nl.txt`, `de.txt`, `fr.txt`, `es.txt`, `it.txt` and `src/common-words.ts` are made from [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave, which counts the words in [OpenSubtitles 2018](http://opus.nlpl.eu/OpenSubtitles2018.php). They are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), so these files are under that license too. We left out words used fewer than five times and packed the rest.
- `en.txt` is Polemic's English list (`apps/polemic/src-tauri/assets/words-en.txt`, from [dwyl/english-words](https://github.com/dwyl/english-words), in the public domain under the Unlicense), packed, with the words FrequencyWords counts most often first. The words FrequencyWords counts a thousand times or more, and our own `scripts/words-en-extra.txt`, are added.

`node scripts/lists.mjs` makes them.
