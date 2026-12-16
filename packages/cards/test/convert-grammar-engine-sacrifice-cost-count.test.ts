// Deck support issue 1053: the REAL Oracle text of Bankrupt in Blood ("As an additional cost to cast this spell, sacrifice two creatures.") and Nasty End ("... If the sacrificed creature
// was legendary, draw three cards instead.") from the corpus's golden.jsonl goes through the grammar as a card with no override, is compared with the SYNTHETIC cards of the engine
// fixtures that the engine scenarios of `scenario-xx-sacrifice-cost-count.test.ts` run, and is played through applyAction. Pins: CR 118.8, 601.2b, 701.21a (the sacrifice as a cost),
// CR 608.2h, 113.7a (the spell reads the creature it sacrificed as it last was).
import { readFileSync } from 'node:fs';
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read, readAll, withoutFeature } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BANKRUPT = real('Bankrupt in Blood');
const NASTY = real('Nasty End');
const faceOf = (card: CardDefinition) => {
  const face = card.faces[0];
  if (face === undefined) throw new Error(`${card.name} has no face`);
  return face;
};

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ISAMARU = 'Isamaru, Hound of Konda';

describe('the real cards are the nodes the engine fixtures hold', () => {
  test.each([BANKRUPT, NASTY])('%s is valid', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('Bankrupt in Blood: the cost and the spell of the SYNTHETIC Double Offering', () => {
    const fixture = faceOf(syntheticCard('SYNTHETIC Double Offering'));
    expect(faceOf(BANKRUPT).additionalCosts).toEqual(fixture.additionalCosts);
    expect(faceOf(BANKRUPT).spell).toEqual(fixture.spell);
  });

  test('Nasty End: the cost and the spell of the SYNTHETIC Legend Offering', () => {
    const fixture = faceOf(syntheticCard('SYNTHETIC Legend Offering'));
    expect(faceOf(NASTY).additionalCosts).toEqual(fixture.additionalCosts);
    expect(faceOf(NASTY).spell).toEqual(fixture.spell);
  });
});

describe('the grammar reads the wording and nothing near it (SYNTHETIC lines)', () => {
  test.each([
    ['sacrifice three creatures', 3],
    ['sacrifice two Goblins', 2],
  ])('"%s" is a count of the sacrifice', (cost, count) => {
    const parsed = readAll(`As an additional cost to cast this spell, ${cost}.\nDraw a card.`);
    expect(parsed.additionalCosts).toMatchObject([{ kind: 'sacrifice', count }]);
  });

  test.each([
    'As an additional cost to cast this spell, sacrifice two creatures or pay {2}.\nDraw a card.',
    'As an additional cost to cast this spell, sacrifice two other creatures.\nDraw a card.',
    'As an additional cost to cast this spell, sacrifice a creature and a land.\nDraw a card.',
  ])('another wording is dropped, never half read: %s', (text) => {
    expect(read(text).unparsed).toHaveLength(1);
  });

  test.each([
    'Draw two cards. If the sacrificed creature was not legendary, draw three cards instead.',
    'Draw two cards. If the sacrificed creatures were legendary, draw three cards instead.',
    'Draw two cards. If a sacrificed creature was legendary, draw three cards instead.',
    'Draw two cards. If the sacrificed creature was legendary and red, draw three cards instead.',
  ])('another condition is dropped, never half read: %s', (text) => {
    expect(
      read(`As an additional cost to cast this spell, sacrifice a creature.\n${text}`).unparsed,
    ).toHaveLength(1);
  });
});

describe('the lowering names the engine features it needs', () => {
  test('a count of creatures to sacrifice', () => {
    const missing = withoutFeature(
      'ability:additionalSacrificeCount',
      'As an additional cost to cast this spell, sacrifice two creatures.\nDraw three cards.',
      'sorcery',
    );
    expect(missing).toMatchObject({ reason: 'notRunnable' });
  });

  test('the sacrificed creature condition', () => {
    const missing = withoutFeature(
      'condition:sacrificedAsCostMatches',
      'Draw two cards. If the sacrificed creature was legendary, draw three cards instead.',
    );
    // Without the feature the condition is not read, so the whole sentence is dropped, never half run.
    expect(missing.text).toContain('If the sacrificed creature was legendary');
  });
});

describe('Bankrupt in Blood is played', () => {
  test('two creatures are sacrificed and three cards drawn', () => {
    const g = scenario()
      .define(BANKRUPT)
      .seat(0)
      .hand(BANKRUPT.name)
      .battlefield('Swamp', 'Swamp')
      .battlefield(BEARS, SPIDER, ISAMARU)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BANKRUPT.name, { pay: true });
    g.act(0).choosePermanents(BEARS, SPIDER);
    g.passAll();
    g.expect.handSize(0, 3);
    g.expect.zone(ISAMARU, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Nasty End is played', () => {
  const build = (creature: string) =>
    scenario()
      .define(NASTY)
      .seat(0)
      .hand(NASTY.name)
      .battlefield('Swamp', 'Swamp')
      .battlefield(creature)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('a legendary creature sacrificed: three cards', () => {
    const g = build(ISAMARU);
    g.act(0).cast(NASTY.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 3);
  });

  test('another creature sacrificed: two cards', () => {
    const g = build(BEARS);
    g.act(0).cast(NASTY.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
  });
});
