// Blunder suite, cards given away for little: one replayed game against the Claude opponent showed the built-in agent, which
// answers what the plan leaves open, discard its spells and keep lands it had no use for, return a land search from its
// graveyard with ten lands in play, and spend removal in combat on a creature that was not in it, because the attacker had
// hexproof and it never read that. The cards are SYNTHETIC.
//
// Convention of the blunder suite: a case the agent gets right today is a plain `test`; a case it gets wrong today is
// `test.fails` with a one-line comment saying what it does instead. A case is never weakened to make it pass.
import type { CardDefinition, Effect } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { askHeuristic } from '../heuristic-helpers';
import { blunderAgent, nameOf, playUntilPass } from './drive';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const HEXPROOF = 'SYNTHETIC Hexproof Bear'; // 2/2
const BEARS = 'Grizzly Bears'; // 2/2 for two mana
const LIBRARY = { count: 10 } as const;
const T1 = { kind: 'target', id: 't1' } as const;

const card = (
  name: string,
  manaCost: string[],
  type: 'instant' | 'sorcery' | 'creature',
  oracleText: string,
  rest: object,
): CardDefinition =>
  ({
    oracleId: null,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost,
        supertypes: [],
        types: [type],
        subtypes: [],
        colors: [],
        power: type === 'creature' ? 1 : null,
        toughness: type === 'creature' ? 1 : null,
        loyalty: null,
        defense: null,
        oracleText,
        abilities: [],
        spell: null,
        ...rest,
      },
    ],
    colorIdentity: [],
    support: 'supported',
  }) as CardDefinition;

/** SYNTHETIC: "Destroy target permanent. Its controller creates a 3/3 colorless Ox creature token." */
const TRADE = card(
  'SYNTHETIC Unkind Trade',
  ['2'],
  'instant',
  'Destroy target permanent. Its controller creates a 3/3 colorless Ox creature token.',
  {
    spell: {
      targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'battlefield' } } }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'destroy', objects: T1 },
          {
            kind: 'createToken',
            token: {
              kind: 'custom',
              definition: {
                name: 'Ox',
                manaCost: null,
                supertypes: [],
                types: ['creature'],
                subtypes: ['Ox'],
                colors: [],
                power: 3,
                toughness: 3,
                loyalty: null,
                defense: null,
                oracleText: '',
                abilities: [],
              },
            },
            count: 1,
            controller: { kind: 'controllerOf', of: T1 },
          },
        ],
      } as Effect,
    },
  },
);

/** SYNTHETIC: a 1/1 with "When this creature enters, return target card from your graveyard to your hand." */
const RECALLER = card(
  'SYNTHETIC Recaller',
  ['2'],
  'creature',
  'When this creature enters, return target card from your graveyard to your hand.',
  {
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        targets: [
          { id: 't1', what: { kind: 'object', filter: { zone: 'graveyard', controller: 'you' } } },
        ],
        effect: { kind: 'moveToZone', objects: T1, to: 'hand' },
      },
    ],
  },
);

/** SYNTHETIC: "Search your library for a basic land card, put it into your hand, then shuffle." (its effect is not read here) */
const SURVEYOR = card(
  'SYNTHETIC Survey',
  ['4'],
  'sorcery',
  'Search your library for a basic land card, put it into your hand, then shuffle.',
  { spell: { targets: [], effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } } },
);

const forests = (n: number): string[] => Array.from({ length: n }, () => 'Forest');

describe('the discard at the end of the turn', () => {
  /** The cards seat 0 discards from `hand` in its cleanup step, with `lands` Forests. */
  async function discarded(hand: string[], lands: number): Promise<string[]> {
    const g = scenario()
      .define(SURVEYOR)
      .seat(0)
      .hand(...hand)
      .battlefield(...forests(lands))
      .library('Forest', LIBRARY)
      .seat(1)
      .library('Forest', LIBRARY)
      .at('end', { active: 0 })
      .build();
    g.pass();
    g.pass();
    expect(g.state.pending?.kind).toBe('discard');
    const names = new Map(g.view(0).seats[0]?.hand?.map((o) => [o.id, o.name]));
    const action = await askHeuristic(g, blunderAgent());
    if (action.kind !== 'chooseCards') throw new Error(`chooseCards expected: ${action.kind}`);
    return action.objects.map((id) => names.get(id) ?? '?').sort();
  }

  test('with ten lands in play the lands go, not the creatures', async () => {
    // Every card of the hand can be cast with the lands in play: a fourth land in hand does nothing.
    const hand = [V5, V3, V3, BEARS, BEARS, V1, ...forests(4)];
    expect(await discarded(hand, 10)).toEqual(forests(3));
  });

  test('a land search is no better than a land then', async () => {
    const hand = [V5, V3, V3, BEARS, BEARS, V1, SURVEYOR.name, 'Forest'];
    expect(await discarded(hand, 10)).toEqual([SURVEYOR.name]);
  });

  test('with three lands in play and a five-drop in hand the lands stay', async () => {
    // The exception: the lands are what casts the hand.
    const hand = [V5, V5, V3, V3, BEARS, V1, 'Forest', 'Forest'];
    expect(await discarded(hand, 3)).not.toContain('Forest');
  });
});

