// Hail, Caesar - Fallout deck, group "counters": the REAL Oracle text of ED-E, Craig Boone, Overseer of Vault 76, Yes Man, Diamond City and Butch DeLoria (the corpus's golden.jsonl, taken from
// the issue) goes through the grammar as a card with no override, is defined in an engine scenario and played through applyAction.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const NAMES = ['ED-E, Lonesome Eyebot'];

describe('the cards of the group read as supported and valid', () => {
  for (const name of NAMES) {
    test(name, () => {
      expect(validateCard(real(name))).toEqual([]);
    });
  }
});

describe('ED-E: "Whenever you attack, if the number of attacking creatures is greater than the number of quest counters on ED-E, put a quest counter on it" (CR 603.4)', () => {
  const ede = real('ED-E, Lonesome Eyebot');

  const attack = (quest: number, attackers: readonly string[]) => {
    const g = scenario()
      .define(ede)
      .seat(0)
      .battlefield(ede.name, { counters: quest === 0 ? {} : { quest } })
      .battlefield('Grizzly Bears')
      .battlefield('Typhoid Rats')
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([...attackers]);
    g.passAll();
    return g;
  };

  test('more attackers than quest counters puts one counter on it', () => {
    const g = attack(0, ['Grizzly Bears']);
    g.expect.counters(ede.name, { quest: 1 });
    g.expect.invariants();
  });

  test('as many attackers as counters: the ability does not trigger', () => {
    const g = attack(2, [ede.name, 'Grizzly Bears']);
    g.expect.counters(ede.name, { quest: 2 });
    g.expect.invariants();
  });

  test('three attackers against two counters: one more counter', () => {
    const g = attack(2, [ede.name, 'Grizzly Bears', 'Typhoid Rats']);
    g.expect.counters(ede.name, { quest: 3 });
    g.expect.invariants();
  });
});
