module.exports = async (page) => {
  await page.waitForSelector('#octo-free-root .octo-tree-row', { timeout: 15000 }).catch(() => {});
};
