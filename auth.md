# inaflash auth.md

This file is for AI agents and other automated clients of the inaflash
language-learning sites.

## Audience

Any agent, acting for anyone. There are no users to act on behalf of: the
sites have no accounts.

## Registration

None. There is no registration endpoint, no sign-up, and nothing to provision.

## Methods

- `anonymous`: plain HTTPS `GET` with no credential. This is the only method,
  and it reaches everything.

## Credentials

None are issued and none are accepted. Do not send an `Authorization` header;
it is ignored. Every resource is public and read-only, and every JSON file
allows cross-origin requests.

## What you can read

- https://thai.inaflash.cards/ (Thai)

- API description (OpenAPI 3.1): https://thai.inaflash.cards/openapi.json
- API catalog: https://thai.inaflash.cards/.well-known/api-catalog
- Agent skills: https://thai.inaflash.cards/.well-known/agent-skills/index.json
- For people: https://thai.inaflash.cards/developers/
- Any page as markdown: send `Accept: text/markdown`.

## Limits

The sites are static files behind a CDN. Fetch a big file (cards.json) once
and work from your copy rather than asking again per word.
