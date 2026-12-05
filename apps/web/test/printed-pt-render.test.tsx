/**
 * The battlefield tile marks a power or toughness that differs from the printed one (`printed-pt.ts`, `StatBadge.tsx`): the number is
 * marked up or down, and the printed values are in the badge's tooltip and in the tile's label, so the colour is not the only sign.
 * SYNTHETIC cards.
 */
import { readFileSync } from 'node:fs';
import type { StoredCard } from '@commander-arena/cards';
import type { ObjectView } from '@commander-arena/engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import { createAppStore } from '../src/store';
import { setGameImages } from '../src/ui/board/deck-images';
import { Tile } from '../src/ui/board/Tile';
import { StoreProvider } from '../src/ui/store-context';

const bear = {
  name: 'SYNTHETIC Bear',
  faces: [{ name: 'SYNTHETIC Bear', power: '2', toughness: '2', imageUris: null }],
} as unknown as StoredCard;

function creature(over: Partial<ObjectView> = {}): ObjectView {
  return {
    id: 'o1',
    owner: 0,
    controller: 0,
    zone: 'battlefield',
    name: 'SYNTHETIC Bear',
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['G'],
    power: 2,
    toughness: 2,
    oracleText: '',
    tapped: false,
    damage: 0,
    counters: {},
    isCommander: false,
    summoningSick: false,
    isToken: false,
    keywords: [],
    protector: null,
    support: 'supported',
    targets: [],
    ...over,
  } as ObjectView;
}

const store = createAppStore({ client: new GameHost({ clock: () => 0 }) });
const tile = (o: ObjectView, count = 1) =>
  renderToStaticMarkup(
    <StoreProvider store={{ ...store, getInitialState: store.getState }}>
      <Tile object={o} w={160} h={144} count={count} />
    </StoreProvider>,
  );

/** The badge of the tile: its opening tag and what is inside. */
const badge = (html: string): string =>
  /<span class="board-stat board-stat-pt"[^>]*>.*?<\/span>(?=<\/span>)/u.exec(html)?.[0] ?? '';

describe('power and toughness against the printed ones, on the tile', () => {
  test('a number above the printed one is marked up, and only that number', () => {
    setGameImages([[bear], []]);
    const html = tile(creature({ power: 4 }));
    expect(badge(html)).toContain('<span data-pt="up">4</span>/2');
    expect(badge(html)).toContain('title="Printed 2/2"');
    expect(html).toContain('aria-label="SYNTHETIC Bear, 4/2, printed 2/2"');
  });

  test('a number below the printed one is marked down', () => {
    setGameImages([[bear], []]);
    const html = tile(creature({ power: 1, toughness: 1, tapped: true }));
    expect(badge(html)).toContain('<span data-pt="down">1</span>/<span data-pt="down">1</span>');
    expect(html).toContain('aria-label="SYNTHETIC Bear, 1/1, printed 2/2, tapped"');
  });

  test('the printed values are marked as printed, so the whole card shows its own box', () => {
    setGameImages([[bear], []]);
    const html = tile(creature());
    expect(badge(html)).toBe(
      '<span class="board-stat board-stat-pt" data-as-printed="" data-chars="3">2/2</span>',
    );
    expect(html).toContain('aria-label="SYNTHETIC Bear, 2/2"');
    expect(html).not.toContain('data-pt');
  });

  test('a card whose printed values the app does not know is never marked', () => {
    setGameImages([[], []]);
    const html = tile(creature({ power: 9, toughness: 9 }));
    expect(badge(html)).toBe('<span class="board-stat board-stat-pt" data-chars="3">9/9</span>');
    expect(html).toContain('aria-label="SYNTHETIC Bear, 9/9"');
  });

  test('a printed star is never the same as a number', () => {
    const star = {
      name: 'SYNTHETIC Bear',
      faces: [{ name: 'SYNTHETIC Bear', power: '*', toughness: '*', imageUris: null }],
    } as unknown as StoredCard;
    setGameImages([[star], []]);
    const html = tile(creature({ power: 29, toughness: 29 }));
    expect(badge(html)).toBe('<span class="board-stat board-stat-pt" data-chars="5">29/29</span>');
  });

  test('damage on a creature with its printed values keeps the badge drawn', () => {
    setGameImages([[bear], []]);
    expect(badge(tile(creature({ damage: 1 })))).not.toContain('data-as-printed');
  });

  test('the badge says how many characters it holds, so a long number steps down a size', () => {
    setGameImages([[bear], []]);
    expect(badge(tile(creature({ power: 13, toughness: 13 })))).toContain('data-chars="5"');
    expect(badge(tile(creature({ power: 10, toughness: 2 })))).toContain('data-chars="4"');
  });

  test('a pile of equal permanents says it once, for all of them', () => {
    setGameImages([[bear], []]);
    const html = tile(creature({ toughness: 3 }), 3);
    expect(badge(html)).toContain('2/<span data-pt="up">3</span>');
    expect(html).toContain('aria-label="3 SYNTHETIC Bear, 2/3, printed 2/2"');
  });

  test('a damaged creature keeps its damage mark and the tile stays marked damaged', () => {
    setGameImages([[bear], []]);
    const html = tile(creature({ power: 4, damage: 1 }));
    expect(html).toContain('is-damaged');
    expect(html).toContain('aria-label="SYNTHETIC Bear, 4/2, printed 2/2, 1 damage"');
  });
});

describe('the colours', () => {
  const css = readFileSync(new URL('../src/ui/board/board.css', import.meta.url), 'utf8');
  const tokens = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

  test('up and down have a colour of their own in both themes', () => {
    expect(css).toMatch(/\.board-stat-pt \[data-pt="up"\]\s*\{\s*color: var\(--stat-up\)/u);
    expect(css).toMatch(/\.board-stat-pt \[data-pt="down"\]\s*\{\s*color: var\(--stat-down\)/u);
    const light = tokens.slice(tokens.indexOf(':root[data-theme="light"]'));
    for (const name of ['--stat-up:', '--stat-down:']) {
      expect(tokens.slice(0, tokens.indexOf(':root[data-theme="light"]'))).toContain(name);
      expect(light.slice(0, light.indexOf('}'))).toContain(name);
    }
  });

  test('damage still paints the whole badge red, over up and down', () => {
    const damaged = css.indexOf('.board-tile.is-damaged .board-stat-pt [data-pt]');
    expect(damaged).toBeGreaterThan(css.indexOf('.board-stat-pt [data-pt="down"]'));
    expect(css.slice(damaged, css.indexOf('}', damaged))).toContain('color: inherit');
  });
});
