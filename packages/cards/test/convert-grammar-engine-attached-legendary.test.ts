// "Enchanted creature is legendary, gets +1/+1, and has flying, vigilance, and lifelink." (On Serra's Wings, the Arm for Battle deck, issue 193): what an Aura or an Equipment gives the
// permanent it is attached to includes a supertype (CR 205.4a, 613.1d), added to the ones the permanent has. The REAL card of the golden corpus goes through the grammar with no
// override, and the engine plays what comes out: the legend rule applies to the enchanted creature (CR 704.5j), per controller at a table of three. The wordings of the other lines are
// SYNTHETIC. The rule text could not be checked.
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

const WINGS = real("On Serra's Wings");
const ATTACHED = { kind: 'attached', types: ['creature'] } as const;
const LEGENDARY = {
  kind: 'static',
  static: { kind: 'setTypes', subject: ATTACHED, additive: true, supertypes: ['legendary'] },
} as const;
const PLUS_ONE = {
  kind: 'static',
  static: { kind: 'modifyPt', subject: ATTACHED, power: 1, toughness: 1 },
} as const;
const keyword = (kind: string) => ({
  kind: 'static',
  static: { kind: 'grantKeyword', subject: ATTACHED, keyword: { kind } },
});
const aura = (line: string) =>
  readAll(`Enchant creature\n${line}`, 'enchantment', ['Aura']).abilities.slice(1);

describe('the wording', () => {
  test('the real line: legendary, +1/+1, then the three keywords', () => {
    expect(
      aura('Enchanted creature is legendary, gets +1/+1, and has flying, vigilance, and lifelink.'),
    ).toEqual([LEGENDARY, PLUS_ONE, keyword('flying'), keyword('vigilance'), keyword('lifelink')]);
  });

  test('legendary alone, and legendary with what it has (SYNTHETIC siblings)', () => {
    expect(aura('Enchanted creature is legendary.')).toEqual([LEGENDARY]);
    expect(aura('Enchanted creature is legendary and has flying.')).toEqual([
      LEGENDARY,
      keyword('flying'),
    ]);
    expect(aura('Enchanted creature is legendary and gets +1/+1.')).toEqual([LEGENDARY, PLUS_ONE]);
  });

  test('it may come after what the creature gets (SYNTHETIC)', () => {
    expect(aura('Enchanted creature gets +1/+1 and is legendary.')).toEqual([PLUS_ONE, LEGENDARY]);
  });

  test('an Equipment says it of the equipped creature (SYNTHETIC)', () => {
    const equipment = readAll('Equipped creature is legendary.', 'artifact', ['Equipment']);
    expect(equipment.abilities).toEqual([LEGENDARY]);
  });

  test('near misses stay unread', () => {
    for (const text of [
      'Enchanted creature is legendary, gets +1/+1, and has flying, vigilance, and lifelink',
      'Enchanted creature is legendary and legendary.',
      'Enchanted creature is legendary, legendary, and has flying.',
      'Enchanted creature is mighty.',
      'Enchanted creature is legendary in addition to its other types.',
      'Enchanted creature is not legendary.',
      'Enchanted creature are legendary.',
      'Enchanted creature is legendary, and gets +1/+1, flying.',
    ]) {
      expect(dropped(text, 'enchantment', ['Aura']).text, text).toBe(text);
    }
  });
});

describe("On Serra's Wings", () => {
  test('the card reads fully and is valid', () => {
    expect(validateCard(WINGS)).toEqual([]);
    expect(WINGS.faces[0]?.supertypes).toEqual(['legendary']);
    expect(WINGS.faces[0]?.abilities.map((a) => a.kind)).toEqual([
      'keyword',
      'static',
      'static',
      'static',
      'static',
      'static',
    ]);
  });

  const FILLER = ['Plains', 'Plains', 'Plains'] as const;
  const BEARS = 'Grizzly Bears';

  test('the enchanted creature is legendary 3/3 with its three keywords, and the creature next to it is not', () => {
    const g = scenario()
      .define(WINGS)
      .seat(0)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(BEARS, { label: 'other' })
      .battlefield(WINGS.name, { attachedTo: 'bears' })
      .build();
    g.expect.derived('bears', {
      types: ['creature'],
      supertypes: ['legendary'],
      keywords: ['flying', 'vigilance', 'lifelink'],
    });
    g.expect.pt('bears', 3, 3);
    g.expect.derived('other', { supertypes: [], keywords: [] });
  });

  test('three seats: two enchanted creatures of one name ask their controller alone, and one enchanted creature at each other seat asks nobody (CR 704.5j)', () => {
    const g = scenario({ seats: 3 })
      .define(WINGS)
      .seat(0)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .battlefield(WINGS.name, { attachedTo: 'a', label: 'wa' })
      .battlefield(WINGS.name, { attachedTo: 'b', label: 'wb' })
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'c' })
      .battlefield(WINGS.name, { attachedTo: 'c' })
      .seat(2)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'd' })
      .battlefield(WINGS.name, { attachedTo: 'd' })
      .build();
    g.act(0).pass();
    const pending = g.state.pending;
    expect(pending?.kind).toBe('choosePermanent');
    if (pending?.kind !== 'choosePermanent') return;
    expect(pending.seat).toBe(0);
    expect(pending.purpose).toBe('legendRule');
    // Keep the creature a with its Aura: whichever pair the engine asks about first, seat 0 ends with them and the other seats keep their own.
    for (let i = 0; i < 4 && g.state.pending?.kind === 'choosePermanent'; i++) {
      const d = g.state.pending;
      const mine = d.legal.find((id) => id === g.id('a') || id === g.id('wa'));
      expect(d.seat).toBe(0);
      g.act(0).choose({ kind: 'choosePermanents', objects: [mine ?? (d.legal[0] as never)] });
    }
    expect(g.object('a').zone).toBe('battlefield');
    expect(g.object('b').zone).toBe('graveyard');
    for (const label of ['c', 'd']) expect(g.object(label).zone).toBe('battlefield');
  });

  test('one enchanted creature and one that is not: nobody is asked', () => {
    const g = scenario({ seats: 3 })
      .define(WINGS)
      .seat(0)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .battlefield(WINGS.name, { attachedTo: 'a' })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .build();
    g.act(0).pass();
    expect(g.state.pending?.kind).toBe('priority');
    for (const label of ['a', 'b']) expect(g.object(label).zone).toBe('battlefield');
  });
});
