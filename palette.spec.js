import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';

test.beforeEach(async ({ page }) => {
  await page.route('http://palette.test/**', (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (!/^[a-zA-Z0-9@_./-]+$/.test(name) || name.includes('..')) return route.abort();
    return route.fulfill({ path: resolve(name) });
  });

  page.on('pageerror', (error) => {
    throw error;
  });
});

/**
 * Selects text from the start of a paragraph with real keyboard events.
 * @param {import('@playwright/test').Page} page Browser page.
 * @param {number} start First selected character.
 * @param {number} end First character after the selection.
 * @param {number} [index] Paragraph number, starting at zero.
 * @returns {Promise<void>}
 */
async function select(page, start, end, index = 0) {
  const field = page.locator('.ce-paragraph').nth(index);
  await field.click({ position: { x: 5, y: 8 } });
  await field.press('Home');

  for (let i = 0; i < start; i++) {
    await page.keyboard.press('ArrowRight');
  }

  await page.keyboard.down('Shift');

  for (let i = start; i < end; i++) {
    await page.keyboard.press('ArrowRight');
  }

  await page.keyboard.up('Shift');
  await expect(page.locator('.ce-inline-toolbar [data-item-name="bold"]:visible')).toBeVisible();
}

for (const external of [false, true]) {
  test(external ? 'external WJ dropdown' : 'native color menu', async ({ page }) => {
    await page.goto('http://palette.test/example.html' + (external ? '?external' : ''));
    const native = page.locator('[data-item-name="colorPalette"]');
    const panel = page.locator('.ecp-palette:visible');
    const field = page.locator('.ce-paragraph').first();

    const open = async () => {
      await select(page, 9, 13);

      if (external) {
        await expect(native).toHaveCount(0);
        await page.locator('wje-button[slot=trigger]').click();
      } else {
        await native.click();
      }

      await expect(panel).toBeVisible();
      await expect(panel.locator('[data-color]')).toHaveCount(40);
    };

    await open();
    await expect(panel.locator('[data-color=""]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(panel.locator('[data-color="#1558bc"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(field.locator('span')).toHaveCount(0);

    await open();
    await panel.locator('[data-color="#ffffff"]').hover();
    await expect(panel.getByRole('status')).toContainText('Low');
    // Editor.js replaces the native panel asynchronously after each edit.
    const previous = external ? null : await panel.elementHandle();
    await panel.locator('[data-color="#1558bc"]').click();
    await previous?.waitForElementState('hidden');
    await expect(field.locator('[style^="color:"]')).toHaveText('word');
    await expect(panel.locator('[data-color="#1558bc"]')).toHaveAttribute('aria-pressed', 'true');

    const yellow = panel.locator('[data-palette="backgroundColor"] [data-color="#f8e988"]');
    await yellow.hover();
    await expect(panel.getByRole('status')).toContainText('Sufficient');
    expect((await yellow.boundingBox()).width).toBeGreaterThanOrEqual(22);
    await panel.screenshot({ path: test.info().outputPath('palette.png') });

    await yellow.click();
    await expect(field.locator('[style^="background-color:"]')).toHaveText('word');
    await expect(yellow).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();

    const data = await page.evaluate(() => window.editor.save());
    expect(data.blocks[0].data.text).toContain('#1558bc');
    expect(data.blocks[0].data.text).toContain('#f8e988');
    await page.evaluate((data) => window.editor.render(data), data);

    await open();
    await panel.getByRole('button', { name: 'Remove highlight' }).click();
    await expect(field.locator('[style^="background-color:"]')).toHaveCount(0);
    await expect(field.locator('[style^="color:"]')).toHaveText('word');

    await panel.locator('[data-color=""]').focus();
    await page.keyboard.press('Enter');
    await expect(field.locator('span')).toHaveCount(0);
    await expect(field).toHaveText('Select a word or a phrase here.');
  });

  test(`custom palettes in the ${external ? 'external dropdown' : 'native menu'}`, async ({ page }) => {
    await page.goto('http://palette.test/example.html?custom' + (external ? '&external' : ''));
    await select(page, 9, 13);
    await page.locator(external ? 'wje-button[slot=trigger]' : '[data-item-name="colorPalette"]').click();

    const panel = page.locator('.ecp-palette:visible');
    const field = page.locator('.ce-paragraph').first();
    const reset = panel.getByRole('button', { name: 'Default' });
    const blue = panel.getByRole('button', { name: '#0000ff', exact: true });
    const highlight = panel.getByRole('button', { name: '#ccccff', exact: true });
    await expect(reset).toBeFocused();
    expect(await panel.locator('[data-color]').evaluateAll((buttons) => buttons.map((b) => b.dataset.color))).toEqual([
      '',
      '#000000',
      '#ff0000',
      '#00ff00',
      '#0000ff',
      '#ffff00',
      '#ffcccc',
      '#ccffcc',
      '#ccccff',
    ]);

    await page.keyboard.press('ArrowUp');
    await expect(panel.locator('[data-color="#ffff00"]')).toBeFocused();
    const previous = external ? null : await panel.elementHandle();
    await blue.click();
    await previous?.waitForElementState('hidden');
    await expect(blue).toHaveAttribute('aria-pressed', 'true');
    await expect(blue).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(highlight).toBeFocused();
    const beforeHighlight = external ? null : await panel.elementHandle();
    await page.keyboard.press('Enter');
    await beforeHighlight?.waitForElementState('hidden');
    await expect(highlight).toHaveAttribute('aria-pressed', 'true');
    await expect(field.locator('[style="color: #0000ff;"]')).toHaveText('word');
    await panel.screenshot({ path: test.info().outputPath('custom.png') });

    await reset.click();
    await expect(field.locator('[style^="color:"]')).toHaveCount(0);
    await expect(field.locator('[style="background-color: #ccccff;"]')).toHaveText('word');
  });
}

test('partial overrides keep the other defaults local to each panel', async ({ page }) => {
  await page.goto('http://palette.test/example.html');
  const result = await page.evaluate(async () => {
    const { createPalette } = await import('./index.js');
    const text = createPalette({ colors: { textColor: ['#ABCDEF'] } }).element;
    const highlights = createPalette({ colors: { backgroundColor: ['#80C0FF80'] } }).element;
    return [
      text.querySelectorAll('[data-color]').length,
      text.querySelector('[data-color]').title,
      text.querySelector('[data-color="#dcdfe4"]').title,
      highlights.querySelectorAll('[data-color]').length,
      highlights.querySelector('[data-color="#1558bc"]').title,
      highlights.querySelector('[data-palette="backgroundColor"] button').title,
    ];
  });
  expect(result).toEqual([11, '#abcdef', 'Gray #dcdfe4', 31, 'Blue #1558bc', '#80c0ff80']);
});

test('partial reset preserves adjacent colors, other markup and safe output', async ({ page }) => {
  await page.goto('http://palette.test/example.html');
  await page.waitForFunction(() => window.editor);

  const result = await page.evaluate(async () => {
    const { applyColor, default: Tool } = await import('./index.js');
    const field = document.querySelector('.ce-paragraph');
    field.innerHTML = '<b><span style="color: #1558bc;"><i>abcdef</i></span></b>';
    const range = document.createRange();
    range.setStart(field.querySelector('i').firstChild, 2);
    range.setEnd(field.querySelector('i').firstChild, 4);
    applyColor([range], 'textColor', null);

    const invalid = document.createElement('span');
    invalid.setAttribute('style', 'color: #123456; position: fixed;');

    return [
      field.textContent,
      [...field.querySelectorAll('span')].map((element) => element.textContent),
      field.querySelector('b').textContent,
      document.getSelection().toString(),
      Tool.sanitize.span(invalid),
    ];
  });
  expect(result).toEqual(['abcdef', ['ab', 'ef'], 'abcdef', 'cd', false]);
});

test('external host owns dispatch and receives clipped ranges across blocks', async ({ page }) => {
  await page.goto('http://palette.test/example.html?external');
  await page.waitForFunction(() => window.editor);
  const state = await page.evaluate(async () => {
    const { createPalette, applyColor } = await import('./index.js');
    const root = document.querySelector('#editor');
    const [a, b] = root.querySelectorAll('.ce-paragraph');
    document.getSelection().setBaseAndExtent(a.firstChild, 9, b.querySelector('b').firstChild, 2);
    const calls = [];

    const panel = createPalette({
      root,
      onSelect: (action, value, ranges) => {
        calls.push([action, value, ranges.map((range) => range.toString())]);
        applyColor(ranges, action, value);
      },
    });

    panel.capture();
    document.getSelection().removeAllRanges();
    panel.element.querySelector('[data-palette="backgroundColor"] [data-color="#f8e988"]').click();
    return [calls, b.querySelector('b').textContent, b.querySelector('b span').textContent];
  });
  expect(state).toEqual([[['backgroundColor', '#f8e988', ['word or a phrase here.', 'Keep bo']]], 'bold', 'bo']);
});

test('external mode never inserts a native item and rejects stale or outside selections', async ({ page }) => {
  await page.goto('http://palette.test/example.html?external');
  await page.waitForFunction(() => window.editor);

  const result = await page.evaluate(async () => {
    const { createPalette, default: Tool } = await import('./index.js');
    const tool = new Tool({ config: { nativeDropdown: false } });
    const panel = createPalette({ root: document.querySelector('#editor') });
    const heading = document.querySelector('h1');
    document.getSelection().selectAllChildren(heading);
    const captured = panel.capture();
    panel.element.querySelector('[data-color="#1558bc"]').click();
    return [tool.render(), captured, heading.childElementCount];
  });
  expect(result).toEqual([[], false, 0]);
});

test('live demo shows the chosen highlight while the word is still selected', async ({ page }) => {
  await page.route('https://cdn.jsdelivr.net/npm/@editorjs/editorjs@2.30.8/dist/editorjs.mjs', (route) =>
    route.fulfill({
      path: resolve('node_modules/@editorjs/editorjs/dist/editorjs.mjs'),
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
    }),
  );
  await page.goto('http://palette.test/index.html');
  const field = page.locator('.ce-paragraph').nth(2);
  const panel = page.locator('.ecp-palette:visible');
  await select(page, 12, 20, 2);

  const selectionColor = (element) => getComputedStyle(element, '::selection').backgroundColor;
  const normalSelection = await field.evaluate(selectionColor);
  expect(normalSelection).not.toBe('rgba(0, 0, 0, 0)');

  const trigger = page.locator('[data-item-name="colorPalette"]');
  await expect(trigger).toHaveText('');
  await expect(trigger.getByRole('img', { name: 'Text color' })).toBeVisible();

  const toolbar = page.locator('.ce-inline-toolbar .ce-popover__container:visible').first();
  const bold = toolbar.locator('[data-item-name="bold"] svg path');
  const letter = trigger.locator('svg path').first();

  await expect(trigger.locator('.ce-popover-item__title')).toHaveCount(0);
  const height = (path) => path.getBBox().height;
  expect(await letter.evaluate(height)).toBe(await bold.evaluate(height));
  await toolbar.screenshot({ path: test.info().outputPath('toolbar.png') });
  await trigger.click();

  const apply = async (group, hex) => {
    const swatch = panel.locator(`[data-palette="${group}"] [data-color="${hex}"]`);
    const previous = await panel.elementHandle();

    await swatch.click();

    // Editor.js rebuilds the toolbar asynchronously after selectionchange.
    await previous.waitForElementState('hidden');
    await expect(swatch).toBeFocused();
    await expect(swatch).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => getSelection().toString())).toBe('swatches');
  };

  await apply('textColor', '#4c6b1f');
  await apply('backgroundColor', '#ffd5d2');

  const word = field.locator('span[style^="background-color:"]').filter({ hasText: 'swatches' });
  await expect(word).toHaveCSS('background-color', 'rgb(255, 213, 210)');
  await expect(word).toHaveCSS('color', 'rgb(76, 107, 31)');
  expect(await page.evaluate(() => getSelection().toString())).toBe('swatches');
  await field.screenshot({ path: test.info().outputPath('selected-highlight.png') });
  expect(await word.evaluate(selectionColor)).toBe('rgba(0, 0, 0, 0)');
  await expect(page.getByRole('navigation', { name: 'Palette mode' })).toHaveCount(0);

  await apply('backgroundColor', '#baf3db');
  await expect(word).toHaveCSS('background-color', 'rgb(186, 243, 219)');
  await expect(panel.getByRole('status')).toContainText('Sufficient');

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  await field.click({ position: { x: 8, y: 8 } });
  await word.dblclick();
  expect(await page.evaluate(() => getSelection().toString())).toBe('swatches');
  await expect.poll(() => word.evaluate(selectionColor)).toBe(normalSelection);
  await expect(word).toHaveCSS('background-color', 'rgb(186, 243, 219)');
  await field.screenshot({ path: test.info().outputPath('reselected-highlight.png') });

  await trigger.click();
  await expect(panel).toBeVisible();
  expect(await word.evaluate(selectionColor)).toBe(normalSelection);

  await apply('backgroundColor', '#f8e988');
  expect(await word.evaluate(selectionColor)).toBe('rgba(0, 0, 0, 0)');

  await select(page, 12, 20, 2);
  await expect.poll(() => word.evaluate(selectionColor)).toBe(normalSelection);
  await expect(word).toHaveCSS('background-color', 'rgb(248, 233, 136)');
  expect(await page.evaluate(() => getSelection().toString())).toBe('swatches');

  await select(page, 0, 7, 2);
  await expect(panel).toBeHidden();
  await trigger.click();
  await expect(panel.locator('[data-color=""]')).toBeFocused();
  await expect(panel.locator('[data-palette="backgroundColor"] [aria-pressed=true]')).toHaveCount(0);

  await trigger.click();
  await expect(panel).toBeHidden();
  await trigger.click();
  await expect(panel).toBeVisible();
  await field.click({ position: { x: 8, y: 8 } });
  await expect(panel).toBeHidden();
});
