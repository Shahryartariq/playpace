import type { Page } from '@playwright/test';
import { calculate, COURSE, expect, LONG, MUSIC, test, VIDEO, watchConsole } from './helpers';

const SHARED = '/?q=p%3APLplaypaceSampleCourse01';
const submit = (page: Page) => page.getByRole('button', { name: 'Calculate length' });
const alert = (page: Page) => page.locator('.calc-form .alert--error');
const row = (page: Page, n: number) => page.locator('.video-row').nth(n - 1);

test.describe('the address and the page stay in step', () => {
  test('Back from another page brings the result back', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    await page.locator('.site-header .brand').focus();
    await page.getByRole('link', { name: 'Video speed calculator' }).first().click();
    await expect(page.locator('.converter')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/q=p%3APLplaypaceSampleCourse01/);
    await expect(page.locator('.summary__time')).toHaveText('13h 36m 37s');
    await expect(page.getByLabel('YouTube links')).toHaveValue(COURSE);
  });

  test('the logo starts over', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    await expect(page).toHaveURL(/q=/);
    await page.locator('.site-header .brand').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.summary')).toHaveCount(0);
    await expect(page.getByLabel('YouTube links')).toHaveValue('');
    // The form still works, and Back returns to the result.
    await calculate(page, MUSIC);
    await expect(page.locator('.list-card__title')).toHaveText('Focus music mix');
  });

  test('the logo stops a shared link that is still loading', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/playlist*', async (route) => {
      await held;
      await route.abort().catch(() => {});
    });
    await page.goto(SHARED);
    await expect(page.getByRole('button', { name: 'Calculating…' })).toBeVisible();
    await page.locator('.site-header .brand').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(submit(page)).toBeEnabled();
    await expect(page.locator('.progress')).toHaveCount(0);
    release();
  });
});

test.describe('one list does not leak into the next', () => {
  test('"Start here" belongs to the list it was pressed on', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    await row(page, 18).getByRole('button', { name: 'Start here' }).click();
    await expect(page.locator('.summary__scope')).toContainText('From video 18 to the end');
    await calculate(page, MUSIC);
    await expect(page.locator('.list-card__title')).toHaveText('Focus music mix');
    await expect(page.locator('.summary__scope')).toHaveText('Whole list, 18 videos');
  });

  test('"Start here" survives running the same list again', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    await row(page, 18).getByRole('button', { name: 'Start here' }).click();
    await submit(page).click();
    await expect(submit(page)).toBeEnabled();
    await expect(page.locator('.summary__scope')).toContainText('From video 18 to the end');
  });

  test('a recent list opens whole, with the time it shows', async ({ page }) => {
    await page.goto('/');
    await calculate(page, MUSIC);
    const time = await page.locator('.recent__time').first().innerText();
    await row(page, 18).getByRole('button', { name: 'Start here' }).click();
    await expect(page.locator('.summary__scope')).toContainText('From video 18');
    await page.locator('.recent__item').first().click();
    await expect(page.locator('.summary__scope')).toHaveText('Whole list, 18 videos');
    await expect(page.locator('.recent__time').first()).toHaveText(time);
  });

  test('a mistake keeps the result that was there', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    for (const bad of ['hello', 'https://www.youtube.com/playlist?list=PLplaypaceNotFound00001']) {
      await page.getByLabel('YouTube links').fill(bad);
      await submit(page).click();
      await expect(alert(page)).toBeVisible();
      await expect(page.locator('.summary__time')).toHaveText('13h 36m 37s');
      await expect(page).toHaveURL(/q=p%3APLplaypaceSampleCourse01/);
    }
  });
});

