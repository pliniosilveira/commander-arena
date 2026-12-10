// The Fantastic Four deck, group B: "the number of colors among permanents you control and spells you've cast this turn" (CR 105.2 colors, 601.2i spells cast).
// The REAL Oracle text of First Family (golden corpus) goes through the grammar with no override and is played through applyAction.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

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

const LIBRARY = Array.from({ length: 12 }, () => 'Island');

describe('First Family: draw X and gain X, X the colors among your permanents and the spells you cast this turn', () => {
  const family = real('First Family');
  const board = () =>
    scenario()
      .define(family)
      .seat(0)
      .library(...LIBRARY)
      .hand(family.name, 'Lightning Bolt')
      .battlefield('Grizzly Bears')
      .battlefield('Island', { count: 2 })
      .battlefield('Forest', { count: 2 })
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(family)).toEqual([]);
  });

  test("the spell's own colors count, and a green permanent adds nothing new: two colors", () => {
    const g = board();
    g.act(0).cast(family.name).pay();
    g.passAll();
    g.expect.life(0, 42);
    g.expect.zone('Island', 'hand', { count: 2 });
    g.expect.invariants();
  });

  test('a red spell cast earlier this turn is a third color (CR 601.2i), though it has resolved', () => {
    const g = board();
    g.act(0)
      .cast('Lightning Bolt', { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.act(0).cast(family.name).pay();
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone('Island', 'hand', { count: 3 });
    g.expect.invariants();
  });
});

describe('the wording is read only as the Oracle text has it', () => {
  test.each([
    'You draw X cards, where X is the number of colors among permanents you control and spells you cast this turn.',
    'You draw X cards, where X is the number of colors among permanents you control and spells your opponents have cast this turn.',
    "You draw X cards, where X is the number of colors among permanents you control and spells you've cast this game.",
  ])('"%s" is not read', (text) => {
    expect(dropped(text).text).toBe(text);
  });
});

describe('Silver Surfer: a creature attacks the damaged player each combat until the end of your next turn (3 seats)', () => {
  const surfer = real("Silver Surfer, Galactus's Herald");
  const board = () =>
    scenario({ seats: 3 })
      .define(surfer)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(surfer.name, 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains')
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(surfer)).toEqual([]);
  });

  test('the creature of another player must attack the damaged player, not the controller (CR 508.1d)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: surfer.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers')
      throw new Error(`expected declareAttackers, got ${d?.kind}`);
    expect(d.mustAttack).toEqual([g.id('Grizzly Bears')]);
    expect(g.act(2).try.declareAttackers([]).ok).toBe(false);
    expect(
      g.act(2).try.declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 0 } }]).ok,
    ).toBe(false);
    expect(
      g.act(2).try.declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 1 } }]).ok,
    ).toBe(true);
  });
});

describe('Annie Joins Up: a triggered ability of a legendary creature you control triggers an additional time (CR 603.2d)', () => {
  const annie = real('Annie Joins Up');
  const thing = real('The Thing');
  const board = (withAnnie: boolean) =>
    scenario()
      .define(annie)
      .define(thing)
      .seat(0)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield(thing.name)
      .battlefield(...(withAnnie ? [annie.name] : []))
      .battlefield('Mountain', { count: 3 })
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  const counters = (withAnnie: boolean) => {
    const g = board(withAnnie);
    g.act(0)
      .cast('Lightning Bolt', { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.passAll();
    return g;
  };

  test('the card is valid', () => {
    expect(validateCard(annie)).toEqual([]);
  });

  test('without it The Thing gets four counters, with it eight', () => {
    counters(false).expect.counters(thing.name, { '+1/+1': 4 });
    const g = counters(true);
    g.expect.counters(thing.name, { '+1/+1': 8 });
    g.expect.invariants();
  });

  test('a triggered ability of a creature that is not legendary does not trigger again', () => {
    expect(
      dropped(
        'If a triggered ability of a nonlegendary creature you control triggers, that ability triggers an additional time.',
        'enchantment',
      ).text,
    ).toMatch(/nonlegendary/);
  });
});
