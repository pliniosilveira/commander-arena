// "Suspend X" (CR 702.62a, 107.3d), "whenever a time counter is removed from this card while it's exiled" (CR 113.6b, 603.2c), "whenever an opponent plays a land" (CR 305.1),
// "reveal until ... put all other cards into your graveyard" (CR 701.20a, 404.1) and "if it's a land card ... otherwise, draw a card" (CR 701.20a, 121.1), on SYNTHETIC cards of three-seat games.
// The cards package checks that the real Oracle text lowers to these nodes.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { CardType } from '../src/characteristics';
import { validateCard } from '../src/index';
import { findLaterTriggers } from '../src/rules/later-triggers';
import { scenario } from '../src/testing/index';

const synthetic = (
  name: string,
  abilities: readonly Ability[],
  types: readonly CardType[] = ['creature'],
): CardDefinition =>
  singleFace({
    name,
    manaCost: ['3', 'U', 'U'],
    types,
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: name,
    ...(types.includes('creature') ? { power: 2, toughness: 2 } : {}),
    abilities,
  });

const SUSPENDER = synthetic('SYNTHETIC Chronicle', [
  {
    kind: 'keyword',
    keyword: { kind: 'suspend', count: 'X', cost: [{ kind: 'mana', symbols: ['X', '3', 'U'] }] },
  },
  {
    kind: 'triggered',
    trigger: { kind: 'removesCounterWhileExiled', counter: 'time', byAnyone: true },
    effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
  },
]);

const SPRAWL = synthetic(
  'SYNTHETIC Sprawl',
  [
    {
      kind: 'triggered',
      trigger: { kind: 'playsCard', who: 'opponent', landsOnly: true },
      optional: true,
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'choose', filter: { zone: 'hand', types: ['land'], controller: 'you' } },
        to: 'battlefield',
      },
    },
  ],
  ['enchantment'],
);

const KEEPER = synthetic('SYNTHETIC Keeper', [
  {
    kind: 'triggered',
    trigger: { kind: 'dies', what: { kind: 'this' } },
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'may', effect: { kind: 'exile', objects: { kind: 'thisCard' } } },
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: {
            kind: 'revealUntil',
            filter: { types: ['creature'] },
            put: 'battlefield',
            rest: 'graveyard',
          },
        },
      ],
    },
  },
]);

const UNEARTHER = singleFace({
  name: 'SYNTHETIC Grave Snatch',
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Exile target card from a graveyard.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'graveyard' } } }],
    effect: { kind: 'exile', objects: { kind: 'target', id: 't1' } },
  },
});

const DIVER = synthetic('SYNTHETIC Diver', [
  {
    kind: 'activated',
    cost: [{ kind: 'mana', symbols: ['1'] }],
    effect: {
      kind: 'revealTop',
      player: { kind: 'you' },
      ifMatches: { types: ['land'] },
      to: 'battlefield',
      tapped: true,
      otherwiseTo: 'draw',
    },
  },
]);

const ISLANDS = (n: number) => Array.from({ length: n }, () => 'Island');

describe('the cards are valid', () => {
  test('all of them', () => {
    for (const card of [SUSPENDER, SPRAWL, KEEPER, DIVER]) expect(validateCard(card)).toEqual([]);
  });

  test('suspend X needs an {X}, and an {X} needs suspend X', () => {
    const of = (count: number | 'X', symbols: string[]) =>
      validateCard(
        synthetic('SYNTHETIC Bad', [
          {
            kind: 'keyword',
            keyword: { kind: 'suspend', count, cost: [{ kind: 'mana', symbols }] },
          },
        ]),
      );
    expect(of('X', ['3', 'U']).length).toBeGreaterThan(0);
    expect(of(2, ['X', 'U']).length).toBeGreaterThan(0);
  });
});

