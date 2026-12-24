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
| F-1 | High | `src/lib/youtube/parse-input.ts:91` | Seen. A link with a broken `%` code throws, so the button does nothing and shows no message. The speed page does the same. | Treat it as an unknown link | Fixed |
| F-2 | High | `src/components/calculator/Calculator.tsx:251` | Seen. Going Back from the speed page shows an empty calculator, although the address still holds the result. | Follow the address when it changes | Fixed |
| F-3 | Medium | `src/components/calculator/Calculator.tsx:251` | Seen. Clicking the logo changes the address to the home page but leaves the old result on screen. | Same as F-2 | Fixed |
| F-4 | High | `src/components/calculator/Calculator.tsx:251` | Seen. Clicking the logo while a shared link loads leaves "Calculating…" on screen forever. | Same as F-2 | Fixed |
| F-5 | High | `src/components/calculator/Calculator.tsx:572` | Seen. "Start here" on one list carries over to the next list, which then counts from the wrong video. | Reset a start picked from a row when the lists change | Fixed |
| F-6 | Medium | `src/components/calculator/Calculator.tsx:327` | Seen. A recent list shows the time of the whole list, but opening it keeps the old range. | Open it whole | Fixed |
| F-7 | Medium | `src/components/calculator/Calculator.tsx:200` | Seen. A failed lookup removes the result that was on screen, while the address still points at it. | Keep the last result under the error | Fixed |
| F-8 | High | `src/components/calculator/Planner.tsx:86`, `src/lib/calc.ts:228` | Seen. "Watch 1h 57m a day to finish by 30 December" gives a plan that ends on 31 December. The deadline never changes the plan or the calendar file. | Find the smallest daily time whose real plan meets the date, and add a button that uses it | Fixed |
| F-9 | High | `src/components/calculator/Results.tsx:109`, `ShareExport.tsx:50` | Seen. Once videos are ticked as watched, the time left is labelled "Total length" and shared as the playlist's length. | Label it "Time left", and share the full length | Fixed |
| F-10 | Medium | `src/components/calculator/VideoList.tsx:197` | Seen. Hiding watched videos when all are watched says `No titles match “”`. | Say that everything is watched | Fixed |
| F-11 | Low | `src/components/calculator/Calculator.tsx:299` | Seen. After "Use 1.95×", or 4× from the table, no speed is shown as selected in the form. | Put it in the custom box | Fixed |
| F-12 | Medium | `src/components/SpeedConverter.tsx:41`, `parse-input.ts:92` | Seen. A video opened from a Mix or Watch Later is refused, although the link names the video. | Use the video on the speed page | Fixed |
| F-13 | Low | `src/components/SpeedConverter.tsx:49` | Seen. `&index=30` is lost when a playlist link is sent on to the calculator. | Carry it over | Fixed |
| F-14 | Medium | `src/components/SpeedConverter.tsx:66` | Code. Every failure says "Check the link", including being offline or out of quota. | Show the real reason | Fixed |
| F-15 | Medium | `src/lib/youtube/parse-input.ts:6` | Seen. Handles in Hindi and other scripts with combining marks are refused by the page and the API. | Allow marks and the middle dot | Fixed |
| F-16 | Medium | `src/app/api/og/route.tsx:98`, `src/lib/share.ts:49` | Code. The preview image adds up only the first 3 of up to 10 lists, and shows a part total when one fails. A list repeated in the address counts twice. | Show numbers only when every list loaded; remove repeats | Fixed |
| F-17 | Low | `src/lib/calc.ts:165` | Seen. Rounding can add an almost empty extra day (28 of 20,000 random plans). | Work with a small tolerance | Fixed |
| F-18 | Medium | `src/lib/calc.ts:141`, `Planner.tsx:81` | Seen. Plans stop after 3,650 days but still say "You finish on…". Deadlines more than ten years away are wrong. | Say the plan is longer than ten years; count days with arithmetic | Fixed |
| F-19 | Low | `src/components/SpeedConverter.tsx:172` | Code. Speeds below 1× show "–" on the speed page, but the extra time in the calculator. | Show the extra time | Fixed |

