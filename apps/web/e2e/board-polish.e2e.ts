import { expect, type Page, test } from '@playwright/test';
import { handLand } from './harness/locators';
import { leaveHand } from './harness/pointer';
import { untilHandPlayable } from './harness/resolve';
import { scrollProblems } from './harness/scroll';
import { settled } from './harness/settle';

/**
 * Board and layout polish (issues 59, 137, 58, 36 and 84, D-239 to D-243). Each test names its issue.
 */

/**
 * Plays on (keeps the opening hand, plays whatever can be played, passes) until `ready` holds. The
 * opponent plays the hidden SYNTHETIC deck with Hideaway, the human the listed Swamp and Forest deck.
 */
async function playUntil(page: Page, ready: () => Promise<boolean>, steps = 900): Promise<void> {
  const keep = page.getByRole('button', { name: 'Keep', exact: true });
  const primary = page.locator('[data-dec-primary]');
  for (let i = 0; i < steps; i += 1) {
    await settled(page);
    if (await keep.isVisible()) {
      await keep.click();
      continue;
    }
    if (await ready()) return;
    const discard = page.locator('.dec-card-button');
    if ((await discard.count()) > 0) {
      await discard.first().click();
      await page.getByRole('button', { name: 'Confirm' }).click();
      continue;
    }
    const hand = page.locator('.board-hand .is-clickable');
    if ((await hand.count()) > 0) await hand.first().click();
    else if ((await primary.count()) > 0 && (await primary.isEnabled())) await primary.click();
  }
  throw new Error('the game never reached the situation');
}

test("issue 59: the opponent's face-down card sits inside its place in the exile viewer, with its label", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1366, height: 700 });
  await page.goto('/?autostart=swamp-forest,synthetic-dinosaurs&seed=4');
  const pile = page.getByRole('button', { name: /^Open Opponent exile, [1-9]/ });
  await playUntil(page, async () => (await pile.count()) > 0);
  // The hidden card has no chip above the hand: the pile and the viewer are where it is read.
  await expect(page.locator('.board-exile-chip.is-opponent')).toHaveCount(0);

  await page.getByRole('button', { name: /^Open Opponent exile/ }).click();
  const viewer = page.getByRole('dialog', { name: /exile$/ });
  const body = viewer.locator('.board-modal-body');
  const cardButton = viewer.locator('.board-zone-card', { has: page.locator('[data-face-down]') });
  await expect(cardButton).toHaveCount(1);
  const marks = cardButton.locator('.board-zone-marks');
  await expect(marks).toHaveText("Opponent's");

  const inside = async () => {
    const [b, c, m] = await Promise.all([
      body.boundingBox(),
      cardButton.boundingBox(),
      marks.boundingBox(),
    ]);
    if (b === null || c === null || m === null) throw new Error('no box');
    return { b, c, m };
  };
  const { b, c, m } = await inside();
  // The button holds the card and its label, and the body of the viewer holds the button whole.
  expect(m.y + m.height).toBeLessThanOrEqual(c.y + c.height + 0.5);
  expect(c.y + c.height).toBeLessThanOrEqual(b.y + b.height);
  expect(c.x).toBeGreaterThanOrEqual(b.x);
  // Nothing in it scrolls: one card needs no scroll bar.
  expect(await body.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  expect(errors).toEqual([]);
});

/** The picture a card of the test gets: one bright colour, so the board shows what it does to it. */
const BRIGHT = { r: 250, g: 215, b: 120 };

