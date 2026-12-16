import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import { createAppStore } from '../src/store';
import { PreviewPanel } from '../src/ui/board/PreviewPanel';
import { TableBoard } from '../src/ui/board/TableBoard';
import { type Interaction, InteractionProvider, NO_INTERACTION } from '../src/ui/interaction';
import { StoreProvider } from '../src/ui/store-context';
import { playThrough } from './bot';

const options = { seed: 11, humanDeck: 'white-knights', aiDeck: 'swamp-forest' };

async function gameAfter(clicks: number) {
  const store = createAppStore({ client: new GameHost({ clock: () => 0 }) });
  await store.getState().startGame(options);
  if (clicks > 0) await playThrough(store, clicks);
  return store;
}

/**
 * zustand renders the server snapshot from `getInitialState`, which ignores later updates; the
 * wrapper makes the current state the one that renders.
 */
function render(store: Awaited<ReturnType<typeof gameAfter>>, node: ReactNode, ix?: Interaction) {
  const tree =
    ix === undefined ? node : <InteractionProvider value={ix}>{node}</InteractionProvider>;
  return renderToStaticMarkup(
    <StoreProvider store={{ ...store, getInitialState: store.getState }}>{tree}</StoreProvider>,
  );
}

function attr(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`${name}="([^"]+)"`, 'g'))].map((m) => m[1] ?? '');
}

