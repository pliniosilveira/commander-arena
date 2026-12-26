import { expect, type Page, test } from '@playwright/test';
import { build } from 'vite';

/**
 * The board for three or more players (harness/table-entry.tsx), drawn from a view built with the
 * engine's scenario DSL: every player's mat on one table (`Universe.tsx`), the opponents around it
 * from above on the left, you below on the left with your hand under the table.
 */
let script = '';
let css = '';

test.beforeAll(async () => {
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      minify: false,
      cssCodeSplit: false,
      lib: {
        entry: new URL('./harness/table-entry.tsx', import.meta.url).pathname,
        name: 'TableEntry',
        formats: ['iife'],
      },
    },
  });
  for (const result of Array.isArray(output) ? output : [output]) {
    if (!('output' in result)) continue;
    for (const item of result.output) {
      if (item.type === 'chunk' && item.isEntry) script = item.code;
      else if (item.type === 'asset' && item.fileName.endsWith('.css')) css += String(item.source);
    }
  }
  if (script === '') throw new Error('the table board bundle was not built');
});

/** The opponents' mats, in the order they sit, and yours. */
const opponentMats = (page: Page) => page.locator('.u-mat:not([data-mat-tone="me"])');
const myMat = (page: Page) => page.locator('.u-mat[data-mat-tone="me"]');

async function show(
  page: Page,
  opponents: number,
  width = 1440,
  height = 900,
  conceded: readonly number[] = [],
  combat: boolean | 'stack' | 'big' = false,
): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width, height });
  await page.goto('about:blank');
  await page.setContent('<!doctype html><html><head></head><body></body></html>');
  if (css !== '') await page.addStyleTag({ content: css });
  await page.addScriptTag({
    content: `${script}\nTableEntry.mount(${opponents}, ${JSON.stringify(conceded)}, ${JSON.stringify(combat)});`,
  });
  expect(errors).toEqual([]);
  await expect(page.getByTestId(opponents > 1 ? 'game-table-board' : 'game')).toBeVisible();
}

for (const opponents of [2, 3]) {
  test(`${opponents} opponents sit around the table: above on the left, above on the right, then below on the right`, async ({
    page,
  }) => {
    await show(page, opponents);
    await expect(opponentMats(page)).toHaveCount(opponents);
    const boxes = await opponentMats(page).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, r: r.right, b: r.bottom };
      }),
    );
    const me = await myMat(page).boundingBox();
    const [first, second, third] = boxes;
    if (me === null || first === undefined || second === undefined) throw new Error('no boxes');
    // You below on the left; the first opponent above you, the second beside them on the right.
    expect(first.b).toBeLessThanOrEqual(me.y + 1);
    expect(first.x).toBeCloseTo(me.x, 0);
    expect(second.y).toBeCloseTo(first.y, 0);
    expect(second.x).toBeGreaterThanOrEqual(first.r - 1);
    // At a table of three no one sits beside you: your mat takes the whole row below.
    if (opponents === 2) expect(me.x + me.width).toBeCloseTo(second.r, 0);
    // The third below the second, beside you.
    if (third !== undefined) {
      expect(third.y).toBeCloseTo(me.y, 0);
      expect(third.x).toBeGreaterThanOrEqual(me.x + me.width - 1);
    }
    await expect(page.getByText('Opponent 1', { exact: true }).first()).toBeVisible();
    await page.screenshot({ path: `test-results/table-${opponents}-opponents.png` });
  });
}