test('issue 137: a card on the battlefield shows its picture at full brightness', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Scryfall is not reachable from the tests: every image request gets the same plain bright picture.
  await page.route('https://api.scryfall.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="626" height="457"><rect width="100%" height="100%" fill="rgb(${BRIGHT.r},${BRIGHT.g},${BRIGHT.b})"/></svg>`,
    }),
  );
  await page.goto('/?autostart=white-knights,swamp-forest&seed=7');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await untilHandPlayable(page);
  await handLand(page).first().click();
  const tile = page.locator('[data-field-seat="0"] .board-tile', { hasText: 'Plains' }).first();
  const art = tile.locator('.board-tile-art.is-loaded');
  await expect(art).toHaveCount(1);
  await settled(page);
  await page.mouse.move(2, 2);

  // The picture has no filter and no cover over it.
  expect(await art.evaluate((el) => getComputedStyle(el).filter)).toBe('none');
  // (it fades in over a fifth of a second)
  await expect.poll(() => art.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');

  // What a player sees in the middle of the tile (no name, no mark there) is the picture itself:
  // the colour of the screen is the colour of the picture (a filter of 62 percent gave 155, 133, 74).
  const box = await tile.boundingBox();
  if (box === null) throw new Error('no box');
  const shot = await page.screenshot({
    clip: { x: box.x + box.width / 2 - 4, y: box.y + box.height / 2 - 4, width: 8, height: 8 },
  });
  const seen = await page.evaluate(
    async (png) => {
      const bitmap = await createImageBitmap(
        new Blob([new Uint8Array(png)], { type: 'image/png' }),
      );
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        sum[0] = (sum[0] ?? 0) + (data[i] ?? 0);
        sum[1] = (sum[1] ?? 0) + (data[i + 1] ?? 0);
        sum[2] = (sum[2] ?? 0) + (data[i + 2] ?? 0);
      }
      const n = data.length / 4;
      return sum.map((v) => v / n);
    },
    [...shot],
  );
  expect(seen[0]).toBeGreaterThanOrEqual(BRIGHT.r * 0.95);
  expect(seen[1]).toBeGreaterThanOrEqual(BRIGHT.g * 0.95);
  expect(seen[2]).toBeGreaterThanOrEqual(BRIGHT.b * 0.95);
  expect(errors).toEqual([]);
});

test('issue 58: the active player is marked by the border alone, on all four sides, with no tint', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart=white-knights,swamp-forest&seed=7');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await untilHandPlayable(page);
  await settled(page);

  type Look = { background: string; shadow: string; borderLeft: string };
  const look = (selector: string): Promise<Look> =>
    page.locator(selector).evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        background: style.backgroundColor,
        shadow: style.boxShadow,
        borderLeft: style.borderLeftColor,
      };
    });
  const edge = await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--active-edge)';
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });

  // It is the player's own turn: their strip, battlefield and hand are the active area.
  const active = {
    strip: await look('.board-strip-me.is-active-area'),
    field: await look('.board-field-me.is-active-area'),
    hand: await look('.board-hand.is-active-area'),
  };
  const idle = {
    strip: await look('.board-strip-opp.is-idle-area'),
    field: await look('.board-field-opp.is-idle-area'),
  };
  // No tint: the ground of an active part is the ground of an idle one.
  expect(active.strip.background).toBe(idle.strip.background);
  expect(active.field.background).toBe(idle.field.background);
  expect(active.hand.background).toBe('rgba(0, 0, 0, 0)');
  // The edge: the ring of the active player's mat (`table-mats.css`), a shadow around the whole mat
  // and so on all four sides; the strip's own left border takes the colour too. No part inside the
  // mat has an edge of its own, and neither has the hand.
  const ring = (selector: string): Promise<string> =>
    page.locator(selector).evaluate((el) => getComputedStyle(el).boxShadow);
  expect(active.strip.borderLeft).toBe(edge);
  // A computed shadow reads "..., rgb(217, 164, 65) 0px 0px 0px 2px, ...": the ring is 2px of spread
  // on the screen, so on the mat 2px divided by the camera's scale (`--cam-s`, universe.css).
  const meRing = await ring('.tbl-mat[data-mat-tone="me"].is-active-mat');
  const camScale = Number(
    await page
      .locator('[data-table-cam]')
      .evaluate((el) => getComputedStyle(el).getPropertyValue('--cam-s') || '1'),
  );
  const spread = new RegExp(`${edge.replace(/[()]/g, '\\$&')} 0px 0px 0px ([\\d.]+)px`).exec(
    meRing,
  );
  expect(spread, meRing).not.toBeNull();
  expect(Number(spread?.[1]) * camScale).toBeCloseTo(2, 1);
  for (const part of [active.strip, active.field, active.hand]) {
    expect(part.shadow).toBe('none');
  }
  // The idle mat has no ring, and its battlefield no edge.
  expect(await ring('.tbl-mat[data-mat-tone="opp1"]')).not.toContain(edge);
  expect(idle.field.shadow).toBe('none');
  expect(errors).toEqual([]);
});

