// "Until end of turn, target creature gains \"This creature's base power is equal to the number of cards in your hand.\"" (Ms. Marvel, Kamala Khan).
// Pins: CR 604.3a (a power and toughness ability a resolving effect gives is not characteristic-defining), CR 613.4b (so it sets base power in layer 7b, at the timestamp of the grant),
// CR 613.4c (a counter still adds on top), CR 611.3a (the count follows the board while the effect lasts), CR 611.2a (it ends with the turn).
// Cards are SYNTHETIC, built here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, Effect } from '../src/index';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const T1 = { kind: 'target', id: 't1' } as const;
const GRANT = 'SYNTHETIC Embiggen Spell';
const HAND = { kind: 'countOf', filter: { zone: 'hand', controller: 'you' } } as const;
const granted = (duration: 'untilEndOfTurn' | 'permanent', condition?: true): Effect =>
  ({
    kind: 'grantAbility',
    objects: T1,
    abilities: [
      {
        kind: 'static',
        static: { kind: 'characteristicPt', power: HAND },
        ...(condition ? { condition: { kind: 'always' } } : {}),
      } as unknown as Ability,
    ],
    duration,
  }) as Effect;
const spell = (effect: Effect) =>
  singleFace({
    name: GRANT,
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Until end of turn, target creature gains "This creature\'s base power is equal to the number of cards in your hand."',
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect,
    },
  });

const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const board = () =>
  scenario()
    .define(spell(granted('untilEndOfTurn')))
    .seat(0)
    .library(...LIBRARY)
    .hand(GRANT, 'Plains', 'Plains', 'Plains', 'Island')
    .battlefield(BEARS)
    .battlefield('Island')
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('a base power ability given until end of turn', () => {
  test('the card is valid; a condition on the given ability is refused', () => {
    expect(validateCard(spell(granted('untilEndOfTurn')))).toEqual([]);
    expect(validateCard(spell(granted('untilEndOfTurn', true))).length).toBeGreaterThan(0);
  });

  test('sets base power to the cards in hand, follows the hand, leaves toughness, and ends with the turn', () => {
    const g = board();
    g.act(0).cast(GRANT, { targets: [BEARS], pay: true });
    g.passAll();
    // Four cards are left in hand once the spell has left it (CR 608.2n): base power 4, toughness untouched.
    g.expect.pt(BEARS, 4, 2);
    g.act(0).playLand('Island');
    g.expect.pt(BEARS, 3, 2);
    g.advanceTo('end');
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(BEARS, 2, 2);
  });
});
