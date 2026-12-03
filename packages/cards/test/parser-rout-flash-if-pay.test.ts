// "You may cast this spell as though it had flash if you pay {2} more to cast it." (Rout; CR 601.3b, 601.2f, 118.8). SYNTHETIC names, real wording.
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const PERMISSION = 'You may cast this spell as though it had flash if you pay {2} more to cast it.';
const SPELL = `${PERMISSION}\nDestroy all creatures. They can't be regenerated.`;

describe('you may cast this spell as though it had flash if you pay {2} more (Rout)', () => {
  test('the spell’s own permission costs the mana, and the spell is read whole', () => {
    const def = parsed('SYNTHETIC Rout', 'Sorcery', SPELL, { manaCost: '{3}{W}{W}' });
    const statics = (def.faces[0]?.abilities ?? []).filter((a) => a.kind === 'static');
    expect(statics).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'castAsThoughFlash',
          spells: { kind: 'this' },
          instantSpeedMana: [{ kind: 'mana', symbols: ['2'] }],
        },
      },
    ]);
    expect(def.faces[0]?.spell?.effect).toMatchObject({
      kind: 'destroy',
      cantBeRegenerated: true,
    });
  });

  test('the engine accepts what is lowered: the card is supported', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Rout',
        manaCost: '{3}{W}{W}',
        typeLine: 'Sorcery',
        oracleText: SPELL,
      }),
    );
    expect(imported.support.status).toBe('supported');
  });

  test.each([
    SPELL.replace('{2} more', '{X} more'),
    SPELL.replace('{2} more', '{2} less'),
    SPELL.replace('as though it had flash', 'as though it had haste'),
    SPELL.replace('to cast it.', 'to cast it and draw a card.'),
    SPELL.replace('if you pay {2} more to cast it', 'by paying {2} more'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Rout',
        manaCost: '{3}{W}{W}',
        typeLine: 'Sorcery',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
