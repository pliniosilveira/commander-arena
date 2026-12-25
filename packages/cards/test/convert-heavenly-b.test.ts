// SYNTHETIC lines after the shape of the Heavenly Inferno precon's war-or-peace Angel (CR 101.4, 614.12a, 607.2d): every player chooses a name as the permanent enters and each bonus
// follows the controller's own choice.
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TEXT =
  'As this creature enters, each player chooses war or peace.\nCreatures controlled by players who chose war get +3/+0.\nCreatures controlled by players who chose peace get +0/+3.';

describe('each player chooses as it enters', () => {
  test('the choice and both bonuses lower', () => {
    const def = parsed('SYNTHETIC Herald', 'Creature — Angel', TEXT, {
      manaCost: '{5}{W}{W}',
      power: '6',
      toughness: '6',
    });
    const bonus = (name: string, power: number, toughness: number) => ({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'filter', filter: { types: ['creature'], controllerChose: name } },
        power,
        toughness,
      },
    });
    expect(def.faces[0]?.abilities).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'asEntersChoose',
          what: 'eachPlayerOption',
          options: ['war', 'peace'],
        },
      },
      bonus('war', 3, 0),
      bonus('peace', 0, 3),
    ]);
  });

  test('a name the players are not offered is not read as supported', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Herald of Nothing',
        manaCost: '{W}',
        typeLine: 'Creature — Angel',
        oracleText: TEXT.replace('chose peace', 'chose quiet'),
        power: '1',
        toughness: '1',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