describe('suspend X (CR 702.62a, 107.3d)', () => {
  const start = (islands: number) =>
    scenario({ seats: 3 })
      .define(SUSPENDER)
      .seat(0)
      .hand(SUSPENDER.name)
      .battlefield(...ISLANDS(islands))
      .library(...ISLANDS(12))
      .seat(1)
      .library(...ISLANDS(12))
      .seat(2)
      .library(...ISLANDS(12))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('X cannot be 0: not offered when only X = 0 could be paid', () => {
    const g = start(4);
    expect(g.act(0).try.suspend(SUSPENDER.name).ok).toBe(false);
  });

  test('X is chosen from 1 to what can be paid, can be taken back, and gives X time counters', () => {
    const g = start(7);
    g.act(0).suspend(SUSPENDER.name);
    const d = g.state.pending;
    expect(d).toMatchObject({ kind: 'chooseX', purpose: 'suspend', min: 1, max: 3 });
    g.act(0).cancel();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone(SUSPENDER.name, 'hand', { seat: 0 });
    g.act(0).suspend(SUSPENDER.name);
    g.act(0).chooseX(2);
    expect(g.state.pending).toMatchObject({ kind: 'payMana', totalCost: ['2', '3', 'U'] });
    g.act(0).payAuto();
    g.expect.zone(SUSPENDER.name, 'exile', { seat: 0 });
    const card = g.state.exile.map((id) => g.state.objects[id])[0];
    expect(card?.counters.time).toBe(2);
  });

  test('each counter removed draws a card, and the last one casts it for free', () => {
    const g = start(7);
    g.act(0).suspend(SUSPENDER.name);
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    const hand = () => g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('upkeep', { turn: 6 });
    let before = hand();
    g.passAll();
    expect(hand()).toBe(before + 1);
    g.advanceTo('upkeep', { turn: 9 });
    before = hand();
    g.passAll();
    // The last counter: the draw and the cast trigger together, and their controller orders them (either order, Scryfall ruling).
    if (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    expect(hand()).toBe(before + 1);
    g.expect.zone(SUSPENDER.name, 'battlefield', { seat: 0 });
  });

  test('it triggers once for each counter, whoever removes it', () => {
    const g = start(7);
    g.act(0).suspend(SUSPENDER.name);
    g.act(0).chooseX(3);
    g.act(0).payAuto();
    const [id] = g.state.exile;
    if (id === undefined) throw new Error('not exiled');
    const found = findLaterTriggers(g.state, [
      { kind: 'counterRemoved', object: id, counter: 'time', count: 2, by: 1 },
      { kind: 'counterRemoved', object: id, counter: 'charge', count: 1 },
    ]);
    expect(found.map((t) => t.controller)).toEqual([0, 0]);
  });
});

describe('an opponent plays a land (CR 305.1)', () => {
  const start = (active: 0 | 1 | 2) =>
    scenario({ seats: 3 })
      .define(SPRAWL)
      .seat(0)
      .battlefield(SPRAWL.name)
      .hand('Forest')
      .library(...ISLANDS(5))
      .seat(1)
      .hand('Mountain')
      .library(...ISLANDS(5))
      .seat(2)
      .hand('Plains')
      .library(...ISLANDS(5))
      .at('precombatMain', { active, turn: 3 })
      .build();

  test.each([
    [1, 'Mountain'],
    [2, 'Plains'],
  ] as const)('seat %i playing a land offers a land of the hand', (seat, land) => {
    const g = start(seat);
    g.act(seat).playLand(land);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
  });

  test('it may be declined', () => {
    const g = start(1);
    g.act(1).playLand('Mountain');
    g.passAll();
    g.act(0).decline();
    g.expect.zone('Forest', 'hand', { seat: 0 });
  });

  test('an opponent casting a spell is not playing a land', () => {
    const g = scenario({ seats: 3 })
      .define(SPRAWL)
      .seat(0)
      .battlefield(SPRAWL.name)
      .hand('Forest')
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 2 }], pay: true });
    expect(g.state.stack).toHaveLength(1);
  });

  test('the controller playing a land does not trigger it', () => {
    const g = start(0);
    g.act(0).playLand('Forest');
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.pending?.kind).toBe('priority');
  });
});

describe('reveal until a creature, the rest into the graveyard (CR 701.20a, 404.1)', () => {
  const die = () => {
    const g = scenario({ seats: 3 })
      .define(KEEPER)
      .seat(0)
      .battlefield(KEEPER.name, 'Mountain')
      .hand('Lightning Bolt')
      .library('Forest', 'Mountain', 'Grizzly Bears', 'Island')
      .seat(1)
      .library(...ISLANDS(5))
      .seat(2)
      .library(...ISLANDS(5))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [KEEPER.name], pay: true });
    g.passAll();
    g.passAll();
    return g;
  };

  test('exiling it reveals until the creature; the other cards go to the graveyard', () => {
    const g = die();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(KEEPER.name, 'exile', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.library).toHaveLength(1);
  });

  test('a card that has left the graveyard cannot be exiled, so nothing is revealed (Scryfall ruling)', () => {
    const g = scenario({ seats: 3 })
      .define(KEEPER)
      .define(UNEARTHER)
      .seat(0)
      .battlefield(KEEPER.name, 'Mountain')
      .hand('Lightning Bolt')
      .library('Grizzly Bears')
      .seat(1)
      .hand(UNEARTHER.name)
      .battlefield('Island')
      .library(...ISLANDS(5))
      .seat(2)
      .library(...ISLANDS(5))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [KEEPER.name], pay: true });
    // All three pass once, so only Lightning Bolt resolves and the dies trigger waits on the stack.
    g.pass().pass().pass();
    g.act(0).pass();
    g.act(1).cast(UNEARTHER.name, { targets: [KEEPER.name], pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'library', { seat: 0 });
  });

  test('declining reveals nothing', () => {
    const g = die();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(KEEPER.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.library).toHaveLength(4);
  });
});

describe('a land goes onto the battlefield tapped, otherwise a card is drawn (CR 701.20a, 121.1)', () => {
  const use = (...library: string[]) => {
    const g = scenario({ seats: 3 })
      .define(DIVER)
      .seat(0)
      .battlefield(DIVER.name, 'Mountain')
      .library(...library)
      .seat(1)
      .library(...ISLANDS(5))
      .seat(2)
      .library(...ISLANDS(5))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(DIVER.name, { pay: true });
    g.passAll();
    return g;
  };

  test('a land card enters tapped and nothing is drawn', () => {
    const g = use('Forest', 'Island');
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    const forest = g.state.battlefield.map((id) => g.state.objects[id]).find((o) => o?.tapped && o);
    expect(forest).toBeDefined();
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });

  test('another card is drawn', () => {
    const g = use('Grizzly Bears', 'Island');
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });

  test('with an empty library no land is revealed, so the draw is attempted and the player loses (CR 704.5b)', () => {
    const g = use();
    expect(g.state.seats[0]?.hasLost).toBe(true);
  });
});
