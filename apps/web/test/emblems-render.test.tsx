/**
 * Issue 84 (D-243), issue 783: the monarch, the Ring and the emblems are cards of the player's strip, grouped with the
 * player's other cards (commander damage, counters). These render the board over a started game whose view is given a
 * monarch, a Ring and emblems, and read the markup: no cards without any of them, a card for the monarch, two for two
 * emblems, the opponent's labelled as the opponent's, the groups in their order, and the preview of a card.
 */
import type { GameView, ObjectView } from '@commander-arena/engine';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { MONARCH_ID, MONARCH_TEXT, ringId, ringText } from '../src/game/designations';
import { GameHost } from '../src/game/host';
import { createAppStore } from '../src/store';
import { emblemCards } from '../src/ui/board/emblems';
import { PreviewPanel } from '../src/ui/board/PreviewPanel';
import type { PlayerCard } from '../src/ui/board/player-cards';
import { playerCardGroups } from '../src/ui/board/player-cards';
import { TableBoard } from '../src/ui/board/TableBoard';
import { StoreProvider } from '../src/ui/store-context';

type Store = ReturnType<typeof createAppStore>;

async function started(): Promise<Store> {
  const store = createAppStore({ client: new GameHost({ clock: () => 0 }) });
  await store
    .getState()
    .startGame({ seed: 11, humanDeck: 'white-knights', aiDeck: 'swamp-forest' });
  return store;
}

function emblem(id: ObjectView['id'], seat: number, text: string): ObjectView {
  return {
    id,
    owner: seat,
    controller: seat,
    zone: 'command',
    name: 'Emblem',
    manaCost: null,
    supertypes: [],
    types: [],
    subtypes: [],
    colors: [],
    power: null,
    toughness: null,
    oracleText: text,
    tapped: false,
    damage: 0,
    counters: {},
    isCommander: false,
    summoningSick: false,
    isToken: false,
    emblem: true,
    keywords: [],
    protector: null,
    support: 'supported',
    targets: [],
  };
}

interface Extras {
  readonly monarch?: number | null;
  readonly emblems?: Readonly<Record<number, readonly string[]>>;
  readonly ring?: Readonly<Record<number, number>>;
}

/** The started game's view with a monarch, emblems in the command zones and a Ring tempting a seat. */
function give(store: Store, extras: Extras): void {
  const snap = store.getState().snapshot;
  if (snap === null) throw new Error('no snapshot');
  const view: GameView = {
    ...snap.view,
    monarch: extras.monarch ?? null,
    dayNight: null,
    seats: snap.view.seats.map((s) => ({
      ...s,
      command: [
        ...s.command,
        ...(extras.emblems?.[s.id] ?? []).map((text, i) =>
          emblem(`o${900 + s.id * 10 + i}`, s.id, text),
        ),
      ],
      ...(extras.ring?.[s.id] === undefined ? {} : { ringTempted: extras.ring[s.id] }),
    })),
  };
  store.setState({ snapshot: { ...snap, view } });
}

