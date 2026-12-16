// "You may cast Aura and Equipment spells as though they had flash." (the Arm for Battle deck, issue 193): the permission names two kinds of spell joined by "and" and says the
// word "spells" once. It reads as the choice of the two kinds (CR 601.3b, 702.8a), for the controller of the permanent alone. The REAL card of the golden corpus goes through the
// grammar with no override, and the engine plays what comes out at a table of three. The wordings of the near misses are SYNTHETIC. The rule text could not be checked.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const CORPUS = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = CORPUS.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const AID = real("Sigarda's Aid");
const AURA = 'SYNTHETIC Might Aura';
const EQUIPMENT = 'SYNTHETIC Blade';

describe('the wording', () => {
  test('two subtypes joined by "and" read as the choice of the two, for the controller', () => {
    expect(
      readAll('You may cast Aura and Equipment spells as though they had flash.', 'enchantment')
        .abilities,
    ).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'castAsThoughFlash',
          spells: {
            controller: 'you',
            anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
          },
        },
      },
    ]);
  });

  test('two card types joined by "and" read the same way', () => {
    expect(
      readAll(
        'You may cast artifact and enchantment spells as though they had flash.',
        'enchantment',
      ).abilities,
    ).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'castAsThoughFlash',
          spells: {
            controller: 'you',
            anyOf: [{ types: ['artifact'] }, { types: ['enchantment'] }],
          },
        },
      },
    ]);
  });

  test('a list of three and a permission of every player read too', () => {
    const three = readAll(
      'You may cast artifact, creature, and enchantment spells as though they had flash.',
      'enchantment',
    ).abilities;
    expect(three).toMatchObject([
      {
        static: {
          spells: {
            anyOf: [{ types: ['artifact'] }, { types: ['creature'] }, { types: ['enchantment'] }],
          },
        },
      },
    ]);
    expect(
      readAll(
        'Any player may cast Aura and Equipment spells as though they had flash.',
        'enchantment',
      ).abilities,
    ).toMatchObject([{ static: { anyPlayer: true } }]);
  });

  test('near misses stay unread', () => {
    for (const text of [
      'You may cast Aura and Equipment spells as though they had flash',
      'You may cast Aura and spells as though they had flash.',
      'You may cast Aura and Equipment spell as though they had flash.',
      'You may cast Aura and Equipment spells as though they had haste.',
      'You may cast Aura and Equipment spells this turn as though they had flash.',
      'You may cast Aura, and Equipment spells as though they had flash.',
      'You may cast Aura and Aura spells as though they had flash.',
    ]) {
      expect(dropped(text, 'enchantment').text, text).toBe(text);
    }
  });
});

describe("Sigarda's Aid", () => {
  test('the card reads fully and is valid', () => {
    expect(validateCard(AID)).toEqual([]);
    expect(AID.faces[0]?.abilities.map((a) => a.kind)).toEqual(['static', 'triggered']);
  });

  // Seat 0 controls the permission; seats 1 and 2 hold the same cards but not the permanent. It is the turn of seat 1.
  const table = (aid: boolean) => {
    let b = scenario({ seats: 3 }).define(AID);
    b = b
      .seat(0)
      .hand(AURA, EQUIPMENT, 'Grizzly Bears', 'SYNTHETIC Cloak')
      .battlefield('Grizzly Bears', 'Forest', 'Forest', 'Forest', 'Forest');
    if (aid) b = b.battlefield(AID.name);
    return b
      .seat(1)
      .hand(AURA, EQUIPMENT)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest')
      .seat(2)
      .hand(AURA, EQUIPMENT)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest')
      .at('precombatMain', { active: 1, priority: 0 })
      .build();
  };

  test('its controller casts an Aura and an Equipment on the turn of an opponent', () => {
    const g = table(true);
    g.expect.legal(0, { cast: AURA });
    g.expect.legal(0, { cast: EQUIPMENT });
    g.expect.legal(0, { cast: 'SYNTHETIC Cloak' });
  });

  test('a creature spell, and a spell of a player who controls no such permanent, stay at sorcery speed', () => {
    const g = table(true);
    g.expect.illegal(0, { cast: 'Grizzly Bears' });
    const other = table(true);
    other.expect.illegal(2, { cast: AURA });
    other.expect.illegal(2, { cast: EQUIPMENT });
  });

  test('without the permanent neither is castable then', () => {
    const g = table(false);
    g.expect.illegal(0, { cast: AURA });
    g.expect.illegal(0, { cast: EQUIPMENT });
  });
});
