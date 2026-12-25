import { test as base, expect, type Page } from '@playwright/test';

export { expect };

/** 1×1 grey PNG. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGO4DwAA7wDu5vm3jAAAAABJRU5ErkJggg==', 'base64');

/**
 * Every test gets stand-in thumbnails. The real ones come from YouTube, so a slow answer there used to
 * hold back the page's load event and time tests out.
 */
export const test = base.extend<{ thumbnails: void }>({
  thumbnails: [
    async ({ context }, use) => {
      await context.route('https://i.ytimg.com/**', (route) => route.fulfill({ contentType: 'image/png', body: PIXEL }));
      await use();
    },
    { auto: true },
  ],
});

export const COURSE = 'https://www.youtube.com/playlist?list=PLplaypaceSampleCourse01';
export const MUSIC = 'https://www.youtube.com/playlist?list=PLplaypaceSampleMusic001';
export const LONG = 'https://www.youtube.com/playlist?list=PLplaypaceSampleLong0001';
export const VIDEO = 'https://www.youtube.com/watch?v=PPsample001';

/** Pastes links into the box and runs the calculation. */
export async function calculate(page: Page, links: string) {
  await page.getByLabel('YouTube links').fill(links);
  await page.getByRole('button', { name: 'Calculate length' }).click();
  await expect(page.locator('.summary')).toBeVisible();
}

/** Collects console errors and CSP violations so a test can assert there were none. */
export function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(msg.text());
  });
  page.on('pageerror', (err) => problems.push(err.message));
  return problems;
}