const render = (store: Store, node: ReactNode) =>
  renderToStaticMarkup(
    <StoreProvider store={{ ...store, getInitialState: store.getState }}>{node}</StoreProvider>,
  );

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe('the emblem strip', () => {
  test('without a monarch, a Ring or an emblem, no strip is drawn', async () => {
    const store = await started();
    give(store, {});
    const html = render(store, <TableBoard />);
    expect(html).not.toContain('board-pcards');
    expect(html).not.toContain('data-emblem-kind');
    // The rows are still all there.
    expect(count(html, 'class="board-field-track"')).toBe(2);
  });

  test('the monarch is a small card in the strip of its player, with the text of CR 725.2', async () => {
    const store = await started();
    give(store, { monarch: 0 });
    const html = render(store, <TableBoard />);
    expect(count(html, 'data-emblem-kind="monarch"')).toBe(1);
    expect(html).toContain('data-player-cards="0"');
    expect(html).not.toContain('data-player-cards="1"');
    expect(html).toContain('aria-label="Your player cards"');
    expect(html).toContain('The Monarch');
    expect(html).toContain(
      'At the beginning of the monarch&#x27;s end step, that player draws a card.',
    );
    // The card is no permanent: it is no tile, cannot be dragged and is no target.
    expect(html).not.toMatch(/data-emblem-kind="monarch"[^>]*draggable/);
    expect(html).not.toContain('board-tile board-emblem');
  });

  test('two emblems are two cards, with their own words, and leave the command zone strip', async () => {
    const store = await started();
    give(store, {
      emblems: {
        0: ['Creatures you control get +1/+1.', "Spells you control can't be countered."],
      },
    });
    const html = render(store, <TableBoard />);
    expect(count(html, 'data-emblem-kind="emblem"')).toBe(2);
    expect(html).toContain('Creatures you control get +1/+1.');
    expect(html).toContain('can&#x27;t be countered.');
    // They are shown once: in the strip, not also as a commander chip: the two chips are the two commanders.
    expect(count(html, 'data-commander-chip=')).toBe(2);
  });

  test("the opponent's cards are in the opponent's strip and say whose they are", async () => {
    const store = await started();
    give(store, {
      monarch: 1,
      emblems: { 1: ['Creatures you control get +1/+1.'] },
      ring: { 1: 2 },
    });
    const html = render(store, <TableBoard />);
    expect(html).toContain('data-player-cards="1"');
    expect(html).not.toContain('data-player-cards="0"');
    expect(html).toContain('aria-label="Opponent&#x27;s player cards"');
    expect(count(html, 'data-emblem-owner="1"')).toBe(3);
    expect(html).toContain('The Monarch (opponent&#x27;s): ');
    expect(html).toContain('The Ring (opponent&#x27;s): ');
    expect(html).toContain('is-theirs');
    expect(html).not.toContain('board-pcard-emblem is-mine');
  });

  test('both players have their cards, each in their own strip', async () => {
    const store = await started();
    give(store, { monarch: 0, emblems: { 1: ['Creatures you control get +1/+1.'] } });
    const html = render(store, <TableBoard />);
    const mine = html.indexOf('data-mat-seat="0"');
    const theirs = html.indexOf('data-mat-seat="1"');
    expect(mine).toBeGreaterThan(-1);
    expect(theirs).toBeGreaterThan(-1);
    const stripMine = html.indexOf('data-player-cards="0"');
    const stripTheirs = html.indexOf('data-player-cards="1"');
    // Each player's cards sit inside their own mat's markup (the mats are one after the other).
    const [first, second] = mine < theirs ? [mine, theirs] : [theirs, mine];
    const inFirst = mine < theirs ? stripMine : stripTheirs;
    const inSecond = mine < theirs ? stripTheirs : stripMine;
    expect(inFirst).toBeGreaterThan(first);
    expect(inFirst).toBeLessThan(second);
    expect(inSecond).toBeGreaterThan(second);
  });
});

