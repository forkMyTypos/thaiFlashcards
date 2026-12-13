---
name: get-a-lesson
description: Get one lesson of an inaflash language course: its title, its words with meanings and recordings, and the address of its page.
---

# Get a lesson

Sites:
- Thai: https://thai.inaflash.cards

1. Fetch `https://<site>/search.json`. Each entry of `lessons` has `n` (the
   lesson's number), `title`, `cat` (its category) and `folder`.
2. Choose the lesson by number or title.
3. Fetch `https://<site>/<folder>/words.json` for its words: `th` (the word in
   the language's script), `rom`, `en`, `pos`, `tone`, `audio`, `img` and up to
   four `sents`.
4. The lesson's page, to send a person to, is `https://<site>/<folder>/`.
   The flashcard deck is `https://<site>/decks/<folder>.json`.

All public, read-only, no key.
