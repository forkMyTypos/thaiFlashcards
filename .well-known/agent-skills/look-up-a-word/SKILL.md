---
name: look-up-a-word
description: Look up a word in an inaflash language course: its spelling, romanization, meaning, tone, example sentences and recordings.
---

# Look up a word

The inaflash language courses are static sites. Everything below is a public
GET with no key.

Sites:
- Thai: https://thai.inaflash.cards

1. Fetch the whole word list once (several MB) and search it locally:
- https://thai.inaflash.cards/data/th/cards.json
2. Match the term against `word` (the language's own script), `romanization`
   and `meanings` (English, comma separated). Prefer an exact match; `rank` is
   frequency (lower is more common).
3. Report `word`, `romanization`, `meanings`, `part_of_speech`, `tone`, and
   one of `sentences` with its `translation`. `audio` holds recordings.

If the list is too big for you, use search.json instead, as below.

## With search.json (every site)

1. Fetch `https://<site>/search.json`. `lessons[]` has `folder`, `title`, and
   `words`: every word of the lesson as one lower-case string.
2. Find lessons whose `words` contain the term.
3. Fetch `https://<site>/<folder>/words.json` and pick the word: `th` is the
   word in the language's own script (the key is `th` on every site), `rom`
   the romanization, `en` the meaning, `sents` example sentences, `audio` a
   recording.
4. Link the reader to the lesson page: `https://<site>/<folder>/`.
