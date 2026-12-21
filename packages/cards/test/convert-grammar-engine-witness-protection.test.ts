// Witness Protection (issue 1164): the REAL card of the golden corpus, read through the grammar only and played through applyAction. "Enchanted creature loses all abilities
// and is a green and white Citizen creature with base power and toughness 1/1 named Legitimate Businessperson." is the static `attached-becomes` of the Aura with one more
// part, the name: the abilities go in layer 6 (CR 613.1f), the card types and creature types are replaced in layer 4 (CR 613.1d, 205.1a: a subtype of a card type it loses
// goes too), the colors in layer 5 (CR 613.1e), the base power and toughness are set in layer 7b (CR 613.4b, counters still apply in 7c), and the name is set (CR 612.8: the
// object loses any names it had and has only this one). Stand-ins are the engine's real fixtures and one SYNTHETIC fixture.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const WITNESS = real('Witness Protection');
const NEW_NAME = 'Legitimate Businessperson';
const ANGEL = 'Serra Angel'; // white Angel 4/4 with flying and vigilance
const EQUIPMENT = 'SYNTHETIC Plain Equipment Creature'; // artifact creature — Equipment Construct 1/1

type Game = ReturnType<ReturnType<typeof scenario>['build']>;
const nameOf = (g: Game, label: string): string | undefined =>
  g.view(0).battlefield.find((o) => o.id === g.id(label))?.name;

describe('Witness Protection', () => {
  test('reads as Enchant creature and one static ability of the enchanted creature, with the name', () => {
    const abilities = WITNESS.faces[0]?.abilities ?? [];
    expect(abilities.map((a) => a.kind)).toEqual([
      'keyword',
      'static',
      'static',
      'static',
      'static',
    ]);
    const ast = JSON.stringify(abilities.slice(1));
    expect(ast).toContain('"loseAllAbilities"');
    expect(ast).toContain(`"name":"${NEW_NAME}"`);
    expect(ast).toContain('"colors":["G","W"]');
    expect(ast).toContain('"subtypes":["Citizen"]');
  });

  test('cast on a creature: it is a green and white Citizen creature 1/1 with no abilities, named Legitimate Businessperson', () => {
    const g = scenario()
      .define(WITNESS)
      .seat(0)
      .hand(WITNESS.name)
      .battlefield('Island')
      .seat(1)
      .battlefield(ANGEL, { label: 'angel' })
      .build();
    g.act(0).cast(WITNESS.name, { targets: ['angel'], pay: true });
    g.passAll();
    g.expect.attached(WITNESS.name, 'angel');
    g.expect.derived('angel', {
      types: ['creature'],
      supertypes: [],
      subtypes: ['Citizen'],
      colors: ['G', 'W'],
      keywords: [],
    });
    g.expect.pt('angel', 1, 1);
    expect(nameOf(g, 'angel')).toBe(NEW_NAME);
    g.expect.invariants();
  });

  test('a +1/+1 counter still applies on top of the base 1/1 (CR 613.4c)', () => {
    const g = scenario()
      .define(WITNESS)
      .seat(0)
      .battlefield(ANGEL, { label: 'angel', counters: { '+1/+1': 1 } })
      .battlefield(WITNESS.name, { attachedTo: 'angel' })
      .build();
    g.expect.pt('angel', 2, 2);
  });

  test('it loses its other card types and their subtypes: an Equipment artifact creature is only a Citizen creature', () => {
    const g = scenario()
      .define(WITNESS)
      .seat(0)
      .battlefield(EQUIPMENT, { label: 'gear' })
      .battlefield(WITNESS.name, { attachedTo: 'gear' })
      .build();
    g.expect.derived('gear', { types: ['creature'], subtypes: ['Citizen'], colors: ['G', 'W'] });
    expect(nameOf(g, 'gear')).toBe(NEW_NAME);
  });

  test('a creature it does not enchant keeps its name and everything else', () => {
    const g = scenario()
      .define(WITNESS)
      .seat(0)
      .battlefield(ANGEL, { label: 'angel' })
      .battlefield(ANGEL, { label: 'other' })
      .battlefield(WITNESS.name, { attachedTo: 'angel' })
      .build();
    expect(nameOf(g, 'other')).toBe(ANGEL);
    g.expect.derived('other', { subtypes: ['Angel'], keywords: ['flying', 'vigilance'] });
    g.expect.pt('other', 4, 4);
  });
});
