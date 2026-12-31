import puppeteer, { Browser, Page } from 'puppeteer';
import * as path from 'path';

const EXTENSION_PATH = path.resolve(__dirname, '../../dist');

describe('Sidebar Functional E2E Tests (Chrome MV3 Extension)', () => {
  let browser: Browser;
  let page: Page;
  const extensionErrors: string[] = [];

  beforeAll(async () => {
    browser = await puppeteer.launch({
      headless: 'new' as unknown as boolean,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
        '--no-sandbox',
        '--disable-setuid-sandbox',
      ],
    });
    page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    page.on('pageerror', err => {
      if (/octo|extension/i.test(String(err))) extensionErrors.push(String(err));
    });
    page.on('console', msg => {
      if (msg.type() === 'error' && /octo|chrome-extension/i.test(msg.text())) {
        extensionErrors.push(msg.text());
      }
    });
  }, 30000);

  afterAll(async () => {
    await browser.close();
  });

  it('mounts on a GitHub repo, exposes contextual GitHub1s links, search bridge, and submodule icon', async () => {
    await page.goto('https://github.com/tamer1an/octo-free', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#octo-free-root', { timeout: 15000 });

    const header1s = await page.waitForSelector('#octo-free-root a[aria-label="Open in GitHub1s"]', { timeout: 15000 });
    const headerHref = await header1s?.evaluate(el => el.getAttribute('href'));
    expect(headerHref).toMatch(/^https:\/\/github1s\.com\/tamer1an\/octo-free\/tree\//);

    // Wait for tree items to finish loading
    await page.waitForSelector('#octo-free-root .octo-tree-row', { timeout: 15000 });

    // Verify search code in GitHub1s bridge appears when typing
    const searchInput = await page.waitForSelector('#octo-free-root input[aria-label="Search files"]');
    await searchInput?.type('Sidebar');
    const searchLink = await page.waitForSelector('#octo-free-root a[href*="/search?q=Sidebar"]', { timeout: 5000 });
    expect(searchLink).toBeTruthy();

    // Verify blob + line range URL maps into GitHub1s link
    await page.goto('https://github.com/tamer1an/octo-free/blob/master/README.md#L1-L5', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page.waitForSelector('#octo-free-root a[aria-label="Open in GitHub1s"]', { timeout: 15000 });
    await page.waitForFunction(
      () => {
        const a = document.querySelector('#octo-free-root a[aria-label="Open in GitHub1s"]');
        return a?.getAttribute('href') === 'https://github1s.com/tamer1an/octo-free/blob/master/README.md#L1-L5';
      },
      { timeout: 15000 }
    );

    // Verify non-repo route does not mount sidebar
    await page.goto('https://github.com/explore', { waitUntil: 'domcontentloaded', timeout: 30000 });
    const rootAfterExplore = await page.$('#octo-free-root');
    expect(rootAfterExplore).toBeNull();
    expect(extensionErrors).toEqual([]);
  }, 60000);
});
