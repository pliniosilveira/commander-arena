// "When this creature enters, sacrifice it unless {U} was spent to cast it." (Patagia Viper, Plaxmanta): the condition `manaColorSpent`, read from the permanent, which remembers the
// colors of the mana spent on the spell it came from (`GameObject.castManaColors`). Pins (checked with `pnpm rule`): CR 601.2h (the mana paid for the total cost), CR 400.7d (an ability
// of a permanent can reference what mana was spent on the spell that became it), CR 603.4 (the intervening "if"). The cards' ruling: a permanent that enters without being cast had no
// mana spent on it and is sacrificed. Cards are SYNTHETIC, written as AST.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type Condition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const UNLESS_BLUE: Condition = { kind: 'not', term: { kind: 'manaColorSpent', color: 'U' } };
const VIPER: CardDefinition = singleFace({
  name: 'SYNTHETIC Sky Viper',
  manaCost: ['3', 'G'],
  types: ['creature'],
  subtypes: ['Snake'],
  colors: ['G'],
  colorIdentity: ['G', 'U'],
  power: 2,
  toughness: 1,
  oracleText: 'When this creature enters, sacrifice it unless {U} was spent to cast it.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      interveningIf: UNLESS_BLUE,
      effect: { kind: 'sacrifice', objects: { kind: 'this' } },
    },
  ],
});
// "Return target creature card from your graveyard to the battlefield": the Viper enters without being cast.
const RAISE: CardDefinition = singleFace({
  name: 'SYNTHETIC Raise',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: '',
  spell: {
    targets: [
      {
        id: 't1',
        min: 1,
        max: 1,
        what: {
          kind: 'object',
          filter: { types: ['creature'], zone: 'graveyard', controller: 'you' },
        },
      },
    ],
    effect: {
      kind: 'moveToZone',
      objects: { kind: 'target', id: 't1' },
      to: 'battlefield',
      controller: 'you',
    },
  },
});
const LIBRARY = ['Forest', 'Forest', 'Forest', 'Forest'];

function game(lands: readonly string[], seats: 2 | 3 = 3) {
  const b = scenario({ seats }).define(VIPER).define(RAISE);
  b.seat(0)
    .hand(VIPER.name)
    .battlefield(...lands)
    .library(...LIBRARY);
  b.seat(1).library(...LIBRARY);
  if (seats === 3) b.seat(2).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the condition', () => {
  test('the card is valid; a condition of no color is refused', () => {
    expect(validateCard(VIPER)).toEqual([]);
    const wrong = {
      ...VIPER,
      faces: VIPER.faces.map((f) => ({
        ...f,
        abilities: [
          {
            kind: 'triggered' as const,
            trigger: { kind: 'entersBattlefield' as const, what: { kind: 'this' as const } },
            interveningIf: { kind: 'manaColorSpent', color: 'C' } as unknown as Condition,
            effect: { kind: 'sacrifice' as const, objects: { kind: 'this' as const } },
          },
        ],
      })),
    };
    expect(validateCard(wrong).length).toBeGreaterThan(0);
  });
});

describe('"sacrifice it unless {U} was spent to cast it" in a game of three seats (CR 601.2h, 400.7d, 603.4)', () => {
  test('cast with blue mana among the mana spent: it does not trigger, and the permanent stays', () => {
    const g = game(['Forest', 'Island', 'Forest', 'Forest']);
    g.act(0).cast(VIPER.name, { pay: true });
    g.passAll();
    g.expect.zone(VIPER.name, 'battlefield', { seat: 0 });
    g.expect.stack([]);
    expect(g.find({ name: VIPER.name, zone: 'battlefield' })[0]?.castManaColors).toEqual([
      'U',
      'G',
    ]);
    g.expect.invariants();
  });

  test('cast without blue mana: the trigger sacrifices it', () => {
    const g = game(['Forest', 'Forest', 'Forest', 'Forest']);
    g.act(0).cast(VIPER.name, { pay: true });
    g.passAll();
    g.expect.zone(VIPER.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('put onto the battlefield without being cast: no mana was spent on it, so it is sacrificed (the ruling)', () => {
    const b = scenario({ seats: 3 }).define(VIPER).define(RAISE);
    b.seat(0)
      .graveyard(VIPER.name)
      .hand(RAISE.name)
      .battlefield('Swamp', 'Island')
      .library(...LIBRARY);
    b.seat(1).library(...LIBRARY);
    b.seat(2).library(...LIBRARY);
    const g = b.at('precombatMain', { active: 0 }).build();
    const before = g.id(VIPER.name);
    g.act(0).cast(RAISE.name, { targets: [{ name: VIPER.name }], pay: true });
    g.passAll();
    g.expect.zone(VIPER.name, 'graveyard', { seat: 0 });
    // it did enter, then its own trigger sacrificed it
    expect(g.find({ name: VIPER.name, zone: 'graveyard' })[0]?.id).not.toBe(before);
    g.expect.invariants();
  });
});
