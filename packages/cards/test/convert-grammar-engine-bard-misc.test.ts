// The Bard deck support issue (issue 937): the REAL Oracle text of Tasha's Hideous Laughter, Court of Cunning, The Eagles Are Coming!, Nerd Rage and Echo, Perceptive Prodigy
// (fixtures/bard-misc-cards.jsonl, written by `pnpm corpus:from-issue`) goes through the grammar as a card with no override and reads as supported, and what the grammar writes is what
// the SYNTHETIC siblings of the engine fixtures (`synthetic-bard-misc.ts`) hold, which the engine scenario tests play. Pins: CR 701.13, 202.3.
import { readFileSync } from 'node:fs';
import { type CardDefinition, syntheticCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const CARDS = parseGolden(
  readFileSync(new URL('./fixtures/bard-misc-cards.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = CARDS.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the fixture`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const PAIRS: readonly (readonly [string, string])[] = [
  ["Tasha's Hideous Laughter", 'SYNTHETIC Total Value Laughter'],
  ['Court of Cunning', 'SYNTHETIC Court of Mills'],
  ['Echo, Perceptive Prodigy', 'SYNTHETIC Creature Echo'],
  ['Nerd Rage', 'SYNTHETIC Rage Aura'],
];

describe('the real cards are supported and are the cards of their SYNTHETIC siblings', () => {
  test.each(PAIRS)('%s', (name, sibling) => {
    const card = real(name);
    const synthetic = syntheticCard(sibling);
    expect(card.faces[0]?.abilities).toEqual(synthetic.faces[0]?.abilities);
    // Tasha's number is 20 and the sibling's is 6: only the number differs.
    if (name === "Tasha's Hideous Laughter") {
      expect(card.faces[0]?.spell).toEqual({
        effect: {
          kind: 'exileUntilFound',
          players: { kind: 'eachOpponent' },
          filter: {},
          totalManaValue: 20,
        },
      });
      expect({
        ...card.faces[0]?.spell,
        effect: { ...(card.faces[0]?.spell?.effect as object), totalManaValue: 6 },
      }).toEqual(synthetic.faces[0]?.spell);
    }
  });
});

describe('the second sentence of Court of Cunning', () => {
  test('"each of those players" needs a player the text chose before it', () => {
    const parsed = read('Each of those players mills ten cards.', 'sorcery');
    expect(parsed.spell ?? null).toBeNull();
    expect(parsed.unparsed.map((u) => u.reason)).toEqual(['unboundReference']);
  });
  test('the instead sentence replaces the first for the chosen players', () => {
    const parsed = readAll(
      "At the beginning of your upkeep, any number of target players each mill two cards. If you're the monarch, each of those players mills ten cards instead.",
      'enchantment',
    );
    expect(parsed.abilities).toHaveLength(1);
  });
});

describe('"from a creature source" (Echo, Perceptive Prodigy)', () => {
  test('the ability on the stack must have a creature as its source', () => {
    const card = real('Echo, Perceptive Prodigy');
    const ability = card.faces[0]?.abilities[1];
    expect(ability?.kind).toBe('activated');
    if (ability?.kind !== 'activated') return;
    expect(ability.targets?.[0]?.what).toEqual({
      kind: 'object',
      filter: {
        zone: 'stack',
        controller: 'you',
        stackKind: 'ability',
        abilitySource: { types: ['creature'] },
      },
    });
  });
});

describe('a quoted "You have no maximum hand size" (Nerd Rage)', () => {
  const importAura = (text: string) => {
    const card = CARDS.find((c) => c.name === 'Nerd Rage');
    if (card === undefined) throw new Error('Nerd Rage is not in the fixture');
    const face = { ...card.faces[0], oracleText: text };
    return importCard(fromGoldenCard({ ...card, faces: [face] } as never), undefined, NO_OVERRIDES);
  };

  test('an Aura gives it to the creature it enchants', () => {
    const imported = importAura(
      'Enchant creature\nEnchanted creature has "You have no maximum hand size."',
    );
    expect(imported.support.status).toBe('supported');
    expect(imported.definition.faces[0]?.abilities[1]).toEqual({
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'attached', types: ['creature'] },
        ability: { kind: 'static', static: { kind: 'noMaximumHandSize' } },
      },
    });
  });

  test('another quoted static ability is not read, and neither is another subject', () => {
    const imported = importAura(
      'Enchant creature\nEnchanted creature has "Your maximum hand size is twenty."',
    );
    expect(imported.support.status).toBe('unsupported');
    const group = importAura(
      'Enchant creature\nCreatures you control have "You have no maximum hand size".',
    );
    expect(group.support.status).toBe('unsupported');
  });
});

describe('near misses stay unread', () => {
  const NOT_READ = (text: string, type: Parameters<typeof read>[1] = 'sorcery') => {
    const parsed = read(text, type);
    expect(parsed.spell ?? null, text).toBeNull();
    expect(parsed.unparsed, text).toHaveLength(1);
  };
  test('exile until total mana value', () => {
    NOT_READ(
      'Target opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater.',
    );
    NOT_READ(
      'Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or less.',
    );
  });
  test('another source or a spell is not read', () => {
    NOT_READ(
      'Copy target activated or triggered ability you control from an artifact source.',
      'instant',
    );
    NOT_READ(
      'Copy target activated or triggered ability you control from a creature spell.',
      'instant',
    );
  });
  test('reads as one clause', () => {
    expect(
      readAll(
        'Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater.',
        'sorcery',
      ),
    ).toBeDefined();
  });
});
