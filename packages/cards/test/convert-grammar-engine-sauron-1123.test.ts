// Sauron deck of issue 1123 (Foray of Orcs, Widespread Brutality, Goblin Plate Mail, Bolg of the North, Glorious Gale, The Great Goblin): the REAL Oracle text of each card (the
// corpus's golden.jsonl, card data from the issue's author) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction,
// so the nodes the parser writes for the real text are what the engine runs. Pins: CR 701.47a and 701.47b (amass; "the amassed Army" is the Army chosen, even with no counter put),
// CR 603.12 (reflexive abilities), CR 120.10 (excess damage), CR 701.54a (the Ring tempts you), CR 701.6a (counter), CR 122.6 (put counters on a permanent). Scryfall's rulings were
// fetched by the deck-support workflow and read for the build; they are not committed. The near misses of each new phrase are the `rejects` of the rules (`parser-registry.test.ts`).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

function synthetic(name: string, typeLine: string, oracleText: string, pt?: [string, string]) {
  const parsed = parseOnly(
    syntheticCard({
      name,
      typeLine,
      manaCost: '{1}',
      oracleText,
      ...(pt === undefined ? {} : { power: pt[0], toughness: pt[1] }),
    }),
  );
  expect(parsed.support.status, name).toBe('supported');
  return parsed.definition;
}

const LIBRARY = Array.from({ length: 12 }, () => 'Island');
const ARMY_CARD = 'SYNTHETIC Orc Army Veteran'; // 2/2 Orc Army creature card

const spell = (text: string) =>
  parseOnly(
    syntheticCard({
      name: 'SYNTHETIC Spell',
      typeLine: 'Sorcery',
      manaCost: '{1}',
      oracleText: text,
    }),
  ).support.status;

const foray = real('Foray of Orcs');

describe('Foray of Orcs', () => {
  test('is valid, and the reflexive ability carries the amassed Army', () => {
    expect(validateCard(foray)).toEqual([]);
    expect(foray.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'amass', subtype: 'Orc', count: 2 },
        {
          kind: 'reflexive',
          carriesMoved: true,
          ifMoved: true,
          effect: { kind: 'dealDamage', amount: { kind: 'powerOf', of: { kind: 'moved' } } },
        },
      ],
    });
  });

  test('deals the Army power (2/2 Army plus two counters: 4) to a creature of any opponent (3 seats, CR 603.12)', () => {
    const g = scenario({ seats: 3 })
      .define(foray)
      .seat(0)
      .library(...LIBRARY)
      .hand(foray.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', ARMY_CARD)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Serra Angel')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(foray.name, { pay: true });
    g.passAll();
    g.expect.counters(ARMY_CARD, { '+1/+1': 2 });
    // Its own creature is no legal target: "a creature an opponent controls".
    expect(() => g.act(0).chooseTargets({ name: ARMY_CARD, seat: 0 })).toThrow();
    g.act(0).chooseTargets({ name: 'Serra Angel', seat: 2 });
    g.passAll();
    g.expect.zone('Serra Angel', 'graveyard', { seat: 2 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('with no Army, the new 0/0 Orc Army gets two counters and 2 damage is dealt', () => {
    const g = scenario()
      .define(foray)
      .seat(0)
      .library(...LIBRARY)
      .hand(foray.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Giant Spider')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(foray.name, { pay: true });
    g.passAll();
    g.expect.pt('Orc Army', 2, 2);
    // The only legal target is chosen by itself as the ability goes on the stack.
    g.passAll();
    g.expect.damage('Giant Spider', 2);
  });

  test('"the amassed Army" in a reflexive ability is read only after an amass', () => {
    expect(
      spell(
        "Draw a card. When you do, Foray deals X damage to target creature, where X is the amassed Army's power.",
      ),
    ).toBe('unsupported');
  });
});