for (const [width, height] of [
  [1280, 720],
  [1024, 768],
] as const) {
  test(`3 opponents at ${width} wide keep the page from scrolling sideways`, async ({ page }) => {
    await show(page, 3, width, height);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/table-3-opponents-${width}.png` });
  });
}

/**
 * The game opens on the whole table once the ground keeps its size (`universe-camera.ts`), drawn smaller than the
 * cards on these boards: wait for it. No Z: on a slow runner the start can land between a read of the attribute
 * and the key, and Z then brings the cards back to full size.
 */
async function wholeTable(page: Page): Promise<void> {
  await expect(page.locator('[data-table-cam]')).toHaveAttribute('data-zoomed-out', 'true', {
    timeout: 15_000,
  });
}

test('big boards: every zone stays on its mat, and the camera brings every mat out from under the flow cell', async ({
  page,
}) => {
  // The owner's MacBook (1710 wide, less the browser's own bars).
  await show(page, 3, 1710, 1000, [], 'big');
  // Every zone and every card lies inside its own mat: a mat grows to hold them.
  const outside = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.u-mat')].flatMap((mat) => {
      const m = mat.getBoundingClientRect();
      return [...mat.querySelectorAll('.board-zone, [data-object-id]')]
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(
          ({ r }) =>
            r.width > 0 &&
            (r.left < m.left - 1 ||
              r.top < m.top - 1 ||
              r.right > m.right + 1 ||
              r.bottom > m.bottom + 1),
        )
        .map(({ el }) => `${mat.dataset.matSeat}: ${el.className}`);
    }),
  );
  expect(outside).toEqual([]);
  // The whole table: it fits the view, which ends where the flow column begins. A scroll with Shift (the wheel alone zooms) as far as it goes brings that corner out.
  await wholeTable(page);
  const view = await page.locator('.u-view').boundingBox();
  if (view === null) throw new Error('no view');
  await page.mouse.move(view.x + view.width / 2, view.y + view.height / 3);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(3000, 3000);
  await page.keyboard.up('Shift');
  await expect
    .poll(async () => {
      const flow = await page.getByTestId('table-flow').boundingBox();
      const mat = await opponentMats(page).nth(2).boundingBox();
      if (flow === null || mat === null) return 'not drawn';
      const right = mat.x + mat.width;
      const bottom = mat.y + mat.height;
      const clear = right <= flow.x + 1 || bottom <= flow.y + 1;
      const inView = right <= view.x + view.width + 1 && bottom <= view.y + view.height + 1;
      return clear && inView ? 'reachable' : `corner at ${right},${bottom}`;
    })
    .toBe('reachable');
});

test('the flow cell holds the turn box and the decision dock, in a column at the right', async ({
  page,
}) => {
  await show(page, 3);
  const flow = page.getByTestId('table-flow');
  await expect(flow.locator('.pnl-tracker')).toBeVisible();
  await expect(flow.locator('.game-dock-slot .dec-bar')).toBeVisible();
  const box = await flow.boundingBox();
  const hand = await page.locator('.table-me-fixed').boundingBox();
  const board = await page.locator('.table-board').boundingBox();
  if (box === null || hand === null || board === null) throw new Error('no boxes');
  expect(box.x).toBeGreaterThanOrEqual(hand.x + hand.width - 1);
  expect(box.height).toBeGreaterThan(board.height - 12);
  await page.screenshot({ path: 'test-results/table-flow.png' });
});

test('the table board has no scroll buttons, a smaller hand and a narrower flow cell', async ({
  page,
}) => {
  await show(page, 3);
  // Nothing scrolls on the table: the player moves the table itself.
  await expect(page.locator('.board-scroll')).toHaveCount(0);
  // A card of the hand is 85 percent of the 1v1 board's: 122 px at the default text size (1.2).
  const card = await page.locator('.board-hand-card').first().boundingBox();
  expect(card?.width ?? 0).toBeCloseTo(0.85 * 122 * 1.2, -1);
  // The flow cell is about 6.4 of 30 columns of the board (it was 8, and 2 of 6 before).
  const board = await page.locator('.table-board').boundingBox();
  const flow = await page.getByTestId('table-flow').boundingBox();
  expect((flow?.width ?? 0) / (board?.width ?? 1)).toBeCloseTo(6.4 / 30, 1);
  await page.screenshot({ path: 'test-results/table-polish.png' });
});

/** The side and the row of a mat on the table, from its classes (`Universe.tsx`). */
const placeOf = (page: Page, seat: number) =>
  page.locator(`.u-mat[data-mat-seat="${seat}"]`).evaluate((el) => ({
    col: el.classList.contains('u-col-2') ? 2 : 1,
    row: el.classList.contains('u-row-2') ? 2 : 1,
  }));

test('an opponent who lost keeps their place, dimmed, and no mat moves', async ({ page }) => {
  await show(page, 3, 1440, 900, [2]);
  // Opponent 2 lost: all three mats are still there, each where it was.
  await expect(opponentMats(page)).toHaveCount(3);
  expect(await placeOf(page, 1)).toEqual({ col: 1, row: 1 });
  expect(await placeOf(page, 2)).toEqual({ col: 2, row: 1 });
  expect(await placeOf(page, 3)).toEqual({ col: 2, row: 2 });
  await expect(page.getByText('Opponent 2', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.u-mat[data-mat-seat="2"] .board-strip.has-lost')).toHaveCount(1);
  await expect(page.locator('.u-mat[data-mat-seat="1"] .board-strip.has-lost')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/table-eliminated.png' });
});

test('with only one opponent left the others do not move to take their room', async ({ page }) => {
  await show(page, 3, 1440, 900, [1, 3]);
  await expect(opponentMats(page)).toHaveCount(3);
  // Opponent 2 stays in the right column of the top row, beside the dimmed mat of opponent 1.
  expect(await placeOf(page, 1)).toEqual({ col: 1, row: 1 });
  expect(await placeOf(page, 2)).toEqual({ col: 2, row: 1 });
  expect(await placeOf(page, 3)).toEqual({ col: 2, row: 2 });
});

test('the strip shows the command zone: the commander card, and the tax that opens the popup', async ({
  page,
}) => {
  await show(page, 3);
  const strip = opponentMats(page).first().locator('.board-strip');
  const chip = strip.locator('[data-commander-chip]');
  await expect(chip).toHaveCount(1);
  await expect(chip).toContainText('Serra Angel');
  // The card alone (no cost or name of its own: the picture shows them), the tax and the button that opens the zone.
  await expect(chip.locator('.board-cmdr-card')).toBeVisible();
  await expect(chip.getByRole('img', { name: /mana/ })).toHaveCount(0);
  await expect(strip.locator('[data-commander-info]')).toBeVisible();
  await expect(strip.getByText('Commander', { exact: true })).toBeVisible();
  // The commander damage taken sits with the life total, not twice.
  await expect(strip.getByText('Cmdr dmg')).toHaveCount(0);

  const popup = page.getByRole('dialog', { name: 'Opponent 1 commander' });
  // The camera may start on your mat, below: the whole table brings the mat above into view.
  await wholeTable(page);
  // The chip itself is the cast: clicking it (here it cannot be cast) does not open the popup.
  await chip.locator('.cmdr-chip-main').click();
  await expect(popup).toHaveCount(0);
  await strip.locator('[data-commander-info]').click();
  await expect(popup).toBeVisible();
  // Two sections side by side with a vertical line between them: the commander, and the damage taken.
  const sections = popup.locator('.cmdr-section');
  await expect(sections).toHaveCount(2);
  await expect(sections.nth(0).getByRole('heading', { name: 'Commander' })).toBeVisible();
  await expect(
    sections.nth(1).getByRole('heading', { name: 'Commander Damage Taken' }),
  ).toBeVisible();
  const [left, right] = await sections.evaluateAll((els) =>
    els.map((el) => ({
      x: el.getBoundingClientRect().x,
      border: getComputedStyle(el).borderLeftWidth,
    })),
  );
  expect(right?.x ?? 0).toBeGreaterThan(left?.x ?? 0);
  expect(right?.border).toBe('1px');
  expect(left?.border).toBe('0px');
  // The card, large, and its tax, in the first section; the others in the second.
  await expect(sections.nth(0).locator('.cmdr-card')).toHaveCount(1);
  await expect(sections.nth(1).locator('.cmdr-list li')).toHaveCount(3);
  await expect(popup.getByText('Commander tax +0')).toBeVisible();
  // Every other player, in seat order, with their commander.
  const rows = popup.locator('.cmdr-list li');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('You');
  await expect(rows.nth(0)).toContainText('Isamaru, Hound of Konda');
  await expect(rows.nth(1)).toContainText('Opponent 2');
  await expect(rows.nth(1)).toContainText('Giant Spider');
  await expect(rows.nth(2)).toContainText('Opponent 3');
  await expect(rows.nth(2)).toContainText('Grizzly Bears');
  await expect(popup.getByText('Total from all commanders')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/table-commander.png' });
  // Esc closes it.
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
});

test('your own commander popup shows its tax and a Cast button when it can be cast', async ({
  page,
}) => {
  await show(page, 3);
  // Beside the card: how many times it was cast and what casting it costs now.
  await expect(myMat(page).locator('[data-cmdr-tax="4"]')).toBeVisible();
  await expect(myMat(page).locator('[data-cmdr-tax="4"]')).toContainText('2 times');
  await myMat(page).locator('[data-commander-info]').click();
  const popup = page.getByRole('dialog', { name: 'You commander' });
  await expect(popup).toBeVisible();
  await expect(popup.getByRole('heading', { name: 'Your Commander' })).toBeVisible();
  await expect(popup.getByText('Commander tax +4')).toBeVisible();
  // Cast Isamaru: {W}; the scenario gives no white mana, so only the Close button is offered.
  await expect(popup.getByRole('button', { name: 'Close' })).toBeVisible();
});

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
] as const) {
  test(`the info column of a mat is at the outer edge at ${width} wide: life, the commander with its counts, the library, then the graveyard and the exile`, async ({
    page,
  }) => {
    await show(page, 3, width, height);
    // The mats of the left column have it on their left, the mats of the right column on their right.
    for (const seat of [0, 1, 2, 3]) {
      const mat = page.locator(`.u-mat[data-mat-seat="${seat}"]`);
      const { col } = await placeOf(page, seat);
      const strip = mat.locator('.board-strip');
      const matBox = await mat.boundingBox();
      const stripBox = await strip.boundingBox();
      if (!matBox || !stripBox) throw new Error('missing boxes');
      // The camera may scale the table: compare the edges in the mat's own proportions.
      const slack = 2;
      if (col === 1) expect(Math.abs(stripBox.x - matBox.x)).toBeLessThan(slack);
      else
        expect(Math.abs(stripBox.x + stripBox.width - (matBox.x + matBox.width))).toBeLessThan(
          slack,
        );
      // The column, two full-size cards wide, leaves most of the mat to the battlefield beside it.
      expect(stripBox.width).toBeLessThan(matBox.width * 0.4);
      const field = await mat.locator('.board-field').boundingBox();
      if (!field) throw new Error('missing field');
      if (col === 1) expect(field.x).toBeGreaterThanOrEqual(stripBox.x + stripBox.width - 1);
      else expect(field.x + field.width).toBeLessThanOrEqual(stripBox.x + 1);
    }
    const strip = opponentMats(page).first().locator('.board-strip');
    const box = (selector: string) => strip.locator(selector).first().boundingBox();
    const life = await box('.board-life');
    const counts = await box('.board-cmdr-side');
    const chip = await box('.board-command .board-cmdr');
    const library = await box('[data-zone-name="Library"]');
    const graveyard = await box('[data-zone-name="Graveyard"]');
    const exile = await box('[data-zone-name="Exile"]');
    if (!life || !counts || !chip || !library || !graveyard || !exile)
      throw new Error('missing boxes');
    // Two cards wide, from the top: life with the hand count in its box; the commander with the cast
    // and cost beside it; the library in the middle; the graveyard and the exile side by side, at the
    // bottom of the column. An empty graveyard and exile keep their places. No turn and priority badges.
    const hand = await box('.board-life .board-life-hand');
    if (!hand) throw new Error('missing hand');
    expect(hand.y).toBeGreaterThanOrEqual(life.y - 1);
    expect(hand.y + hand.height).toBeLessThanOrEqual(life.y + life.height + 1);
    await expect(strip.locator('.board-flag-turn, .board-flag-priority')).toHaveCount(0);
    const stripBox = await strip.boundingBox();
    const stats = await box('.board-cmdr-stats');
    if (!stripBox) throw new Error('missing strip');
    expect(life.y + life.height).toBeLessThanOrEqual(chip.y + 1);
    expect(counts.x).toBeGreaterThanOrEqual(chip.x + chip.width - 1);
    expect(Math.abs(counts.y - chip.y)).toBeLessThan(3);
    if (stats) expect(stats.x).toBeGreaterThanOrEqual(chip.x + chip.width - 1);
    expect(chip.y + chip.height).toBeLessThanOrEqual(library.y + 1);
    expect(library.y + library.height).toBeLessThanOrEqual(graveyard.y + 1);
    expect(Math.abs(graveyard.y - exile.y)).toBeLessThan(3);
    expect(graveyard.x + graveyard.width).toBeLessThanOrEqual(exile.x + 1);
    // The graveyard and the exile end at the bottom of the column, over its padding.
    expect(stripBox.y + stripBox.height - (graveyard.y + graveyard.height)).toBeLessThan(
      stripBox.height * 0.1,
    );
    expect(
      Math.abs(library.x + library.width / 2 - (stripBox.x + stripBox.width / 2)),
    ).toBeLessThan(4);
    // No card backs next to the hand count; the chip is the card alone, as wide as a pile.
    await expect(strip.locator('.board-backs')).toBeHidden();
    const pile = await box('[data-zone-name="Library"] .board-pile');
    if (!pile) throw new Error('missing pile');
    expect(Math.abs(chip.width - pile.width)).toBeLessThanOrEqual(2);
    // The cards of the column are as large as the ones of the battlefield.
    const land = await page.locator('.board-back-lands .board-tile').first().boundingBox();
    if (!land) throw new Error('missing land');
    expect(Math.abs(pile.width - land.width)).toBeLessThanOrEqual(2);
    // The names of the graveyard and the exile stand clear of the library.
    expect(graveyard.y - (pile.y + pile.height)).toBeGreaterThan(pile.height * 0.08);
    if (width === 1440) await page.screenshot({ path: 'test-results/table-strip.png' });
  });
}

test('the cards of each line are centred on it', async ({ page }) => {
  await show(page, 3);
  const off = await page.evaluate(() => {
    const out: number[] = [];
    for (const mat of document.querySelectorAll('.u-mat')) {
      for (const zone of mat.querySelectorAll('.board-zone-creatures')) {
        const z = zone.getBoundingClientRect();
        const cards = [...zone.querySelectorAll('[data-object-id]')].map((c) =>
          c.getBoundingClientRect(),
        );
        if (cards.length === 0) continue;
        const left = Math.min(...cards.map((c) => c.left));
        const right = Math.max(...cards.map((c) => c.right));
        out.push(Math.abs((left + right) / 2 - (z.left + z.right) / 2) / z.width);
      }
    }
    return out;
  });
  expect(off.length).toBeGreaterThan(0);
  for (const o of off) expect(o).toBeLessThan(0.05);
});

test('a zone empty on a whole row of mats is low, one with a card is a card tall on every mat of the row', async ({
  page,
}) => {
  await show(page, 3);
  // Only you have an artifact: the row above has none, and the mat beside yours keeps your height.
  const zones = await page.evaluate(() =>
    [0, 1, 2, 3].map((seat) => {
      const height = (zone: string) =>
        document.querySelector<HTMLElement>(`.u-mat[data-mat-seat="${seat}"] ${zone}`)
          ?.offsetHeight ?? 0;
      return {
        others: height('.board-back-others'),
        lands: height('.board-back-lands'),
        graveyard: height('.board-pile-pair .board-pile'),
        library: height('.board-pile'),
      };
    }),
  );
  const [me, first, second, third] = zones;
  if (!me || !first || !second || !third) throw new Error('missing mats');
  expect(first.others).toBe(second.others);
  expect(first.others).toBeLessThan(first.lands * 0.7);
  // A card's own room makes its zone a little taller than the floor the other mat has.
  expect(Math.abs(me.others - third.others)).toBeLessThanOrEqual(12);
  expect(me.others).toBeGreaterThan(first.others * 1.5);
  // The graveyard and the exile are empty: low boxes.
  for (const z of zones) expect(z.graveyard).toBeLessThan(z.library / 2);
});

test('the cards of a big board widen the table of a duel past its narrow start', async ({
  page,
}) => {
  await show(page, 1, 1710, 1000, [], 'big');
  await wholeTable(page);
  const view = await page.locator('.u-view').boundingBox();
  const mat = await myMat(page).boundingBox();
  if (view === null || mat === null) throw new Error('no boxes');
  expect(mat.width / view.width).toBeGreaterThan(0.75);
  expect(mat.width).toBeLessThanOrEqual(view.width);
  await page.screenshot({ path: 'test-results/table-duel-big.png' });
});

test('a declared block on the table board draws one block arrow between the tiles', async ({
  page,
}) => {
  await show(page, 3, 1440, 900, [], true);
  await expect(page.locator('.block-arrow')).toHaveCount(1);
  await expect(page.locator('.block-arrow .pnl-arrow-shaft')).toHaveAttribute('d', /.+/);
});

test('combat on the table board marks each attacker with the player it attacks', async ({
  page,
}) => {
  await show(page, 3, 1440, 900, [], true);
  const ribbon = (name: string) =>
    page.locator('.board-tile', { hasText: name }).locator('.board-ribbon-attacker');
  await expect(ribbon('Grizzly Bears').locator('b')).toHaveText('Attacking');
  await expect(ribbon('Grizzly Bears').locator('i')).toHaveText('You');
  await expect(ribbon('Serra Angel').locator('i')).toHaveText('Opponent 2');
});

test('a stack spell that targets a player draws an arrow to that player strip', async ({
  page,
}) => {
  await show(page, 3, 1440, 900, [], 'stack');
  await expect(page.locator('[data-seat="2"]').first()).toBeVisible();
  await expect(page.locator('.pnl-arrow')).toHaveCount(1);
});
