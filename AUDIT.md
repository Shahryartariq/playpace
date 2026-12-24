# Playpace audit, 24 December 2026

This audit was made on commit `23fd9b6`. Line numbers refer to that commit.

"Seen" means the problem was reproduced in the running app or by a script. "Code" means it was found by reading the source.

## What the product is

Playpace tells people how long a YouTube playlist takes at any speed. It is free, needs no account, and works in 12 languages, two of them right to left.

- **Stack:** Next.js 16 (App Router), React 19, TypeScript, hand-written CSS, YouTube Data API v3 and the Vercel Runtime Cache. There is no database and no sign-in, so the schema, query and auth parts of the audit don't apply.
- **Run it:** `npm ci`, then `PLAYPACE_SAMPLE_DATA=1 npm run dev`.
- **Check it:** `npm run check`, `npm run build` and `npm run test:e2e`.

### Flows

1. Paste one or more links (playlist, channel, handle, video, Shorts, Music) and calculate.
2. Try an example, reopen a recent list, or cancel while loading.
3. Limit the result to a range, to "from video N", or with "Start here".
4. Pick a preset speed, type a custom one, or take one from the table or from "How much time do you have?".
5. Tick videos as watched, hide them, search, and show more rows.
6. Plan by time per day or by deadline, and export the plan to a calendar.
7. Share by link, by network or as a summary, and download a CSV.
8. Reopen a shared link, refresh, go Back, or switch language with a result open.
9. Speed calculator: type a length or read it from a video link. Playlist links go to flow 1.
10. Theme, privacy page, 404, and preview images for shared links.

Nothing is stubbed: there are no TODOs, dead buttons, empty handlers or mock data outside the documented sample mode.

## Baseline

| Check | Result |
| --- | --- |
| `npm ci`, lint, types, production build | pass |
| Unit tests | 123 of 123 pass |
| Browser tests | 106 pass, 3 fail, 1 skipped (see T-1 and T-2) |
| `npm audit` | 7 moderate, all in development tools |

## Findings

### Broken flows

| ID | Severity | Where | What is wrong | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| F-1 | High | `src/lib/youtube/parse-input.ts:91` | Seen. A link with a broken `%` code throws, so the button does nothing and shows no message. The speed page does the same. | Treat it as an unknown link | Open |
| F-2 | High | `src/components/calculator/Calculator.tsx:251` | Seen. Going Back from the speed page shows an empty calculator, although the address still holds the result. | Follow the address when it changes | Open |
| F-3 | Medium | `src/components/calculator/Calculator.tsx:251` | Seen. Clicking the logo changes the address to the home page but leaves the old result on screen. | Same as F-2 | Open |
| F-4 | High | `src/components/calculator/Calculator.tsx:251` | Seen. Clicking the logo while a shared link loads leaves "Calculating…" on screen forever. | Same as F-2 | Open |
| F-5 | High | `src/components/calculator/Calculator.tsx:572` | Seen. "Start here" on one list carries over to the next list, which then counts from the wrong video. | Reset a start picked from a row when the lists change | Open |
| F-6 | Medium | `src/components/calculator/Calculator.tsx:327` | Seen. A recent list shows the time of the whole list, but opening it keeps the old range. | Open it whole | Open |
| F-7 | Medium | `src/components/calculator/Calculator.tsx:200` | Seen. A failed lookup removes the result that was on screen, while the address still points at it. | Keep the last result under the error | Open |
| F-8 | High | `src/components/calculator/Planner.tsx:86`, `src/lib/calc.ts:228` | Seen. "Watch 1h 57m a day to finish by 30 December" gives a plan that ends on 31 December. The deadline never changes the plan or the calendar file. | Find the smallest daily time whose real plan meets the date, and add a button that uses it | Open |
| F-9 | High | `src/components/calculator/Results.tsx:109`, `ShareExport.tsx:50` | Seen. Once videos are ticked as watched, the time left is labelled "Total length" and shared as the playlist's length. | Label it "Time left", and share the full length | Open |
| F-10 | Medium | `src/components/calculator/VideoList.tsx:197` | Seen. Hiding watched videos when all are watched says `No titles match “”`. | Say that everything is watched | Open |
| F-11 | Low | `src/components/calculator/Calculator.tsx:299` | Seen. After "Use 1.95×", or 4× from the table, no speed is shown as selected in the form. | Put it in the custom box | Open |
| F-12 | Medium | `src/components/SpeedConverter.tsx:41`, `parse-input.ts:92` | Seen. A video opened from a Mix or Watch Later is refused, although the link names the video. | Use the video on the speed page | Open |
| F-13 | Low | `src/components/SpeedConverter.tsx:49` | Seen. `&index=30` is lost when a playlist link is sent on to the calculator. | Carry it over | Open |
| F-14 | Medium | `src/components/SpeedConverter.tsx:66` | Code. Every failure says "Check the link", including being offline or out of quota. | Show the real reason | Open |
| F-15 | Medium | `src/lib/youtube/parse-input.ts:6` | Seen. Handles in Hindi and other scripts with combining marks are refused by the page and the API. | Allow marks and the middle dot | Open |
| F-16 | Medium | `src/app/api/og/route.tsx:98`, `src/lib/share.ts:49` | Code. The preview image adds up only the first 3 of up to 10 lists, and shows a part total when one fails. A list repeated in the address counts twice. | Show numbers only when every list loaded; remove repeats | Open |
| F-17 | Low | `src/lib/calc.ts:165` | Seen. Rounding can add an almost empty extra day (28 of 20,000 random plans). | Work with a small tolerance | Open |
| F-18 | Medium | `src/lib/calc.ts:141`, `Planner.tsx:81` | Seen. Plans stop after 3,650 days but still say "You finish on…". Deadlines more than ten years away are wrong. | Say the plan is longer than ten years; count days with arithmetic | Open |
| F-19 | Low | `src/components/SpeedConverter.tsx:172` | Code. Speeds below 1× show "–" on the speed page, but the extra time in the calculator. | Show the extra time | Open |