test("issues 84 and 783: the monarch is a card of the player's strip, beside their name, not a permanent", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The hidden SYNTHETIC deck with Court Herald, a creature that makes its controller the monarch.
  await page.goto('/?autostart=synthetic-monarch,synthetic-hasty-goblins&seed=1');
  // No cards before anyone is the monarch.
  await expect(page.locator('.board-pcards [data-emblem-kind]')).toHaveCount(0);
  await playUntil(
    page,
    async () => (await page.locator('[data-emblem-kind="monarch"]').count()) > 0,
  );
  await settled(page);

  const zone = page.locator('.board-strip-me [data-player-cards="0"]');
  await expect(zone).toHaveCount(1);
  const card = zone.locator('[data-pcards-group="designations"] [data-emblem-kind="monarch"]');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('The Monarch');
  await expect(card).toContainText('draws a card');
  // It is no permanent: no tile, not draggable, and nothing of it is on the battlefield.
  await expect(card).not.toHaveClass(/board-tile/);
  await expect(card).not.toHaveAttribute('draggable', 'true');
  await expect(page.locator('[data-field-seat="0"] [data-emblem-kind]')).toHaveCount(0);
  // It stands in the strip's column, under the player's name and before the command zone.
  const [life, c, command] = await Promise.all([
    page.locator('.board-strip-me .board-life').boundingBox(),
    card.boundingBox(),
    page.locator('.board-strip-me [data-zone="command"]').boundingBox(),
  ]);
  if (life === null || c === null || command === null) throw new Error('no box');
  expect(c.y).toBeGreaterThanOrEqual(life.y + life.height - 1);
  expect(c.y + c.height).toBeLessThanOrEqual(command.y + 1);
  // No label by the life total: the card is the monarch's mark on the strip.
  await expect(page.locator('.board-strip-me .board-life .board-flag-monarch')).toHaveCount(0);

  // Hovering the card shows it, with its words, in the preview panel. The pointer leaves the hand first: a hand card the
  // last click lifted covers the strip, as it covers the zone buttons (`leaveHand`).
  await leaveHand(page);
  await card.hover();
  const preview = page.locator('.board-preview-card');
  await expect(preview).toContainText('The Monarch');
  await expect(preview).toContainText('Designation');
  await expect(preview).toContainText('its controller becomes the monarch');
  await expect(page.locator('.board-preview-details')).toContainText('You are the monarch');
  // No stray bar from the strip.
  expect(await page.evaluate(scrollProblems)).toEqual([]);
  expect(errors).toEqual([]);
});