### Privacy, security and robustness

| ID | Severity | Where | What is wrong | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| S-1 | High | `src/app/[locale]/layout.tsx:76` | Seen. With Google Analytics on, the full address goes to Google, including `?q=` with the lists a person looked up. The README promises the opposite. | Remove the calculation from the address and the referrer before anything is sent | Fixed |
| S-2 | High | `src/components/calculator/Calculator.tsx:34` | Seen. If the results code can't load (offline, or just after a deploy), the whole page turns into an English error page. | Retry, keep the form usable, and add error pages in every language | Fixed |
| S-3 | Medium | `src/lib/storage.ts:21` | Seen. When browser storage is full, new "watched" ticks are lost. Clearing storage in another tab is ignored. | Prefer the copy in memory after a failed write; listen for a full clear | Fixed |
| S-4 | Medium | `src/lib/youtube/client.ts:96` | Code. Requests to YouTube have no time limit, so one that hangs holds the visitor for up to 120 seconds. | Give up after 10 seconds and retry once | Fixed |
| S-5 | Low | `src/lib/youtube/client.ts:127` | Code. A short rate limit from YouTube is reported as "today's allowance is used up". | Report it as a temporary problem | Fixed |
| S-6 | Medium | `src/lib/server/rate-limit.ts:56` | Code. Shortened IPv6 addresses aren't grouped by network, so one person can get many allowances. | Expand the address first | Fixed |
| S-7 | Low | `src/lib/site.ts:8` | Code. A mistyped `SITE_URL` breaks every page. | Ignore an invalid value | Fixed |
| S-8 | Low | `next.config.ts:12` | Seen. An obsolete policy name logs a console warning on every page. | Remove it | Fixed |
| S-9 | Low | `package-lock.json` | Seen. 7 moderate advisories in development tools. | Update within the allowed ranges | Fixed |
| S-10 | Low | `src/lib/exporters.ts:141` | Code. File names made from Hindi, Japanese and Korean titles are mangled. | Remove accents from Latin letters only | Fixed |

### Layout and accessibility

| ID | Severity | Where | What is wrong | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| U-1 | High | `src/app/globals.css:347` | Seen. Every page scrolls sideways on a 375 px phone in Spanish, Portuguese, French, German, Russian and Indonesian, because the header is too wide. | Let the header fit | Fixed |
| U-2 | Medium | `src/app/globals.css:916` | Seen. A recent list with a long name pushes the page wider than a phone, in every language. | Shorten the name | Fixed |
| U-3 | Medium | `src/app/globals.css` | Seen. The privacy page, the German speed page heading and the German list cards overflow narrow phones. | Let long words break | Fixed |
| U-4 | Medium | `src/app/globals.css:1456` | Seen. On phones "Start here" squeezes video titles down to a few letters. | Put it under the title | Fixed |
| U-5 | Low | `src/app/globals.css:1403` | Seen. "Clear watched" drops to a row of its own. | Keep it on the row | Fixed |
| U-6 | Low | `src/app/globals.css:946` | Seen. In Urdu and Arabic, English titles sit on the opposite side from the channel name. One list card fills only part of the row. | Align both to the start; let one card fill the row | Fixed |
| U-7 | Medium | `src/components/SiteHeader.tsx:26` | Seen. The language menu doesn't close with Escape or a click elsewhere. | Close it | Fixed |
| U-8 | Medium | `src/components/calculator/VideoList.tsx:186` | Seen. Keyboard focus is lost after "Start here", and all of those buttons have the same name for screen readers. | Keep the button in place; describe it with the title | Fixed |
| U-9 | Low | `src/components/TimeFit.tsx:35` | Seen. Heading levels are out of order in the results. | Use the right level on each page | Fixed |
| U-10 | Low | `src/components/calculator/Calculator.tsx:383` | Code. The links box isn't connected to its error message. | Connect them | Fixed |
| U-11 | Low | `src/app/globals.css:1566` | Code. Rows outside the range are faded to half strength, which is hard to read. | Use a readable muted colour | Fixed |
| U-12 | Low | `src/app/globals.css:1318` | Seen while fixing. On 320 px phones the plan cut Russian and German words in half, and so did the German speed page heading. | Give that column enough room; say where the heading may break | Fixed |
| U-13 | Low | `src/components/calculator/useFormat.ts:31` | Seen while fixing. Russian dates end in "г.", so the plan's sentence ended in two full stops. | Drop the extra one | Fixed |