test.describe('unhappy paths', () => {
  test('a link with a broken % code gets an answer', async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto('/');
    await page.getByLabel('YouTube links').fill('https://www.youtube.com/%E0%A4%A');
    await submit(page).click();
    await expect(alert(page)).toContainText('That doesn’t look like a YouTube link.');
    await expect(page.getByLabel('YouTube links')).toHaveAccessibleDescription(/That doesn’t look like a YouTube link/);
    await page.goto('/speed-calculator');
    await page.getByLabel('Paste a video link').fill('https://www.youtube.com/%E0%A4%A');
    await page.getByRole('button', { name: 'Get length' }).click();
    await expect(page.locator('.converter .alert--error')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('offline says so, and works again once the connection is back', async ({ page, context }) => {
    await page.goto('/');
    await context.setOffline(true);
    await page.getByLabel('YouTube links').fill(COURSE);
    await submit(page).click();
    await expect(alert(page)).toContainText('The connection dropped');
    await context.setOffline(false);
    await submit(page).click();
    await expect(page.locator('.summary__time')).toHaveText('13h 36m 37s');
  });

  test('results code that fails to load can be retried', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.route('**/_next/static/**', (route) => route.abort());
    await page.getByLabel('YouTube links').fill(COURSE);
    await submit(page).click();
    await expect(page.getByText('This part of the page couldn’t load.')).toBeVisible();
    await expect(page.getByLabel('YouTube links')).toBeVisible();
    await page.unroute('**/_next/static/**');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('.summary__time')).toHaveText('13h 36m 37s');
  });

  test('a slow answer can be cancelled, keeping the last result', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    await page.route('**/api/playlist*', () => {}); // never answers
    await page.getByLabel('YouTube links').fill(MUSIC);
    await submit(page).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(submit(page)).toBeEnabled();
    await expect(page.locator('.list-card__title')).toHaveText('Full-stack web development, complete course');
  });

  test('the last of several quick lookups wins', async ({ page }) => {
    await page.route('**/api/playlist*Course*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue().catch(() => {});
    });
    await page.goto('/');
    const box = page.getByLabel('YouTube links');
    await box.fill(COURSE);
    await box.press('Enter');
    await box.fill(MUSIC);
    await box.press('Enter');
    await expect(page.locator('.list-card__title')).toHaveText('Focus music mix');
    await page.waitForTimeout(900);
    await expect(page.locator('.list-card__title')).toHaveText('Focus music mix');
    await expect(page.locator('.recent__item')).toHaveCount(1);
  });

  test('one bad list out of two is named, and the other is counted', async ({ page }) => {
    await page.goto('/');
    await calculate(page, `${MUSIC}\nhttps://www.youtube.com/playlist?list=PLplaypaceNotFound00001`);
    await expect(page.locator('.summary__scope')).toHaveText('Whole list, 18 videos');
    await expect(page.locator('.summary__notes')).toContainText('PLplaypaceNotFound00001” couldn’t be read');
  });
});

test.describe('watched videos', () => {
  test('the time left is called that, and sharing gives the full length', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    await row(page, 1).getByRole('checkbox').check();
    await expect(page.locator('.summary__label')).toHaveText('Time left');
    const text = async () => {
      const href = await page.getByRole('link', { name: 'Share: WhatsApp' }).getAttribute('href');
      return new URL(href!).searchParams.get('text')!;
    };
    expect(await text()).toContain('is 13h 37m long');
    await page.getByText('Range', { exact: true }).click();
    await page.getByLabel('To video').fill('5');
    expect(await text()).toContain('complete course (Videos 1 to 5)” is ');
  });

  test('hiding them all says so', async ({ page }) => {
    await page.goto('/');
    await calculate(page, VIDEO);
    await row(page, 1).getByRole('checkbox').check();
    await page.getByLabel('Hide watched').check();
    await expect(page.locator('.videos .empty')).toHaveText('You’ve watched every video here.');
    await page.getByPlaceholder('Search titles').fill('zzz');
    await expect(page.locator('.videos .empty')).toHaveText('No titles match “zzz”.');
  });
});

