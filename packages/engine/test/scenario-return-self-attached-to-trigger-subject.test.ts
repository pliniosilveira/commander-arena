// "When a Ninja you control enters, you may return this card from your graveyard to the battlefield attached to that creature." (Smoke Shroud shape): a triggered ability that works from
// the graveyard (`functionsIn: 'graveyard'`) and a `moveToZone` of the card itself with `attachTo` the permanent that caused the trigger (`triggerSubject`).
// Pins: CR 113.6b (an ability that says which zone it works in works from there), CR 603.2 (it triggers on the event), CR 303.4f and 303.4g (an Aura put onto the battlefield by an effect that
// names what it enchants enters attached to it; with no legal object it stays where it is). Cards: SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const SHROUD = 'SYNTHETIC Shroud Aura';
const shroud: CardDefinition = singleFace({
  name: SHROUD,
  manaCost: ['1', 'U'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Enchant creature\nEnchanted creature gets +1/+1 and has flying.\nWhen a Ninja you control enters, you may return this card from your graveyard to the battlefield attached to that creature.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: { kind: 'modifyPt', subject: { kind: 'attached' }, power: 1, toughness: 1 },
    },
    {
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: { types: ['creature'], subtypes: ['Ninja'], controller: 'you' },
      },
      functionsIn: 'graveyard',
      effect: {
        kind: 'may',
        effect: {
          kind: 'moveToZone',
          objects: { kind: 'this' },
          to: 'battlefield',
          controller: 'owner',
          attachTo: { kind: 'triggerSubject' },
        },
      },
    } as Ability,
  ],
});

// SYNTHETIC: a vanilla 2/2 Human Ninja.
const NINJA = 'SYNTHETIC Ninja';
const ninja: CardDefinition = singleFace({
  name: NINJA,
  manaCost: ['1', 'B'],
  types: ['creature'],
  subtypes: ['Human', 'Ninja'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 2,
  toughness: 2,
  oracleText: '',
  abilities: [],
});

const FILLER = ['Plains', 'Plains', 'Plains'] as const;

const table = () =>
  scenario({ seats: 3 })
    .define(shroud)
    .define(ninja)
    .seat(0)
    .library(...FILLER)
    .hand(NINJA, 'Grizzly Bears')
    .graveyard(SHROUD)
    .battlefield('Swamp', { count: 4 })
    .battlefield('Forest', { count: 2 })
    .seat(1)
    .library(...FILLER)
    .hand(NINJA)
    .battlefield('Swamp', { count: 2 })
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('an Aura that returns from the graveyard attached to the Ninja that entered', () => {
  test('the card is valid', () => {
    expect(validateCard(shroud)).toEqual([]);
  });

  test('a Ninja of its owner enters: the Aura may come back attached to it', () => {
    const g = table();
    g.act(0).cast(NINJA, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(SHROUD, 'battlefield', { seat: 0 });
    g.expect.pt({ name: NINJA, seat: 0 }, 3, 3);
  });

  test('declined, it stays in the graveyard; a non-Ninja does not trigger it', () => {
    const g = table();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone(SHROUD, 'graveyard', { seat: 0 });
    g.act(0).cast(NINJA, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.passAll();
    g.expect.zone(SHROUD, 'graveyard', { seat: 0 });
  });
});