### Performance and data structures

| ID | Severity | Where | What is wrong | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| P-1 | Medium | `src/components/calculator/Calculator.tsx:553` | Seen. Typing in the links box redraws every result. With 1,200 videos on a slowed-down processor, a key press takes 72 ms (352 ms at worst). | Skip results that didn't change | Fixed |
| P-2 | Medium | `src/lib/format.ts:38` | Code. A new number formatter is built for every number on screen. | Reuse one per language | Fixed |
| P-3 | Low | `src/components/calculator/VideoList.tsx:60` | Code. Four passes over the whole list on every redraw, up to 5,000 videos each. | One pass, only when the list changes | Fixed |

### Tests, documents and unused code

| ID | Severity | Where | What is wrong | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| T-1 | Medium | `tests/e2e` | Seen. Browser tests load real thumbnails from YouTube and fail when it is slow. | Serve a stand-in image | Fixed |
| T-2 | Medium | `tests/e2e/calculator.spec.ts:300` | Seen. A layout test measures two boxes at different moments while the page scrolls. | Measure both at once | Fixed |
| T-3 | Low | `README.md:84` | Code. Test counts are old and two settings are missing from the table. | Update | Fixed |
| T-4 | Low | `src/i18n` | Code. Texts that nothing uses. | Remove them in every language | Fixed |
| T-5 | Medium | `playwright.config.ts:35` | Seen while fixing. With a real Analytics ID in a local `.env`, every browser test run on that computer was counted as visits to the site. | Turn Analytics off in tests | Fixed |

## Missing features

**Necessary**

- N-1: a deadline that changes the plan and the calendar file (part of F-8). **Added.**
- N-2: a readable error page in every language (part of S-2). **Added.**

**Recommended**

- R-1: sort the video list by length. Small. **Added.**
- R-2: download only the selected range as CSV. Small. **Deferred:** it would change what the present download does, so it needs a choice of two buttons and a decision.
- R-3: work offline as an installed app. Large, so a proposal only. It needs a service worker that keeps the page, fonts and recent results, a rule for when saved results are too old, and tests in 12 languages. About three to five days of work for one developer. A new lookup would still need a connection.

## Results

Speed was measured on the old and new builds in turn, on the same busy computer. It counts the processor time the page itself used, which other programs affect least. Each number is the median of five runs.

| Check | Before | After |
| --- | --- | --- |
| Unit and API tests | 123 | 190 |
| Browser tests | 106 pass, 3 fail, 1 skipped | 189 pass, 15 skipped (phone-only tests on desktop and the reverse) |
| `npm audit` | 7 moderate | 0 |
| Typing 10 letters in the links box, 1,200 videos on screen | 261 ms | 65 ms |
| Typing 9 letters in the search box, 1,200 videos | 370 ms | 172 ms |
| Ticking 5 videos, 1,200 videos | 570 ms | 509 ms |
| Loading the home page | 191 ms | 215 ms |
| Loading a shared result | 368 ms | 413 ms |
| Scripts and styles on the home page, compressed | 197 KB | 203 KB |
| Lighthouse on mobile: accessibility, best practices, SEO | 100, 100, 100 | 100, 100, 100 |

Loading costs slightly more because the page does more: the error page, the plan that meets a deadline, sorting and the Analytics filter add 6 KB. The loading times of the two builds overlap from run to run.

**Not verified:** Lighthouse's performance score. It ranged from 66 to 100 across runs, on both builds, and several runs gave no score because other programs kept the processor at 100%. Measure it on the live site after release.