### Privacy, security and robustness

| ID | Severity | Where | What is wrong | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| S-1 | High | `src/app/[locale]/layout.tsx:76` | Seen. With Google Analytics on, the full address goes to Google, including `?q=` with the lists a person looked up. The README promises the opposite. | Remove the calculation from the address and the referrer before anything is sent | Open |
| S-2 | High | `src/components/calculator/Calculator.tsx:34` | Seen. If the results code can't load (offline, or just after a deploy), the whole page turns into an English error page. | Retry, keep the form usable, and add error pages in every language | Open |
| S-3 | Medium | `src/lib/storage.ts:21` | Seen. When browser storage is full, new "watched" ticks are lost. Clearing storage in another tab is ignored. | Prefer the copy in memory after a failed write; listen for a full clear | Open |
| S-4 | Medium | `src/lib/youtube/client.ts:96` | Code. Requests to YouTube have no time limit, so one that hangs holds the visitor for up to 120 seconds. | Give up after 10 seconds and retry once | Open |
| S-5 | Low | `src/lib/youtube/client.ts:127` | Code. A short rate limit from YouTube is reported as "today's allowance is used up". | Report it as a temporary problem | Open |
| S-6 | Medium | `src/lib/server/rate-limit.ts:56` | Code. Shortened IPv6 addresses aren't grouped by network, so one person can get many allowances. | Expand the address first | Open |
| S-7 | Low | `src/lib/site.ts:8` | Code. A mistyped `SITE_URL` breaks every page. | Ignore an invalid value | Open |
| S-8 | Low | `next.config.ts:12` | Seen. An obsolete policy name logs a console warning on every page. | Remove it | Open |
| S-9 | Low | `package-lock.json` | Seen. 7 moderate advisories in development tools. | Update within the allowed ranges | Open |
| S-10 | Low | `src/lib/exporters.ts:141` | Code. File names made from Hindi, Japanese and Korean titles are mangled. | Remove accents from Latin letters only | Open |

### Layout and accessibility

| ID | Severity | Where | What is wrong | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| U-1 | High | `src/app/globals.css:347` | Seen. Every page scrolls sideways on a 375 px phone in Spanish, Portuguese, French, German, Russian and Indonesian, because the header is too wide. | Let the header fit | Open |
| U-2 | Medium | `src/app/globals.css:916` | Seen. A recent list with a long name pushes the page wider than a phone, in every language. | Shorten the name | Open |
| U-3 | Medium | `src/app/globals.css` | Seen. The privacy page, the German speed page heading and the German list cards overflow narrow phones. | Let long words break | Open |
| U-4 | Medium | `src/app/globals.css:1456` | Seen. On phones "Start here" squeezes video titles down to a few letters. | Put it under the title | Open |
| U-5 | Low | `src/app/globals.css:1403` | Seen. "Clear watched" drops to a row of its own. | Keep it on the row | Open |
| U-6 | Low | `src/app/globals.css:946` | Seen. In Urdu and Arabic, English titles sit on the opposite side from the channel name. One list card fills only part of the row. | Align both to the start; let one card fill the row | Open |
| U-7 | Medium | `src/components/SiteHeader.tsx:26` | Seen. The language menu doesn't close with Escape or a click elsewhere. | Close it | Open |
| U-8 | Medium | `src/components/calculator/VideoList.tsx:186` | Seen. Keyboard focus is lost after "Start here", and all of those buttons have the same name for screen readers. | Keep the button in place; describe it with the title | Open |
| U-9 | Low | `src/components/TimeFit.tsx:35` | Seen. Heading levels are out of order in the results. | Use the right level on each page | Open |
| U-10 | Low | `src/components/calculator/Calculator.tsx:383` | Code. The links box isn't connected to its error message. | Connect them | Open |
| U-11 | Low | `src/app/globals.css:1566` | Code. Rows outside the range are faded to half strength, which is hard to read. | Use a readable muted colour | Open |

### Performance and data structures

| ID | Severity | Where | What is wrong | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| P-1 | Medium | `src/components/calculator/Calculator.tsx:553` | Seen. Typing in the links box redraws every result. With 1,200 videos on a slowed-down processor, a key press takes 72 ms (352 ms at worst). | Skip results that didn't change | Open |
| P-2 | Medium | `src/lib/format.ts:38` | Code. A new number formatter is built for every number on screen. | Reuse one per language | Open |
| P-3 | Low | `src/components/calculator/VideoList.tsx:60` | Code. Four passes over the whole list on every redraw, up to 5,000 videos each. | One pass, only when the list changes | Open |

### Tests, documents and unused code

| ID | Severity | Where | What is wrong | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| T-1 | Medium | `tests/e2e` | Seen. Browser tests load real thumbnails from YouTube and fail when it is slow. | Serve a stand-in image | Open |
| T-2 | Medium | `tests/e2e/calculator.spec.ts:300` | Seen. A layout test measures two boxes at different moments while the page scrolls. | Measure both at once | Open |
| T-3 | Low | `README.md:84` | Code. Test counts are old and two settings are missing from the table. | Update | Open |
| T-4 | Low | `src/i18n` | Code. Texts that nothing uses. | Remove them in every language | Open |

## Missing features

**Necessary**

- N-1: a deadline that changes the plan and the calendar file (part of F-8).
- N-2: a readable error page in every language (part of S-2).

**Recommended**

- R-1: sort the video list by length. Small.
- R-2: download only the selected range as CSV. Small.
- R-3: work offline as an installed app. Large, so a proposal only.
