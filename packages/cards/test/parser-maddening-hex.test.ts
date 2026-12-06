// Maddening Hex (CR 303.4m, 601.2i, 603.2, 706.2, 701.3, 101.4): the cast trigger of the player an Aura enchants, the damage of the result of a die to "that player" and "attach ~ to
// another one of your opponents chosen at random". The text is the real Oracle text; the engine's scenario tests are in packages/engine/test/scenario-maddening-hex.test.ts.
import { validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TEXT =
  'Enchant player\nWhenever enchanted player casts a noncreature spell, roll a d6. ~ deals damage to that player equal to the result. Then attach ~ to another one of your opponents chosen at random.';

const hex = (text: string) =>
  parseOnly(
    syntheticCard({
      name: 'Maddening Hex',
      typeLine: 'Enchantment — Aura Curse',
      oracleText: text.replaceAll('~', 'Maddening Hex'),
      manaCost: '{1}{R}{R}',
    }),
  );

describe('Maddening Hex', () => {
  test('is supported and lowers to the engine nodes', () => {
    const def = parsed('Maddening Hex', 'Enchantment — Aura Curse', TEXT, {
      manaCost: '{1}{R}{R}',
    });
    expect(validateCard(def)).toEqual([]);
    const triggered = def.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(triggered).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'castSpell', by: 'enchantedPlayer', filter: { notTypes: ['creature'] } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'rollDie', sides: 6 },
          {
            kind: 'dealDamage',
            amount: { kind: 'dieResult' },
            // "that player" of a cast trigger: the controller of the spell, who is the player that cast it.
            to: { kind: 'controllerOf' },
          },
          { kind: 'attachToRandomOpponent', object: { kind: 'this' }, other: true },
        ],
      },
    });
  });

  test('the pieces are not read apart from their context', () => {
    // No roll before "the result".
    expect(
      hex(
        'Enchant player\nWhenever enchanted player casts a noncreature spell, ~ deals damage to that player equal to the result.',
      ).support.status,
    ).toBe('unsupported');
    // "enchanted player" in a card that does not enchant a player.
    expect(
      hex('Enchant creature\nWhenever enchanted player casts a noncreature spell, roll a d6.')
        .support.status,
    ).toBe('unsupported');
    // Attaching to a random opponent in an ability that is not about the Aura of an "enchant player".
    expect(
      hex(
        'Enchant creature\nWhenever you cast a spell, attach ~ to another one of your opponents chosen at random.',
      ).support.status,
    ).toBe('unsupported');
  });
});
