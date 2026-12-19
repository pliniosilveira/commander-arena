// Kellan deck (issue 1148): Guardian Naga // Banishing Coils (REAL Oracle text, from the issue's Scryfall import) read through the grammar only and played through applyAction.
// CR 615.1 (a prevention effect) and CR 611.3a (a static ability that applies only while it is its controller's turn). The burn spell and the lands are SYNTHETIC scenario cards.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard, syntheticFace } from './convert-helpers';

const FILLER = Array.from({ length: 20 }, () => 'Island');

const imported = parseOnly(
  syntheticCard(
    {},
    {
      name: 'Guardian Naga // Banishing Coils',
      layout: 'adventure',
      faces: [
        syntheticFace({
          name: 'Guardian Naga',
          manaCost: '{5}{W}{W}',
          typeLine: 'Creature — Snake',
          oracleText:
            'Vigilance\nDuring your turn, prevent all damage that would be dealt to this creature.',
          power: '5',
          toughness: '6',
        }),
        syntheticFace({
          name: 'Banishing Coils',
          manaCost: '{2}{W}',
          typeLine: 'Instant — Adventure',
          oracleText:
            'Exile target artifact or enchantment. (Then exile this card. You may cast the creature later from exile.)',
        }),
      ],
      colorIdentity: ['W'],
    },
  ),
);
const NAGA = imported.definition as CardDefinition;

const BOLT = parsed('SYNTHETIC Bolt', 'Instant', '~ deals 3 damage to any target.', {
  manaCost: '{R}',
});

const game = (active: 0 | 1) =>
  scenario({ seats: 3 })
    .define(NAGA)
    .define(BOLT)
    .seat(0)
    .battlefield(NAGA.name, { label: 'naga' })
    .library(...FILLER)
    .seat(1)
    .hand(BOLT.name)
    .battlefield('Mountain')
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active, turn: 3 })
    .build();

describe('Guardian Naga (CR 615.1, 611.3a)', () => {
  test('both faces are read and the card is valid', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(NAGA)).toEqual([]);
    const statics = NAGA.faces[0]?.abilities.filter((a) => a.kind === 'static');
    expect(statics).toEqual([
      expect.objectContaining({
        static: expect.objectContaining({ kind: 'preventDamageToThis', scope: 'all' }),
        condition: { kind: 'yourTurn' },
      }),
    ]);
  });

  test("during its controller's turn, damage that would be dealt to it is prevented", () => {
    const g = game(0);
    g.pass(0);
    g.act(1).cast(BOLT.name).targets(['naga']).pay();
    g.passAll();
    g.expect.zone(BOLT.name, 'graveyard');
    g.expect.damage('naga', 0);
    g.expect.invariants();
  });

  test("during another player's turn, the damage is dealt", () => {
    const g = game(1);
    g.act(1).cast(BOLT.name).targets(['naga']).pay();
    g.passAll();
    g.expect.damage('naga', 3);
    g.expect.invariants();
  });
});