test.describe('planner', () => {
  const planner = (page: Page) => page.locator('.planner');

  test('a deadline can be turned into a plan that meets it', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    await planner(page).getByLabel('Start on').fill('2027-01-04');
    await planner(page).getByLabel('Or finish by').fill('2027-01-10');
    const answer = await page.locator('.planner__answer--deadline').innerText();
    const time = /Watch (.+?) a day to finish by Sunday, January 10, 2027/.exec(answer)?.[1];
    expect(time).toBeTruthy();
    await planner(page).getByRole('button', { name: `Plan ${time} a day` }).click();
    await expect(page.locator('.planner__answer').first()).toContainText('That’s 7 days. You finish on Sunday, January 10, 2027.');
    await expect(planner(page).getByRole('button', { name: /^Plan / })).toHaveCount(0);
    await expect(page.locator('.plan-day')).toHaveCount(7);
  });

  test('a deadline that cannot be met says so', async ({ page }) => {
    await page.goto('/');
    await calculate(page, LONG);
    await planner(page).getByLabel('Start on').fill('2027-01-04');
    await planner(page).getByLabel('Or finish by').fill('2027-01-05');
    await expect(page.locator('.planner__answer--deadline')).toContainText('Even watching all day won’t be enough.');
    await planner(page).getByLabel('Or finish by').fill('2027-01-01');
    await expect(page.locator('.planner__answer--deadline')).toContainText('Pick a date after your start date.');
  });

  test('a plan of more than ten years is not shown as finished', async ({ page }) => {
    await page.goto('/');
    await calculate(page, LONG);
    await planner(page).getByLabel('Minutes a day').fill('1');
    await expect(page.locator('.planner__answer')).toHaveText(['At this pace it takes more than ten years. Choose more time per day.']);
    await expect(page.locator('.plan-day')).toHaveCount(0);
    await expect(planner(page).getByRole('button', { name: 'Add plan to calendar' })).toHaveCount(0);
  });
});

test('the form always shows the speed in use', async ({ page }) => {
  await page.goto('/');
  await calculate(page, COURSE);
  const custom = page.locator('.calc-form').getByLabel('Custom speed');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(custom).toHaveValue('4');
  await custom.fill('');
  await custom.blur();
  await expect(custom).toHaveValue('4');
  await page.getByRole('button', { name: '2×', exact: true }).click();
  await expect(custom).toHaveValue('');
  await expect(page.locator('.calc-form').getByRole('radio', { name: '2×', exact: true })).toBeChecked();
});

test('videos can be sorted by length', async ({ page }) => {
  await page.goto('/');
  await calculate(page, COURSE);
  const order = page.locator('.videos').getByLabel('Order');
  await order.selectOption({ label: 'Longest first' });
  await expect(row(page, 1).locator('.video-row__len')).toHaveText(/^4\d:\d\d$/);
  const seconds = async () =>
    (await page.locator('.video-row__len').allInnerTexts()).filter((t) => t.includes(':')).map((t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0));
  const longest = await seconds();
  expect(longest).toEqual([...longest].sort((a, b) => b - a));
  await order.selectOption({ label: 'Shortest first' });
  await expect.poll(async () => (await seconds())[0]).toBe(longest.at(-1));
  // Videos without a length stay at the end either way.
  await expect(page.locator('.video-row').last()).toHaveClass(/is-unavailable/);
  await order.selectOption({ label: 'List order' });
  await expect(row(page, 1).locator('.video-row__n')).toHaveText('1');
});

test.describe('speed calculator links', () => {
  const read = async (page: Page, link: string) => {
    await page.goto('/speed-calculator');
    await page.getByLabel('Paste a video link').fill(link);
    await page.getByRole('button', { name: 'Get length' }).click();
  };

  test('reads the video in a link opened from a Mix', async ({ page }) => {
    await read(page, 'https://www.youtube.com/watch?v=PPsample001&list=RDPPsample001&start_radio=1');
    await expect(page.locator('.converter__form').getByLabel('Minutes')).toHaveValue('20');
  });

  test('keeps the place in a playlist link', async ({ page }) => {
    await read(page, 'https://www.youtube.com/watch?v=PPsample001&list=PLplaypaceSampleCourse01&index=30');
    await expect(page).toHaveURL(/m=from&a=30/);
    await expect(page.locator('.summary__scope')).toContainText('From video 30 to the end');
  });

  test('gives the real reason when a lookup fails', async ({ page }) => {
    await page.route('**/api/playlist*', (route) =>
      route.fulfill({ status: 503, contentType: 'application/x-ndjson', body: '{"type":"error","code":"quota"}\n' }),
    );
    await read(page, VIDEO);
    await expect(page.locator('.converter .alert--error')).toContainText('today’s YouTube data allowance');
    await page.unroute('**/api/playlist*');
    await page.route('**/api/playlist*', (route) => route.abort());
    await page.getByRole('button', { name: 'Get length' }).click();
    await expect(page.locator('.converter .alert--error')).toContainText('The connection dropped');
    await read(page, 'https://www.youtube.com/playlist?list=WL');
    await expect(page.locator('.converter .alert--error')).toContainText('are private to your account');
  });

  test('shows the extra time below 1×', async ({ page }) => {
    await page.goto('/speed-calculator');
    await page.locator('.converter__form').getByLabel('Speed').fill('0.5');
    await expect(page.locator('.converter .is-current')).toContainText('+1h 00m 00s');
  });
});

