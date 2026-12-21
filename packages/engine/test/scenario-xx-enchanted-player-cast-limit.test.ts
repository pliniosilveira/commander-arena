// "Enchanted player can't cast more than one spell each turn." (Curse of Exhaustion, CR 101.2, 303.4m, 601.2, 604.1): the static ability `castLimitPerTurn` of an Aura that
// enchants a player, with `players: 'enchantedPlayer'`: only the player the Aura is attached to is limited, counting every spell they cast this turn; the other players, the Aura's
// controller among them, cast freely. The Aura is a SYNTHETIC card defined here; Lightning Bolt is the fixture of a real card.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const CURSE = 'SYNTHETIC Curse of One Spell';
const curse: CardDefinition = singleFaceCard({
  name: CURSE,
  manaCost: ['W'],
  types: ['enchantment'],
  subtypes: ['Aura', 'Curse'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: "Enchant player\nEnchanted player can't cast more than one spell each turn.",
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: {}, player: true } },
    { kind: 'static', static: { kind: 'castLimitPerTurn', max: 1, players: 'enchantedPlayer' } },
  ],
});

const ISLANDS = { count: 6 } as const;

/** Three seats; seat 0 casts the curse on `enchanted` in its main phase, then passes priority around so it resolves. */
function cursed(enchanted: 0 | 1 | 2) {
  const b = scenario({ seats: 3 }).define(curse);
  for (const seat of [0, 1, 2] as const) {
    b.seat(seat)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .hand('Lightning Bolt', 'Lightning Bolt')
      .library('Island', ISLANDS);
  }
  b.seat(0).battlefield('Plains').hand(CURSE);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(CURSE, { targets: [{ player: enchanted }], pay: true });
  g.passAll();
  return g;
}

describe("enchanted player can't cast more than one spell each turn", () => {
  test('the card is valid; without enchant player it is not', () => {
    expect(validateCard(curse)).toEqual([]);
    const creatureAura = singleFaceCard({
      name: 'SYNTHETIC Misplaced Curse',
      manaCost: ['W'],
      types: ['enchantment'],
      subtypes: ['Aura'],
      colors: ['W'],
      colorIdentity: ['W'],
      oracleText: '',
      abilities: [
        { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
        {
          kind: 'static',
          static: { kind: 'castLimitPerTurn', max: 1, players: 'enchantedPlayer' },
        },
      ],
    });
    expect(
      validateCard(creatureAura)
        .map((i) => i.message)
        .join('\n'),
    ).toContain('needs an Aura that enchants a player');
  });

  test('the enchanted player casts one spell, then no second one that turn', () => {
    const g = cursed(1);
    g.pass(0);
    g.expect.legal(1, { cast: 'Lightning Bolt[0]' });
    g.act(1).cast('Lightning Bolt[0]', { targets: [{ player: 0 }], pay: true });
    g.expect.illegal(1, { cast: 'Lightning Bolt[0]' });
    g.expect.invariants();
  });

  test('the other players, the controller of the curse and a third player, are not limited', () => {
    const g = cursed(1);
    g.act(0).cast('Lightning Bolt[0]', { targets: [{ player: 2 }], pay: true });
    g.expect.legal(0, { cast: 'Lightning Bolt[0]' });
    g.passAll();
    g.pass(0);
    g.pass(1);
    g.act(2).cast('Lightning Bolt[0]', { targets: [{ player: 0 }], pay: true });
    g.expect.legal(2, { cast: 'Lightning Bolt[0]' });
  });

  test('a curse on its own controller limits that player: the curse itself was their spell this turn', () => {
    const g = cursed(0);
    g.expect.illegal(0, { cast: 'Lightning Bolt[0]' });
  });
});
