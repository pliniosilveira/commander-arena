/**
 * A permanent that became monstrous or renowned says so on its tile and in the preview (CR 701.37b
 * (Monstrosity), CR 702.112b (Renown)): the engine plays the ability, the board draws its view.
 * SYNTHETIC card data.
 */
import type { ObjectView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import { createAppStore } from '../src/store';
import { groupEqual } from '../src/ui/board/group';
import { PreviewPanel } from '../src/ui/board/PreviewPanel';
import { Tile } from '../src/ui/board/Tile';
import { StoreProvider } from '../src/ui/store-context';

const TOY = 'SYNTHETIC Spike Toy';
const KNIGHT = 'SYNTHETIC Renown Knight';

const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const game = (creature: string) =>
  scenario()
    .seat(0)
    .library(...LIBRARY)
    .battlefield(creature)
    .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

/** The tile and the preview of the creature in the game as it stands. */
async function draw(g: ReturnType<typeof game>, name: string) {
  const view = g.view(0);
  const creature = view.battlefield.find((o) => o.name === name);
  if (creature === undefined) throw new Error(`no ${name}`);
  const s = createAppStore({ client: new GameHost({ clock: () => 0 }) });
  await s.getState().startGame({ seed: 11, humanDeck: 'white-knights', aiDeck: 'swamp-forest' });
  const snap = s.getState().snapshot;
  if (snap === null) throw new Error('no snapshot');
  s.setState({ snapshot: { ...snap, view }, preview: { hovered: creature.id, revealed: [] } });
  const html = (node: React.ReactNode) =>
    renderToStaticMarkup(
      <StoreProvider store={{ ...s, getInitialState: () => s.getState() }}>{node}</StoreProvider>,
    );
  return {
    tile: html(<Tile object={creature} w={90} h={120} />),
    preview: html(<PreviewPanel />),
    creature,
  };
}

test('the tile, its label and the preview say monstrous once the ability has resolved', async () => {
  const g = game(TOY);
  const before = await draw(g, TOY);
  expect(before.tile).not.toContain('data-monstrous');
  expect(before.preview).toContain(TOY);
  expect(before.preview).not.toContain('Monstrous (CR 701.37)');

  g.act(0).activate(TOY, { pay: true });
  g.passAll();
  const after = await draw(g, TOY);
  expect(after.tile).toContain('data-monstrous="true"');
  expect(after.tile).toMatch(/aria-label="[^"]*, monstrous/);
  expect(after.preview).toContain('Monstrous (CR 701.37)');
});

test('the tile, its label and the preview say renowned once the creature has hit a player', async () => {
  const g = game(KNIGHT);
  const before = await draw(g, KNIGHT);
  expect(before.tile).not.toContain('data-renowned');
  expect(before.preview).toContain(KNIGHT);
  expect(before.preview).not.toContain('Renowned (CR 702.112)');

  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).attack([KNIGHT]);
  g.advanceTo('postcombatMain');
  const after = await draw(g, KNIGHT);
  expect(after.tile).toContain('data-renowned="true"');
  expect(after.tile).toMatch(/aria-label="[^"]*, renowned/);
  expect(after.preview).toContain('Renowned (CR 702.112)');
});

test('a monstrous or renowned creature never shares a tile with one that is not', async () => {
  const { creature } = await draw(game(TOY), TOY);
  const twin: ObjectView = { ...creature, id: 'o999' };
  expect(groupEqual([creature, twin])).toHaveLength(1);
  expect(groupEqual([creature, { ...twin, monstrous: true }])).toHaveLength(2);
  expect(groupEqual([creature, { ...twin, renowned: true }])).toHaveLength(2);
});
