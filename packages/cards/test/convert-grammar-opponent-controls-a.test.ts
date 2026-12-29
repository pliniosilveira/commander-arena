// "As long as an opponent controls a ..." (CR 109.4, 613.8, 611.3a; Black Scarab, Wu Admiral, Night Revelers, Syr Ginger, Skyshroud Elite, Beasts of Bogardan): a static
// ability that follows what ANY opponent controls (one permanent that matches is enough), and the same test in the cost reduction of a spell (Oakhame Adversary).
// SYNTHETIC cards with the real wordings, played through applyAction.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const ADMIRAL = parsed(
  'SYNTHETIC Parsed Admiral',
  'Creature — Merfolk',
  'This creature gets +1/+1 as long as an opponent controls an Island.',
  { manaCost: '{2}{U}', colors: ['U'], power: '2', toughness: '2' },
);
const REVELERS = parsed(
  'SYNTHETIC Parsed Revelers',
  'Creature — Vampire',
  'This creature has haste as long as an opponent controls a Human.',
  { manaCost: '{2}{B}', colors: ['B'], power: '2', toughness: '2' },
);
const SCARAB = parsed(
  'SYNTHETIC Parsed Scarab',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +2/+2 as long as an opponent controls a black permanent.',
  { manaCost: '{1}{W}', colors: ['W'] },
);
const WARD = parsed(
  'SYNTHETIC Parsed Ward Elf',
  'Creature — Elf',
  'This creature gets +1/+2 as long as an opponent controls a nonbasic land.',
  { manaCost: '{1}{G}', colors: ['G'], power: '1', toughness: '1' },
);
const ADVERSARY = parsed(
  'SYNTHETIC Parsed Adversary',
  'Instant',
  'This spell costs {2} less to cast if an opponent controls a green permanent.\nDraw a card.',
  { manaCost: '{3}{U}', colors: ['U'] },
);

describe('the cards are valid', () => {
  test.each([ADMIRAL, REVELERS, SCARAB, WARD, ADVERSARY])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('what stays unread, whole', () => {
  test.each([
    'This creature gets +1/+1 as long as an opponent controls two Islands.',
    'This creature gets +1/+1 as long as an opponent controls no Islands.',
    'This creature gets +1/+1 as long as an opponent controls another creature.',
    'This creature gets +1/+1 as long as an opponent controls an Island and you control a Mountain.',
    'This creature gets +1/+1 as long as an opponent controls a black or black permanent.',
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});

const BLACK = parsed('SYNTHETIC Black Flier', 'Creature — Bat', 'Flying', {
  manaCost: '{1}{B}',
  colors: ['B'],
  power: '1',
  toughness: '1',
});
const HUMAN = parsed('SYNTHETIC Human Flier', 'Creature — Human', 'Flying', {
  manaCost: '{1}{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});

describe('a test of power is refused in a static ability', () => {
  test('the engine cannot read power through the layer the condition applies in', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Power Admiral',
        typeLine: 'Creature — Merfolk',
        manaCost: '{2}{U}',
        oracleText:
          'This creature gets +1/+1 as long as an opponent controls a creature with power 4 or greater.',
        power: '2',
        toughness: '2',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('in a game', () => {
  test('the Admiral is 3/3 while an opponent controls an Island, 2/2 when only its own controller does', () => {
    const withIsland = scenario()
      .define(ADMIRAL)
      .seat(0)
      .battlefield(ADMIRAL.name)
      .seat(1)
      .battlefield('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    withIsland.expect.pt(ADMIRAL.name, 3, 3);
    const without = scenario()
      .define(ADMIRAL)
      .seat(0)
      .battlefield(ADMIRAL.name)
      .battlefield('Island')
      .seat(1)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    without.expect.pt(ADMIRAL.name, 2, 2);
    without.expect.invariants();
  });

  test('the Revelers have haste only while an opponent controls a Human', () => {
    const hasHaste = (opponentCard: string) => {
      const g = scenario()
        .define(REVELERS)
        .define(HUMAN)
        .seat(0)
        .battlefield(REVELERS.name)
        .seat(1)
        .battlefield(opponentCard)
        .at('precombatMain', { active: 0, turn: 3 })
        .build();
      return g.view(0).battlefield.find((o) => o.name === REVELERS.name)?.keywords;
    };
    expect(hasHaste(HUMAN.name)).toContain('haste');
    expect(hasHaste('Grizzly Bears')).not.toContain('haste');
  });

  test('the Scarab gives +2/+2 only while an opponent controls a black permanent', () => {
    const bearsPt = (opponentCard: string) => {
      const g = scenario()
        .define(SCARAB)
        .define(BLACK)
        .seat(0)
        .battlefield('Grizzly Bears', { label: 'mine' })
        .battlefield(SCARAB.name, { attachedTo: 'mine' })
        .seat(1)
        .battlefield(opponentCard)
        .at('precombatMain', { active: 0, turn: 3 })
        .build();
      return g;
    };
    bearsPt(BLACK.name).expect.pt('Grizzly Bears', 4, 4);
    bearsPt('Llanowar Elves').expect.pt('Grizzly Bears', 2, 2);
  });
});