describe('Board, the active player (D-153)', () => {
  const withActive = (store: Awaited<ReturnType<typeof gameAfter>>, activeSeat: number) => {
    const snap = store.getState().snapshot;
    if (snap === null) throw new Error('no snapshot');
    store.setState({ snapshot: { ...snap, view: { ...snap.view, activeSeat, prioritySeat: 1 } } });
  };

  test("the viewer's turn marks their strip, battlefield and hand; the other area stays idle", async () => {
    const store = await gameAfter(0);
    withActive(store, 0);
    const html = render(store, <TableBoard />);
    expect(html).toContain('aria-label="Your battlefield, your turn"');
    expect(html).toContain('aria-label="Opponent&#x27;s battlefield"');
    expect(html).toMatch(/board-field board-field-me is-active-area/);
    expect(html).toMatch(/board-field board-field-opp is-idle-area/);
    expect(html).toMatch(/board-strip board-strip-me is-active is-active-area/);
    expect(html).toMatch(/board-strip board-strip-opp is-idle-area/);
    expect(html).toMatch(/board-hand is-active-area/);
    // The strip has no "Turn" and "Priority" badges: the border marks the turn.
    expect(html).not.toContain('board-flag-turn');
    expect(html).not.toContain('board-flag-priority');
  });

  test("the opponent's turn moves the highlight to their area and takes it off the hand", async () => {
    const store = await gameAfter(0);
    withActive(store, 1);
    const html = render(store, <TableBoard />);
    expect(html).toContain('aria-label="Opponent&#x27;s battlefield, opponent&#x27;s turn"');
    expect(html).toContain('aria-label="Your battlefield"');
    expect(html).toMatch(/board-field board-field-opp is-active-area/);
    expect(html).toMatch(/board-field board-field-me is-idle-area/);
    expect(html).toMatch(/board-strip board-strip-opp is-active is-active-area/);
    expect(html).toMatch(/board-hand is-idle-area/);
    expect(html).not.toMatch(/board-hand is-active-area/);
  });

  test('the log says whose turn begins and its round', async () => {
    const store = await gameAfter(24);
    const lines = store
      .getState()
      .log.filter((e) => /turn \d+ begins\.$/.test(e.text))
      .map((e) => e.text);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines[0]).toMatch(/^(Your|Opponent's) turn 1 begins\.$/);
    // Two players: the second turn of the game is still round 1.
    if (lines.length > 1) expect(lines[1]).toMatch(/^(Your|Opponent's) turn 1 begins\.$/);
  });
});

describe('Board', () => {
  test('draws strips, hand and battlefield with the ids other panels look up', async () => {
    const store = await gameAfter(24);
    const view = store.getState().snapshot?.view;
    if (view === undefined) throw new Error('no view');
    expect(view.battlefield.length).toBeGreaterThan(0);

    const html = render(store, <TableBoard />);
    const ids = new Set(attr(html, 'data-object-id'));
    for (const card of view.seats[0]?.hand ?? []) expect(ids.has(card.id)).toBe(true);
    for (const permanent of view.battlefield) expect(ids.has(permanent.id)).toBe(true);
    expect(attr(html, 'data-seat').sort()).toEqual(['0', '1']);
  });

  test('the opponent hand is only a count: no card of it is drawn or named', async () => {
    const store = await gameAfter(24);
    const view = store.getState().snapshot?.view;
    const opponent = view?.seats[1];
    if (view === undefined || opponent === undefined) throw new Error('no view');
    expect(opponent.hand).toBeNull();
    const html = render(store, <TableBoard />);
    expect(html).toContain(`aria-label="${opponent.handCount} cards in hand"`);
    const drawn = new Set(attr(html, 'data-object-id'));
    const knownToViewer = new Set<string>([
      ...view.battlefield.map((o) => o.id),
      ...view.exile.map((o) => o.id),
      ...view.seats
        .flatMap((s) => [...s.graveyard, ...s.command, ...(s.hand ?? [])])
        .map((o) => o.id),
    ]);
    for (const id of drawn) expect(knownToViewer.has(id)).toBe(true);
  });

  test('the strips show life, the command zone and the three piles; an empty graveyard and exile keep their places', async () => {
    const store = await gameAfter(0);
    const html = render(store, <TableBoard />);
    expect(html).toContain('board-life-total');
    expect(html.match(/aria-label="Library, \d+ cards"/g)).toHaveLength(2);
    // Nothing is in a graveyard or in exile yet: their places stay, empty, so the column does not move.
    expect(html.match(/data-zone-name="Graveyard"/g)).toHaveLength(2);
    expect(html).toContain('Open You exile, 0 cards');
    // An empty graveyard or exile is an outlined slot with its count, without the picture of a card back.
    const emptyPiles = [
      ...html.matchAll(/<button[^>]*aria-label="Open [^"]*, 0 cards"[^>]*>.*?<\/button>/g),
    ].map((m) => m[0]);
    expect(emptyPiles).toHaveLength(4);
    for (const pile of emptyPiles) {
      expect(pile).toMatch(/class="board-pile board-zone-btn is-empty"/);
      expect(pile).not.toContain('board-pile-back');
    }
    // The command zone: its button, each commander's card, and beside it the cast count and cost now.
    expect(html).toContain('Open You command zone');
    expect(html.match(/data-cmdr-casts="0"/g)).toHaveLength(2);
    expect(html).toContain('0 times');
    expect(html).not.toContain('board-cmdr-name');
    // No commander damage dealt yet: none is shown beside the tax.
    expect(html).not.toContain('data-cmdr-dealt');
    expect(html.match(/data-commander-chip="\d"/g)).toHaveLength(2);
    expect(html).toContain('Commander Isamaru, Hound of Konda');
    expect(html).toContain('Commander Yargle, Glutton of Urborg');
    // The info button opens the popup.
    expect(html.match(/data-commander-info="\d"/g)).toHaveLength(2);
    expect(html).not.toContain('cmdr-info');
  });

  test('the interaction contract drives glow, selection and dimming', async () => {
    const store = await gameAfter(0);
    const view = store.getState().snapshot?.view;
    const [first, second, third] = view?.seats[0]?.hand ?? [];
    if (first === undefined || second === undefined || third === undefined) throw new Error('hand');
    const html = render(store, <TableBoard />, {
      ...NO_INTERACTION,
      clickable: new Set([first.id]),
      selected: new Set([second.id]),
      clickableSeats: new Set([1]),
      dimOthers: true,
      badge: (id) => (id === first.id ? 'Target' : null),
    });
    const card = (id: string) =>
      html.split('<button').find((chunk) => chunk.includes(`data-object-id="${id}"`)) ?? '';
    expect(card(first.id)).toContain('is-clickable');
    expect(card(first.id)).toContain('Target');
    expect(card(second.id)).toContain('is-selected');
    expect(card(third.id)).toContain('is-dimmed');
    const seat = (n: number) =>
      html.split('<button').find((chunk) => chunk.includes(`data-seat="${n}"`)) ?? '';
    expect(seat(1)).toContain('is-clickable');
    expect(seat(0)).toContain('is-dimmed');
  });

  test('the command zone draws only a commander in it: one on the battlefield leaves a slot, its cast count beside it', async () => {
    const store = await gameAfter(0);
    const snap = store.getState().snapshot;
    const me = snap?.view.seats[0];
    const commander = me?.command[0];
    if (snap === null || me === undefined || commander === undefined) throw new Error('commander');
    const chip = (html: string) =>
      html.split('<div').find((chunk) => chunk.includes('data-commander-chip="0"')) ?? '';
    const ix = { ...NO_INTERACTION, clickable: new Set([commander.id]) };
    // In the command zone and castable: the chip lights up.
    expect(chip(render(store, <TableBoard />, ix))).toContain('is-clickable');
    // On the battlefield with an ability that can be activated, the card lights up there, the zone does not.
    const onField = { ...commander, zone: 'battlefield' as const };
    store.setState({
      snapshot: {
        ...snap,
        view: {
          ...snap.view,
          battlefield: [...snap.view.battlefield, onField],
          seats: snap.view.seats.map((s) => (s.id === 0 ? { ...s, command: [] } : s)),
        },
      },
    });
    const html = render(store, <TableBoard />, ix);
    // The zone no longer draws the card: an empty slot beside the tax, and the card's one tile on the battlefield.
    expect(chip(html)).toBe('');
    expect(html).toContain('board-cmdr-slot');
    // The slot is empty, like an empty pile: no picture of a card back in it.
    expect(html).toMatch(/class="board-cmdr-card board-cmdr-slot" aria-hidden="true"><\/span>/);
    expect(html).not.toContain(`aria-label="Commander ${commander.name}`);
    expect(html.split(`data-object-id="${commander.id}"`).length - 1).toBe(1);
    // Never cast from the command zone (it was put onto the battlefield): the column beside the slot says so.
    expect(html).toContain('data-cmdr-casts="0"');
    expect(html).toContain('0 times');
    // Cast twice: the column keeps the count and the cost with the tax, though the card is elsewhere.
    const twice = store.getState().snapshot;
    if (twice === null) throw new Error('snapshot');
    store.setState({
      snapshot: {
        ...twice,
        view: {
          ...twice.view,
          seats: twice.view.seats.map((s) =>
            s.id === 0
              ? {
                  ...s,
                  commanderTax: Object.fromEntries(Object.keys(s.commanderTax).map((k) => [k, 4])),
                }
              : s,
          ),
        },
      },
    });
    const cast = render(store, <TableBoard />, ix);
    expect(cast).toContain('data-cmdr-casts="2"');
    expect(cast).toContain('2 times');
    expect(cast).toContain('data-cmdr-tax="4"');
  });

  test('without a game it says so instead of crashing', () => {
    const store = createAppStore({ client: new GameHost({ clock: () => 0 }) });
    const html = render(store, <TableBoard />);
    expect(html).toContain('No game in progress');
  });
});

describe('PreviewPanel', () => {
  test('draws nothing while there is nothing to read', async () => {
    const store = await gameAfter(0);
    const html = render(store, <PreviewPanel />);
    expect(html).not.toContain('Card preview');
  });

  test('a hovered card shows in full with its current state', async () => {
    const store = await gameAfter(24);
    const view = store.getState().snapshot?.view;
    const creature = view?.battlefield.find((o) => o.types.includes('creature'));
    if (creature === undefined) throw new Error('no creature on the battlefield');
    store.getState().hover(creature.id);
    const html = render(store, <PreviewPanel />);
    expect(html).toContain(creature.name.replace("'", '&#x27;'));
    expect(html).toContain(`${creature.power}/${creature.toughness}`);
    expect(html).toContain(`data-preview-id="${creature.id}"`);
  });

  test('a player action closes the preview', async () => {
    const store = await gameAfter(24);
    const view = store.getState().snapshot?.view;
    const a = view?.battlefield[0];
    if (a === undefined) throw new Error('need a permanent');
    store.getState().hover(a.id);
    expect(render(store, <PreviewPanel />)).toContain(`data-preview-id="${a.id}"`);
    await store.getState().act({ kind: 'pass' });
    expect(store.getState().preview.hovered).toBeNull();
    expect(store.getState().preview.revealed).toEqual([]);
  });

  describe('the companion (SPEC 5.8, 10)', () => {
    const SPIDER = {
      name: 'SYNTHETIC Companion Spider',
      manaCost: ['2', 'G'],
      supertypes: [],
      types: ['creature'],
      subtypes: ['Spider'],
      colors: ['G'],
      power: 2,
      toughness: 4,
      oracleText: 'Reach',
    } as const;
    const withCompanions = async (mine: boolean, theirs: boolean) => {
      const store = await gameAfter(0);
      const snap = store.getState().snapshot;
      if (snap === null) throw new Error('no snapshot');
      const seats = snap.view.seats.map((seat) => ({
        ...seat,
        companion: { ...SPIDER, brought: seat.id === snap.view.viewer ? mine : theirs },
      }));
      store.setState({ snapshot: { ...snap, view: { ...snap.view, seats } } });
      return store;
    };

    test('each strip shows its companion with the state it is in; nothing for a deck without one', async () => {
      const store = await withCompanions(false, true);
      const html = render(store, <TableBoard />);
      expect(html).toContain('aria-label="Your companion SYNTHETIC Companion Spider, Companion"');
      expect(html).toContain(
        'aria-label="The opponent&#x27;s companion SYNTHETIC Companion Spider, Used: brought into the game"',
      );
      expect(html).toContain('data-companion-brought="false"');
      expect(html).toContain('data-companion-brought="true"');
      expect(render(await gameAfter(0), <TableBoard />)).not.toContain('data-companion');
    });

    test('hovering the chip shows the card in the preview panel, with its state', async () => {
      const store = await withCompanions(false, false);
      store.getState().hover('o-10');
      const html = render(store, <PreviewPanel />);
      expect(html).toContain('SYNTHETIC Companion Spider');
      expect(html).toContain('Your companion, outside the game');
      expect(html).toContain('for {3}');
      store.getState().hover(null);
      const used = await withCompanions(true, false);
      used.getState().hover('o-10');
      expect(render(used, <PreviewPanel />)).toContain('was brought into the game');
    });
  });

  test('an object that is no longer visible draws nothing', async () => {
    const store = await gameAfter(0);
    store.getState().hover('o999999');
    const html = render(store, <PreviewPanel />);
    expect(html).toBe('');
  });
});
