---
name: playpace-change
description: How to change and test Playpace safely. Use this whenever you add, fix or restyle anything on the site, including a button, a sentence, a translation, a share link, the API routes or the browser tests, even if the task looks like a one-line edit.
---

# Changing Playpace

`CLAUDE.md` has the commands and the pull request rules. This covers what is easy to get wrong.

## Text

Every sentence a visitor sees exists in 12 languages. Add the key to `src/i18n/types.ts` first: the type check then lists each dictionary that still needs it. Translate it properly in all of them, because a unit test compares placeholders and an English leftover ships to readers of that language. Texts for broken pages live in `src/i18n/failed.ts`, since those pages can't ask the server for a dictionary.

Write plainly and briefly. Longer languages (German, Russian, Spanish) are where phone layouts break, so check them at 320 px as well as English. Urdu and Arabic run right to left: use logical CSS properties (`margin-inline-start`, not `margin-left`).

## Things that look harmless and aren't

- **No video titles in SVG `<title>` elements.** Hundreds of them make Malwarebytes Browser Guard block the whole site as a scam. Show one label outside the SVG instead, as `Timeline.tsx` does.
- **Inline styles and scripts** are blocked by the Content Security Policy unless they carry the request's nonce. Styles set by React in the browser are fine; the same `style` in server-rendered HTML is not.
- **The page address holds what a person looked up.** Anything that sends addresses elsewhere must go through `src/lib/analytics.ts`, which removes it. The README promises this.
- **YouTube quota is shared by everyone.** A new way to reach YouTube has to go through `loadList` and be charged with `chargeUnits`.
- **`typescript` stays at version 6** for ESLint; `tsc` comes from `@typescript/native`.

## Tests

For a bug, write the failing test first. Pure logic goes in `tests/unit`, API routes in `tests/integration`, and anything a visitor does in `tests/e2e`.

Browser tests import `test` and `expect` from `./helpers`, not from Playwright, so that thumbnails come from a stand-in and no test depends on YouTube. Sample lists (`PLplaypaceSampleCourse01` and others) are in `src/lib/youtube/sample.ts`.

To run them with an installed Chrome, on a port nothing else uses:

```bash
PW_CHROME=1 E2E_PORT=3417 npm run test:e2e
```

A server already running on that port is reused, along with its old build, so pick a fresh one after changing code.