test('a page that breaks says so in the page language and can be tried again', async ({ page }) => {
  await page.goto('/es/speed-calculator');
  await page.evaluate(() => {
    const real = Intl.DateTimeFormat;
    (window as unknown as { repair: () => void }).repair = () => void (Intl.DateTimeFormat = real);
    Intl.DateTimeFormat = function () {
      throw new Error('broken on purpose');
    } as unknown as typeof Intl.DateTimeFormat;
  });
  await page.locator('.brand').first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Algo salió mal' })).toBeVisible();
  await expect(page.locator('.site-header')).toBeVisible();
  await page.evaluate(() => (window as unknown as { repair: () => void }).repair());
  await page.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await expect(page.locator('#links')).toBeVisible();
});

test('test runs are never counted as visits', async ({ request }) => {
  const csp = (await request.get('/')).headers()['content-security-policy'];
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain('google');
});

test('typing in the links box does not redraw the results', async ({ page }) => {
  await page.goto('/');
  await calculate(page, COURSE);
  const changes = await page.evaluate(async () => {
    let count = 0;
    const observer = new MutationObserver((records) => (count += records.length));
    observer.observe(document.querySelector('.results')!, { subtree: true, childList: true, attributes: true, characterData: true });
    document.querySelector<HTMLTextAreaElement>('#links')!.focus();
    document.execCommand('insertText', false, ' more');
    await new Promise((r) => setTimeout(r, 200));
    observer.disconnect();
    return count;
  });
  expect(changes).toBe(0);
  await expect(page.locator('#links')).toHaveValue(/ more$/);
});

test.describe('keyboard and screen readers', () => {
  test('the language menu closes with Escape and with a click elsewhere', async ({ page }) => {
    await page.goto('/');
    const menu = page.locator('.lang-menu');
    const button = menu.locator('summary');
    await button.click();
    await expect(menu).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(menu).not.toHaveAttribute('open', '');
    await expect(button).toBeFocused();
    await button.click();
    await page.mouse.click(4, page.viewportSize()!.height - 4);
    await expect(menu).not.toHaveAttribute('open', '');
  });

  test('"Start here" keeps the focus and says which video it means', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    const button = row(page, 5).getByRole('button', { name: 'Start here' });
    await expect(button).toHaveAccessibleDescription(/^Lesson 5:/);
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.summary__scope')).toContainText('From video 5');
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  test('headings never skip a level', async ({ page }) => {
    for (const path of ['/', '/speed-calculator', '/privacy']) {
      await page.goto(path);
      if (path === '/') await calculate(page, COURSE);
      const levels = await page.locator('h1, h2, h3, h4').evaluateAll((els) => els.map((el) => Number(el.tagName[1])));
      levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0), `${path}: ${levels.join(' ')}`).toBeLessThanOrEqual(1));
      // Panels inside the results are all one level below "Results".
      if (path === '/') await expect(page.locator('.results h2')).toHaveCount(1);
    }
  });
});

