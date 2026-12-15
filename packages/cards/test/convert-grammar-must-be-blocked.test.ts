// "~ must be blocked if able." (Canopy Stalker, Vinebred Brawler, Fear of Being Hunted, Maarika, Raphael, Jurin, Madame Vastra, The Foretold Soldier; CR 509.1c): a static restriction of the
// creature itself, a requirement on the defending player. SYNTHETIC cards; the Oracle wording is that of reports/families.json. Played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;
const BEAST = parsed(
  'SYNTHETIC Parsed Stalker',
  'Creature — Cat',
  '~ must be blocked if able.\nWhen ~ dies, you gain 1 life.',
  { manaCost: '{1}{G}', colors: ['G'], power: '2', toughness: '2' },
);

describe('the grammar reads the line', () => {
  test('the sentence is the static restriction mustBeBlocked of the creature, beside its other abilities', () => {
    const { abilities, unparsed } = readAll(
      '~ must be blocked if able.\nWhen ~ dies, you gain 1 life.',
      'creature',
    );
    expect(unparsed).toEqual([]);
    expect(abilities[0]).toEqual({
      kind: 'static',
      static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBeBlocked' },
    });
    expect(abilities[1]?.kind).toBe('triggered');
  });

  test('the card is valid', () => {
    expect(validateCard(BEAST)).toEqual([]);
  });

  test.each([
    '~ must be blocked.',
    '~ must be blocked if able',
    '~ must be blocked this turn if able and can fly.',
    '~ must block if able.',
    '~ must be blocked if possible.',
  ])('%s is not read as the restriction', (text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });
});

describe('the engine plays what the grammar read', () => {
  const combat = () => {
    const g = scenario()
      .define(BEAST)
      .seat(0)
      .library(...FILLER)
      .battlefield(BEAST.name, { label: 'beast' })
      .seat(1)
      .library(...FILLER)
      .battlefield('Grizzly Bears', { label: 'bear' })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'beast', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    return g;
  };

  test('a defender that can block must: no block is refused', () => {
    const g = combat();
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
  });

  test('blocking it is accepted', () => {
    const g = combat();
    expect(g.act(1).try.declareBlockers([{ blocker: 'bear', attacker: 'beast' }]).ok).toBe(true);
  });
});
