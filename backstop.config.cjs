const path = require('path');

const extensionPath = path.resolve(__dirname, 'dist');

module.exports = {
  id: 'octo_free',
  viewports: [
    {
      label: 'desktop',
      width: 1280,
      height: 800,
    },
  ],
  onBeforeScript: 'puppet/onBefore.cjs',
  onReadyScript: 'puppet/onReady.cjs',
  scenarios: [
    {
      label: 'GitHub Repo with Octo-Free Sidebar',
      url: 'https://github.com/tamer1an/octo-free',
      referenceUrl: '',
      readyEvent: '',
      readySelector: '#octo-free-root a[aria-label="Open in GitHub1s"]',
      delay: 1200,
      hideSelectors: [],
      removeSelectors: [],
      hoverSelector: '',
      clickSelector: '',
      postInteractionWait: 0,
      selectors: ['#octo-free-root'],
      selectorExpansion: false,
      expect: 0,
      misMatchThreshold: 1.0,
      requireSameDimensions: true,
    },
  ],
  paths: {
    bitmaps_reference: 'backstop_data/bitmaps_reference',
    bitmaps_test: 'backstop_data/bitmaps_test',
    engine_scripts: 'backstop_data/engine_scripts',
    html_report: 'backstop_data/html_report',
    ci_report: 'backstop_data/ci_report',
  },
  report: ['CI'],
  engine: 'puppeteer',
  engineOptions: {
    headless: 'new',
    args: [
      '--no-sandbox',
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  },
  asyncCaptureLimit: 1,
  asyncCompareLimit: 10,
  debug: false,
  debugWindow: false,
};
