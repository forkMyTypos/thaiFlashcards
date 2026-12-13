---
name: read-a-page-as-markdown
description: Read any page of an inaflash site as markdown instead of HTML.
---

# Read a page as markdown

Sites:
- Thai: https://thai.inaflash.cards

- Request the page with the header `Accept: text/markdown`. The answer is the
  page's text as markdown (`Content-Type: text/markdown`), with
  `x-markdown-tokens` giving its rough size.
- Or fetch the markdown file directly: `index.md` beside the page's
  `index.html` (`https://<site>/<folder>/index.md`).
- `https://<site>/llms.txt` is a short map of a language site;
  `https://<site>/sitemap.xml` lists every page.
