// Tabs and the split: a page behind another tab keeps its state, keys reach only the pane in use, and the whole
// arrangement comes back on the next start.

/** @param {import('../run.ts').T} t */
export default async function (t) {
  const main = await t.open('main', '#/quiz/meaning/topic/greetings');
  const tabs = () => main.$$eval('.tab', (els) => els.map((e) => e.querySelector('.label').textContent.trim()));
  const front = () => main.$$eval('.content:not([hidden]) .page h1', (els) => els.map((e) => e.textContent.trim()));
  const press = async (key, ...held) => {
    for (const k of held) await main.keyboard.down(k);
    await main.keyboard.press(key);
    for (const k of held.reverse()) await main.keyboard.up(k);
  };
  const same = (got, want, what) => t.assert(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

  await t.step('Ctrl+click opens a tab behind the one in use', async () => {
    await t.waitFor(main, '.option');
    await main.keyboard.press('1');
    await t.waitFor(main, '.option.right');
    await main.keyboard.down('Control');
    await main.click('nav.side a[href="#/search"]');
    await main.keyboard.up('Control');
    same(await tabs(), ['Đoán nghĩa', 'Tra cứu'], 'tabs');
    same(await front(), ['Đoán nghĩa'], 'page in front');
  });

  await t.step('the exercise is where it was after a look at the other tab', async () => {
    const answer = await t.text(main, '.question .answer');
    await press('Tab', 'Control');
    await t.waitFor(main, '.content:not([hidden]) input.search');
    same(await front(), ['Tra cứu'], 'page in front');
    await press('Tab', 'Control');
    same(await front(), ['Đoán nghĩa'], 'page in front');
    t.assert((await t.text(main, '.content:not([hidden]) .answer')) === answer && answer, 'the answer is gone');
  });

  await t.step('dragging a tab onto the page opens it in a second pane', async () => {
    const tab = await (await main.$$('.tab .name'))[1].boundingBox();
    const stage = await (await main.$('main.stage')).boundingBox();
    await main.mouse.move(tab.x + 20, tab.y + 10);
    await main.mouse.down();
    await main.mouse.move(tab.x + 60, tab.y + 80, { steps: 4 });
    await main.mouse.move(stage.x + stage.width - 100, stage.y + 300, { steps: 6 });
    await t.waitFor(main, '.drop', 'Thả để mở');
    await main.mouse.up();
    await main.waitForFunction(() => document.querySelectorAll('.pane').length === 2, { timeout: 3000 });
    same((await front()).sort(), ['Tra cứu', 'Đoán nghĩa'].sort(), 'pages in front');
    t.assert(!(await main.$('.drop')), 'the drop mark stays');
  });

  await t.step('keys go to the pane in use only', async () => {
    await main.click('input.search');
    await main.keyboard.type('mifan1');
    t.assert((await t.text(main, '.count')).startsWith('Câu 1/'), 'typing in the search moved the quiz');
    await main.evaluate(() => document.activeElement.blur());
    await main.click('.question');
    await main.keyboard.press('Enter');
    await t.waitFor(main, '.count', 'Câu 2/');
  });

  await t.step('the divider moves by keyboard and keeps both panes usable', async () => {
    await main.focus('.divider');
    await main.keyboard.press('ArrowLeft');
    await main.keyboard.press('ArrowLeft');
    const widths = () => main.$$eval('.pane', (ps) => ps.map((p) => p.getBoundingClientRect().width));
    const [a, b] = await widths();
    t.assert(a < b, `panes ${a} and ${b}`);
    await main.keyboard.press('Home');
    t.assert((await widths())[0] >= 359, `smallest pane ${(await widths())[0]}`);
  });

  await t.step('the next start brings the panes, tabs and search back', async () => {
    await t.reload('main');
    await t.waitFor(main, '.pane input.search, .content input.search');
    same(await tabs(), ['Đoán nghĩa', 'Tra cứu'], 'tabs');
    t.assert((await main.$eval('input.search', (i) => i.value)) === 'mifan1', 'the search is empty');
  });

  await t.step('one pane again, then closing the last tab leaves Home', async () => {
    await press('\\', 'Control');
    await main.waitForFunction(() => document.querySelectorAll('.pane').length === 1, { timeout: 3000 });
    await press('w', 'Control');
    await press('w', 'Control');
    same(await tabs(), ['Trang chủ'], 'tabs');
    await main.waitForFunction(() => location.hash === '#/', { timeout: 3000 });
  });
}