test.describe('layout', () => {
  const locales = ['en', 'es', 'pt', 'fr', 'de', 'ru', 'tr', 'id', 'hi', 'ur', 'ar', 'ja'];
  for (const locale of locales) {
    test(`nothing scrolls sideways on a phone in ${locale}`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'Phones only.');
      const wide: string[] = [];
      const prefix = locale === 'en' ? '' : `/${locale}`;
      for (const path of [`${prefix}/speed-calculator`, `${prefix}/privacy`, `${prefix}/?q=p%3APLplaypaceSampleCourse01&s=16`]) {
        await page.goto(path);
        if (path.includes('?q=')) await expect(page.locator('.recent__item')).toBeVisible();
        for (const width of [320, 360, 375]) {
          await page.setViewportSize({ width, height: 740 });
          const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (over > 0) wide.push(`${path} at ${width}: ${over}px`);
        }
      }
      expect(wide).toEqual([]);
    });
  }

  test('titles keep most of the row on a phone', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Phones only.');
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/ru?q=p%3APLplaypaceSampleCourse01');
    const box = await page
      .locator('.video-row')
      .first()
      .evaluate((el) => ({ row: el.getBoundingClientRect().width, main: el.querySelector('.video-row__main')!.getBoundingClientRect().width }));
    expect(box.main).toBeGreaterThan(box.row * 0.45);
  });

  test('the parts of a result sit where they belong', async ({ page }) => {
    await page.goto('/');
    await calculate(page, COURSE);
    await row(page, 1).getByRole('checkbox').check();
    await row(page, 5).getByRole('button', { name: 'Start here' }).click();
    const seen = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return {
        progress: box('.watched-progress p'),
        clear: box('.watched-progress .text-button'),
        card: box('.list-card').width / box('.list-cards').width,
        notCounted: getComputedStyle(document.querySelector('.video-row.is-outside')!).opacity,
      };
    });
    // "Clear watched" is beside the progress, not on a row of its own.
    expect(seen.clear.top).toBeLessThan(seen.progress.bottom);
    // One list uses the whole row.
    expect(seen.card).toBeCloseTo(1, 2);
    // Videos that aren't counted are quieter but not faded.
    expect(seen.notCounted).toBe('1');
  });

  test('words stay whole on the smallest phones', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Phones only.');
    await page.setViewportSize({ width: 320, height: 740 });
    /** Words drawn on more than one line, which means they were cut. */
    const cut = (selector: string) =>
      page.locator(selector).evaluateAll((els) =>
        els.flatMap((el) => {
          const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode() as Text;
          return [...node.data.matchAll(/\p{L}+/gu)].flatMap((word) => {
            const lines = [...word[0]].map((_, i) => {
              const range = document.createRange();
              range.setStart(node, word.index + i);
              range.setEnd(node, word.index + i + 1);
              // A letter after a soft hyphen also counts the hyphen drawn on the line above, so take the last box.
              return Math.round([...range.getClientRects()].at(-1)!.top);
            });
            return new Set(lines).size > 1 ? [word[0]] : [];
          });
        }),
      );
    await page.goto('/de/speed-calculator');
    expect(await cut('h1')).toEqual([]);
    // Without its soft hyphen the word is cut, so this really measures it.
    await page.locator('h1').evaluate((h) => (h.textContent = h.textContent!.replace('\u00ad', '')));
    expect(await cut('h1')).toEqual(['Geschwindigkeitsrechner']);
    for (const locale of ['ru', 'de', 'es', 'id']) {
      await page.goto(`/${locale}?q=p%3APLplaypaceSampleCourse01`);
      await expect(page.locator('.plan-day').first()).toBeVisible();
      expect(await cut('.plan-day__what'), locale).toEqual([]);
    }
  });

  test('a Russian date does not end the sentence twice', async ({ page }) => {
    await page.goto('/ru?q=p%3APLplaypaceSampleCourse01');
    await expect(page.locator('.planner__answer').first()).toHaveText(/ г\.$/);
  });

  test('English titles line up with the rest of the row in Urdu', async ({ page }) => {
    await page.goto('/ur?q=p%3APLplaypaceSampleCourse01');
    const edges = await page
      .locator('.video-row__main')
      .first()
      .evaluate((el) => {
        const right = (node: Element) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getBoundingClientRect().right;
        };
        return { title: right(el.querySelector('.video-row__title')!), channel: right(el.querySelector('.video-row__meta')!) };
      });
    expect(Math.abs(edges.title - edges.channel)).toBeLessThan(2);
  });
});