describe('a card returned from the graveyard to the hand', () => {
  /** The card of `graveyard` the Recaller returns, with `lands` Forests in play. */
  async function returned(graveyard: string[], lands: number): Promise<string> {
    const g = scenario()
      .define(RECALLER)
      .define(SURVEYOR)
      .seat(0)
      .hand(RECALLER.name)
      .battlefield(...forests(lands))
      .landsPlayed(1)
      .graveyard(...graveyard)
      .library('Forest', LIBRARY)
      .seat(1)
      .library('Forest', LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(RECALLER.name, { pay: true });
    g.pass();
    g.pass();
    expect(g.state.pending?.kind).toBe('targets');
    const action = await askHeuristic(g, blunderAgent());
    if (action.kind !== 'chooseTargets') throw new Error(`chooseTargets expected: ${action.kind}`);
    const t = action.targets[0];
    return t?.kind === 'object' ? nameOf(g, t.id) : 'none';
  }

  test('the best creature comes back, not the smallest card', async () => {
    expect(await returned([V1, BEARS, V5], 8)).toBe(V5);
  });

  test('with ten lands in play a spell comes back before a land search', async () => {
    expect(await returned([SURVEYOR.name, 'Forest', BEARS], 10)).toBe(BEARS);
  });

  test('a card far out of reach is not the one', async () => {
    // Two lands: a 5/5 for five mana would sit in the hand, the 2/2 is cast next turn.
    expect(await returned([V5, BEARS], 2)).toBe(BEARS);
  });
});

describe('removal once blockers are declared', () => {
  /** What seat 0 casts after blocks, with `spell` in hand, when seat 1 attacks with `attacker` beside `home`. */
  async function castAfterBlocks(spell: string, attacker: string, home: string) {
    const g = scenario()
      .define(TRADE)
      .seat(0)
      .hand(spell)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library('Swamp', LIBRARY)
      .seat(1)
      .battlefield(attacker, home)
      .library('Swamp', LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([{ name: attacker, seat: 1, zone: 'battlefield', nth: 0 }]);
    g.advanceTo('declareBlockers', { block: false });
    while (g.state.pending?.kind !== 'priority') g.choose(await askHeuristic(g, blunderAgent()));
    if (g.deciding === 1) g.pass();
    return (await playUntilPass(g, 0)).cast;
  }

  test('an attacker with hexproof: the spell is not spent on a creature that stayed home', async () => {
    // Nothing about this combat changes, and the opponent gets a 3/3 for its 3/3.
    expect(await castAfterBlocks(TRADE.name, HEXPROOF, V3)).toEqual([]);
  });

  test('an attacker it can aim at is still killed', async () => {
    expect(await castAfterBlocks('Murder', V5, V1)).toEqual(['Murder']);
  });
});

describe('removal that gives its victim a creature', () => {
  /** What seat 0 casts in seat 1's end step with the Trade in hand and `theirs` in front of it. */
  async function castAtEnd(theirs: string): Promise<readonly string[]> {
    const g = scenario()
      .define(TRADE)
      .seat(0)
      .hand(TRADE.name)
      .battlefield('Swamp', 'Swamp')
      .library('Swamp', LIBRARY)
      .seat(1)
      .battlefield(theirs)
      .library('Swamp', LIBRARY)
      .at('end', { active: 1 })
      .build();
    g.act(1).pass();
    return (await playUntilPass(g, 0)).cast;
  }

  test('a plain 3/3 is not traded for a 3/3', async () => {
    expect(await castAtEnd(V3)).toEqual([]);
  });

  test('a Serra Angel is worth it', async () => {
    expect(await castAtEnd('Serra Angel')).toEqual([TRADE.name]);
  });
});
