// Harold and Bob, First Numens (Mutant Menace deck, issue 123) read through the grammar: "Enchant Forest you control", "Enchanted Forest has ...", a mana ability that gives you rad
// counters, and the return of a card as an Aura (`moveToZone.asAura`, CR 303.4f, 613.1d, 613.1f). SYNTHETIC cards: the wording is that of the real card with the name replaced by ~.
import type { Ability } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const MANA_TEXT = '{T}: Add three mana of any one color. You get two rad counters.';
const GRANT = `Enchanted Forest has "${MANA_TEXT}"`;

const abilitiesOf = (text: string, typeLine = 'Enchantment — Aura'): readonly Ability[] =>
  parsed('SYNTHETIC Grammar Aura', typeLine, text, {
    manaCost: '{1}{G}',
    colors: ['G'],
    ...(typeLine.includes('Creature') ? { power: '3', toughness: '3' } : {}),
  }).faces[0]?.abilities ?? [];

describe('"Enchant Forest you control" (CR 702.5a, 205.3i)', () => {
  test('reads as an enchant ability of the permanents with that land type you control', () => {
    expect(abilitiesOf('Enchant Forest you control')).toEqual([
      {
        kind: 'keyword',
        keyword: { kind: 'enchant', filter: { subtypes: ['Forest'], controller: 'you' } },
      },
    ]);
  });

  test('"Enchant Forest" still names every Forest', () => {
    expect(abilitiesOf('Enchant Forest')).toEqual([
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { subtypes: ['Forest'] } } },
    ]);
  });

  test('a lowercase type, a plural and an opponent are not read', () => {
    for (const text of [
      'Enchant forest you control',
      'Enchant Forests you control',
      'Enchant Forest an opponent controls',
    ]) {
      const imported = parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Bad Aura',
          manaCost: '{1}{G}',
          typeLine: 'Enchantment — Aura',
          oracleText: text,
        }),
      );
      expect(imported.support.status, text).toBe('unsupported');
    }
  });
});

describe('"Enchanted Forest has ..." (CR 303.4m, 205.3i)', () => {
  test('the host must be a land with the Forest subtype', () => {
    const [enchant, grant] = abilitiesOf(`Enchant Forest\n${GRANT}`);
    expect(enchant?.kind).toBe('keyword');
    expect(grant).toEqual({
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'attached', types: ['land'], subtypes: ['Forest'] },
        ability: {
          kind: 'mana',
          cost: [{ kind: 'tap' }],
          production: { kind: 'anyColor', count: 3 },
          also: [{ kind: 'gainRad', player: { kind: 'you' }, amount: 2 }],
        },
      },
    });
  });

  test('"Enchanted land" still names no land type', () => {
    const [, grant] = abilitiesOf('Enchant land\nEnchanted land has "{T}: Add {G}."');
    expect(grant).toMatchObject({
      static: { subject: { kind: 'attached', types: ['land'] } },
    });
    expect(JSON.stringify(grant)).not.toContain('subtypes');
  });
});

describe('a mana ability with rad counters (CR 122.1i, 605.3b)', () => {
  test('"{T}: Add three mana of any one color. You get two rad counters." is a mana ability of its own', () => {
    const [mana] = abilitiesOf(MANA_TEXT, 'Artifact');
    expect(mana).toMatchObject({
      kind: 'mana',
      production: { kind: 'anyColor', count: 3 },
      also: [{ kind: 'gainRad', player: { kind: 'you' }, amount: 2 }],
    });
  });

  test('rad counters for another player are not read in a mana ability', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Bad Mana',
        manaCost: '{1}',
        typeLine: 'Artifact',
        oracleText: '{T}: Add {G}. Each opponent gets two rad counters.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('"return it to the battlefield. It\'s an Aura enchantment with ..." (CR 303.4f, 613.1d, 613.1f)', () => {
  const RETURN = `return it to the battlefield. It's an Aura enchantment with enchant Forest you control and "Enchanted Forest has '${MANA_TEXT}'" ~ loses all other abilities.`;
  const trigger = (text: string) =>
    abilitiesOf(`Reach\n${text}`, 'Legendary Creature — Treefolk Mutant').find(
      (a) => a.kind === 'triggered',
    );

  test('in a dies trigger it is the return of that card as an Aura with only the given abilities', () => {
    const t = trigger(`When ~ dies, if it was a creature, ${RETURN}`);
    expect(t).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'triggerCard' },
        to: 'battlefield',
        controller: 'you',
        asAura: {
          enchant: { kind: 'enchant', filter: { subtypes: ['Forest'], controller: 'you' } },
          abilities: [
            {
              kind: 'static',
              static: {
                kind: 'grantAbility',
                subject: { kind: 'attached', types: ['land'], subtypes: ['Forest'] },
                ability: { kind: 'mana', production: { kind: 'anyColor', count: 3 } },
              },
            },
          ],
        },
      },
      interveningIf: { kind: 'thisMatches', filter: { types: ['creature'] } },
    });
  });

  test('outside a dies trigger "it" is not the returned card, so it is not read', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Bad Return',
        manaCost: '{1}{G}',
        typeLine: 'Creature — Treefolk',
        power: '3',
        toughness: '3',
        oracleText: `When ~ enters, ${RETURN}`,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('another loss of abilities ("loses all abilities") is not read', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Bad Loss',
        manaCost: '{1}{G}',
        typeLine: 'Creature — Treefolk',
        power: '3',
        toughness: '3',
        oracleText: `When ~ dies, ${RETURN.replace('loses all other abilities', 'loses all abilities')}`,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