describe('the cards of the strip as data', () => {
  test('the initiative, the blessing, speed, the dungeon and day or night are cards of their own (issue 783)', async () => {
    const store = await started();
    give(store, { monarch: 0, ring: { 0: 3 } });
    const snap = store.getState().snapshot;
    if (snap === null) throw new Error('no view');
    const dungeon = {
      dungeon: 'tomb-of-annihilation',
      name: 'Tomb of Annihilation',
      room: 0,
      roomName: 'Trapped Entry',
      roomText: 'Each player loses 1 life.',
      bottom: false,
    } as unknown as NonNullable<GameView['seats'][number]['dungeon']>;
    const base: GameView = {
      ...snap.view,
      initiative: 0,
      dayNight: 'night',
      activeSeat: 0,
      seats: snap.view.seats.map((s) =>
        s.id === 0 ? { ...s, citysBlessing: true, speed: 4, dungeon } : { ...s, speed: 2 },
      ),
    };
    const faces = (cards: readonly PlayerCard[]) =>
      cards.map((c) => (c.kind === 'marker' ? c.face : c.kind));
    const mine = playerCardGroups(base, 0);
    expect(mine.map((g) => [g.id, faces(g.cards)])).toEqual([
      ['designations', ['monarch', 'The Initiative', "City's Blessing", 'Max Speed', 'ring']],
      ['dungeon', ['Tomb of Annihilation']],
      ['day-night', ['Night']],
    ]);
    expect(mine[1]?.cards[0]).toMatchObject({ note: 'Trapped Entry' });
    // Below max speed the card is the other face; day or night lies only on the active player's strip.
    const theirs = playerCardGroups(base, 1);
    expect(theirs.map((g) => [g.id, faces(g.cards)])).toEqual([
      ['designations', ['Start Your Engines!']],
    ]);
    expect(theirs[0]?.cards[0]).toMatchObject({ amount: 2 });
    // The Max Speed face prints its 4: no number over it.
    expect(mine[0]?.cards[3]).toMatchObject({ face: 'Max Speed', amount: null });
  });

  test('the Ring card says how many times it has tempted its player', async () => {
    const store = await started();
    give(store, { ring: { 0: 3 } });
    const html = render(store, <TableBoard />);
    expect(html).toContain('data-ring-tempted="3"');
  });

  test('no marker label is left by the life total', async () => {
    const store = await started();
    give(store, { monarch: 0, ring: { 0: 2 } });
    const html = render(store, <TableBoard />);
    for (const flag of [
      'board-flag-monarch',
      'board-flag-initiative',
      'board-flag-speed',
      'board-flag-dungeon',
    ]) {
      expect(html).not.toContain(flag);
    }
    // The Ring's flag of a Ring-bearer tile stays; the strip's life box has none.
    const life = html.slice(html.indexOf('board-life'), html.indexOf('board-life-total'));
    expect(life).not.toContain('board-flag-ring');
  });

  test('similar cards are grouped: commander damage, counters, designations, then emblems (issue 783)', async () => {
    const store = await started();
    give(store, { monarch: 0, ring: { 0: 1 }, emblems: { 0: ['A.'] } });
    const snap = store.getState().snapshot;
    if (snap === null) throw new Error('no view');
    const view: GameView = {
      ...snap.view,
      commanderDamage: { '0:c1': 4, '0:c2': 2, '1:c3': 0 },
      commanderDamageSources: { '0:c1': 1, '0:c2': 1 },
      commanderDamageNames: { '0:c1': 'Yargle' },
      seats: snap.view.seats.map((s) =>
        s.id === 0 ? { ...s, poison: 2, energy: 3, experience: 0 } : s,
      ),
    };
    const groups = playerCardGroups(view, 0);
    expect(groups.map((g) => [g.id, g.cards.map((c) => c.kind)])).toEqual([
      ['cmdr-damage', ['cmdr-damage', 'cmdr-damage']],
      ['counters', ['counter', 'counter']],
      ['designations', ['monarch', 'ring']],
      ['emblems', ['emblem']],
    ]);
    expect(groups[0]?.cards[0]).toMatchObject({ commander: 'Yargle', amount: 4, from: 1 });
    expect(groups[0]?.cards[1]).toMatchObject({ commander: null, amount: 2 });
    expect(groups[1]?.cards).toMatchObject([
      { counter: 'poison', amount: 2 },
      { counter: 'energy', amount: 3 },
    ]);
    // A player with none of them has no group, and so no zone.
    expect(playerCardGroups(view, 1)).toEqual([]);
  });

  test('the order is the monarch, the Ring, then the emblems of the command zone', async () => {
    const store = await started();
    give(store, { monarch: 0, ring: { 0: 3 }, emblems: { 0: ['A.', 'B.'] } });
    const view = store.getState().snapshot?.view;
    if (view === undefined) throw new Error('no view');
    expect(emblemCards(view, 0).map((c) => c.kind)).toEqual([
      'monarch',
      'ring',
      'emblem',
      'emblem',
    ]);
    expect(emblemCards(view, 1)).toEqual([]);
  });

  test('the Ring shows the abilities that are on at its count of temptations (CR 701.54c)', () => {
    expect(ringText(1)).toHaveLength(1);
    expect(ringText(2)).toHaveLength(2);
    expect(ringText(3)).toHaveLength(3);
    expect(ringText(4)).toHaveLength(4);
    expect(ringText(9)).toHaveLength(4);
    expect(ringText(1)[0]).toContain('legendary');
  });

  test('the monarch has the two inherent abilities of CR 725.2', () => {
    expect(MONARCH_TEXT).toHaveLength(2);
    expect(MONARCH_TEXT[1]).toContain('its controller becomes the monarch');
  });
});

describe('the preview of a card of the strip', () => {
  test('the monarch shows its words and whose it is', async () => {
    const store = await started();
    give(store, { monarch: 1 });
    store.getState().hover(MONARCH_ID);
    const html = render(store, <PreviewPanel />);
    expect(html).toContain('The Monarch');
    expect(html).toContain('Designation');
    expect(html).toContain('its controller becomes the monarch');
    expect(html).toContain('The opponent is the monarch');
  });

  test('the Ring shows the abilities that are on and how many times it has tempted', async () => {
    const store = await started();
    give(store, { ring: { 0: 2 } });
    store.getState().hover(ringId(0));
    const html = render(store, <PreviewPanel />);
    expect(html).toContain('The Ring');
    expect(html).toContain('Emblem — tempted 2 times');
    expect(html).toContain('draw a card, then discard a card');
    expect(html).not.toContain('sacrifices it at end of combat');
  });

  test('an emblem of the command zone shows as an Emblem', async () => {
    const store = await started();
    give(store, { emblems: { 0: ['Creatures you control get +1/+1.'] } });
    store.getState().hover('o900');
    const html = render(store, <PreviewPanel />);
    expect(html).toContain('Emblem');
    expect(html).toContain('Creatures you control get +1/+1.');
  });
});
