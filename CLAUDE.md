@AGENTS.md

# Playpace

YouTube playlist length calculator: total time at any speed, with daily watch plans. 12 languages. Live: https://getplaypace.vercel.app

## Stack

Next.js 16 (App Router), React 19, TypeScript, YouTube Data API, Vitest, Playwright.

Package manager: npm. Node.js: >=20.9 (see `package.json`).

## Commands

- `npm run dev`: start the dev server
- `npm run build`: production build
- `npm run lint`: lint
- `npm run typecheck`: type-check
- `npm test`: unit tests
- `npm run test:e2e`: browser tests (Playwright)
- `npm run check`: run all checks

Other scripts are in `package.json`.

## Rules

- Never commit to `main`. Work on a branch and open a pull request.
- Before opening a pull request, run `npm run check`. CI runs on every pull request.
- Write commit messages and pull request titles as one plain sentence that says what changed.
- Never commit secrets or `.env` files. A new environment variable also goes in `.env.example`, with no real value.
- Request middleware lives in `src/proxy.ts` (the Next.js 16 name for `middleware.ts`). Do not add a `middleware.ts`.
- User-facing text lives in `src/i18n`. Add new text there for every language; do not hard-code English in components.
- When behaviour or setup changes, update `README.md` in the same pull request.