test("a lifted hand card is drawn over the field: the land stack's count badge does not cover it", async ({
  page,
}) => {
  // A short window squeezes the field down to the hand, so a lifted card overlaps the land stack.
  await page.setViewportSize({ width: 1366, height: 600 });
  await page.goto('/?autostart=synthetic-lands,white-knights&seed=5');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  // The badge of the player's own land stack: the opponent's field comes first in the page.
  const badge = page.locator('[data-field-seat="0"] .board-land-count').first();
  for (let step = 0; step < 300 && (await badge.count()) === 0; step += 1) {
    await settled(page);
    const playable = page.locator('.board-hand .is-clickable');
    if ((await playable.count()) > 0) {
      await playable.first().click();
      continue;
    }
    const button = page.locator('[data-dec-primary]');
    if (await button.isVisible()) await button.click();
    await page.waitForTimeout(60);
  }
  await settled(page);
  await expect(badge).toBeVisible();
  // The badge ignores the pointer, so a hit test would skip it: let it take part, to read the paint order.
  await page.addStyleTag({ content: '.board-land-count { pointer-events: auto !important; }' });
  // A card in the hand is the top of a card: lifted, it no longer reaches past the player's strip to the
  // land row, and the hand's scroll box clips what rises more than 110px (the land stack's badge is further
  // up than that). The test lifts the card further and lets it out of the box itself, since what it checks
  // is which of the two is drawn on top. The hand's cards no longer start under the land stack, so the test also slides each
  // lifted card sideways (`--test-dx`, set per card below) until it is over the badge.
  await page.addStyleTag({
    content:
      '.board-hand-card:focus-visible { transform: translate(var(--test-dx, 0px), var(--test-dy, -210px)) scale(1.2) !important; transition: none !important; } .board-hand-fan { overflow: visible !important; }',
  });
  const b = await badge.boundingBox();
  if (b === null) throw new Error('no badge box');

  const cards = page.locator('.board-hand-card');
  let overlapped = 0;
  for (let i = 0; i < (await cards.count()); i += 1) {
    // The card is lifted by keyboard focus, which the app treats as hover (`:focus-visible`), not by the pointer:
    // a lifted card leaves the pointer behind, and Chrome may then drop the hover whenever it next looks under the
    // pointer, which on a slow runner put the card back down mid-test. The pointer stays out of the way.
    await page.mouse.move(683, 5);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.waitForTimeout(100);
    const rest = await cards.nth(i).boundingBox();
    if (rest === null) throw new Error('no card box');
    // The hand scrolls sideways when it holds more cards than its area is wide (the window on the 1v1
    // board, the part left of the flow column on the table board): a card out of the area cannot be pointed at.
    const area = await page.locator('.board-hand').boundingBox();
    if (area === null) throw new Error('no hand box');
    if (rest.x + 8 >= area.x + area.width) continue;
    // Slide the lifted card so that its middle is over the middle of the badge.
    const dx = b.x + b.width / 2 - (rest.x + rest.width / 2);
    await cards.nth(i).evaluate((el, shift) => el.style.setProperty('--test-dx', `${shift}px`), dx);
    // A key press first, so that Chrome shows the focus of a script's focus() as keyboard focus (`:focus-visible`).
    await page.keyboard.press('Shift');
    await cards.nth(i).focus();
    // The card is lifted by the test's own rule (no transition) once it has the focus.
    await expect
      .poll(async () => (await cards.nth(i).boundingBox())?.y ?? Number.POSITIVE_INFINITY)
      .toBeLessThan(rest.y - 100);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    // How far a card rises depends on where the hand sits (lower and smaller on the table board): lift it
    // by what puts its middle over the middle of the badge, from where the first lift left it.
    const first = await cards.nth(i).boundingBox();
    if (first === null) throw new Error('no lifted card box');
    const lift = -210 + (cy - (first.y + first.height / 2));
    await cards.nth(i).evaluate((el, dy) => el.style.setProperty('--test-dy', `${dy}px`), lift);
    await expect
      .poll(async () => {
        const box = await cards.nth(i).boundingBox();
        return box === null ? Number.POSITIVE_INFINITY : Math.abs(box.y + box.height / 2 - cy);
      })
      .toBeLessThan(3);
    const c = await cards.nth(i).boundingBox();
    // Only a card that covers the middle of the badge says anything about which one is drawn on top.
    if (c === null || cx < c.x || cx > c.x + c.width || cy < c.y || cy > c.y + c.height) continue;
    overlapped += 1;
    const top = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.className?.toString() ?? '',
      [cx, cy] as [number, number],
    );
    expect(top, `card ${i} lifted over the badge`).not.toContain('board-land-count');
  }
  // The window is short enough for at least one lifted card to reach the badge; if not, the test says nothing.
  expect(overlapped).toBeGreaterThan(0);
});

test('focusing a hand card does not scroll the hand up over the battlefield', async ({ page }) => {
  // A card sits partly below the area at rest. When it overflowed the hand's scroll box, the focus of a
  // card (Tab) or a click scrolled the box up and raised the whole hand over the bottom of the player's mat.
  await page.goto('/?autostart=white-knights,swamp-forest&seed=7');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(page.locator('[data-dec-primary]')).toBeVisible({ timeout: 15_000 });
  await settled(page);
  const cards = page.locator('.board-hand-card');
  await page.mouse.move(5, 5);
  const rest = await cards.first().boundingBox();
  if (rest === null) throw new Error('no card box');
  // Nothing in the box to scroll to.
  expect(
    await page.locator('.board-hand-fan').evaluate((el) => el.scrollHeight - el.clientHeight),
  ).toBe(0);
  await cards.first().focus();
  await page.mouse.move(5, 5);
  await expect.poll(async () => (await cards.first().boundingBox())?.y).toBe(rest.y);
  expect(await page.locator('.board-hand-fan').evaluate((el) => el.scrollTop)).toBe(0);
  // The hand does not reach the battlefield: the cards start below the view of the table.
  const view = await page.locator('.u-view').boundingBox();
  if (view === null) throw new Error('no view box');
  expect(rest.y).toBeGreaterThanOrEqual(view.y + view.height);
});
