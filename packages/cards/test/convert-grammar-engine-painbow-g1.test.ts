// Painbow deck (issue 166), group G1 (all colors and the number of colors): Transguild Courier ("~ is all colors."), Fallaji Wayfarer ("~ is all colors. This ability doesn't affect its color
// identity." and "Multicolored spells you cast have convoke."), Iridian Maelstrom ("Destroy each creature that isn't all colors."), Jared Carthalion (a 3/3 Kavu token with trample that's all
// colors; a number of +1/+1 counters equal to the number of colors each of up to two creatures is; return a multicolored card, and if it was all colors, draw and make two Treasures) and Knight
// of New Alara ("Each other multicolored creature you control gets +1/+1 for each of its colors."). The real cards are read from the golden corpus and played with synthetic creatures
// (names start with "SYNTHETIC") on three seats. Rules cited: CR 105.1 (the five colors), 105.2 (the number of colors), 105.3 (a color-setting effect), 604.3 and 613.3 (a characteristic-defining
// ability works in every zone and is applied first), 613.1e (layer 5), 613.4c (layer 7c), 702.51 (convoke), 903.4 (color identity).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import {
  type ColorLetter,
  fromGoldenCard,
  type GoldenCard,
  importCard,
  parseGolden,
} from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const ALL = ['B', 'G', 'R', 'U', 'W'];

const creature = (name: string, colors: readonly ColorLetter[], text = '', cost = '{1}') =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', text, {
    manaCost: cost,
    power: '2',
    toughness: '2',
    colors: [...colors],
  });

const courierCard = real('Transguild Courier').definition;
const fallajiCard = real('Fallaji Wayfarer').definition;
const maelstromCard = real('Iridian Maelstrom').definition;
const jaredCard = real('Jared Carthalion').definition;
const knightCard = real('Knight of New Alara').definition;

const white = creature('White Bear', ['W']);
const gold = creature('Gold Bear', ['W', 'U'], '', '{W}{U}');
const trio = creature('Trio Bear', ['W', 'U', 'B'], '', '{W}{U}{B}');
const gray = parsed('SYNTHETIC Gray Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{2}',
  power: '2',
  toughness: '2',
  colors: [],
});

describe('the real cards', () => {
  test.each([
    'Transguild Courier',
    'Fallaji Wayfarer',
    'Iridian Maelstrom',
    'Jared Carthalion',
    'Knight of New Alara',
  ])('%s is supported', (name) => {
    const imported = real(name);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
  });
});

describe('the grammar reads the lines', () => {
  test('"~ is all colors." is the characteristic-defining ability of the card itself', () => {
    const [ability] = readAll('~ is all colors.', 'creature').abilities;
    expect(ability).toMatchObject({ kind: 'static', static: { kind: 'allColors' } });
  });

  test('the sentence about the color identity is read with it and changes nothing', () => {
    const [ability, ...more] = readAll(
      "~ is all colors. This ability doesn't affect its color identity.",
      'creature',
    ).abilities;
    expect(more).toEqual([]);
    expect(ability).toMatchObject({ kind: 'static', static: { kind: 'allColors' } });
  });

  test('Fallaji Wayfarer keeps its printed color identity (the card data), whatever its colors are', () => {
    expect(fallajiCard.colorIdentity).toEqual(['G']);
  });

  test('"multicolored spells you cast have convoke" gives convoke to the spells with two or more colors', () => {
    const [ability] = readAll('Multicolored spells you cast have convoke.', 'creature').abilities;
    expect(ability).toMatchObject({
      kind: 'static',
      static: {
        kind: 'grantKeywordToSpells',
        what: { controller: 'you', colorCount: { cmp: 'atLeast', value: 2 } },
        keyword: { kind: 'convoke' },
      },
    });
  });

  test('"each creature that isn\'t all colors" is a creature with at most four colors', () => {
    const { spell } = readAll("Destroy each creature that isn't all colors.", 'sorcery');
    expect(spell?.effect).toMatchObject({
      kind: 'destroy',
      objects: {
        kind: 'each',
        filter: { types: ['creature'], colorCount: { cmp: 'atMost', value: 4 } },
      },
    });
  });

  test('a Kavu token that is all colors has the five colors and the keyword it is given', () => {
    const { abilities } = readAll(
      "+1: Create a 3/3 Kavu creature token with trample that's all colors.",
      'planeswalker',
    );
    expect(JSON.stringify(abilities)).toContain('"colors":["W","U","B","R","G"]');
    expect(JSON.stringify(abilities)).toContain('"kind":"trample"');
  });

  test('the number of +1/+1 counters is read for each object, as its own number of colors', () => {
    const { abilities } = readAll(
      '−3: Choose up to two target creatures. For each of them, put a number of +1/+1 counters on it equal to the number of colors it is.',
      'planeswalker',
    );
    expect(abilities[0]).toMatchObject({
      kind: 'activated',
      targets: [{ min: 0, max: 2 }],
      effect: {
        kind: 'addCounters',
        counter: '+1/+1',
        count: { kind: 'colorsOf', of: { kind: 'eachObject' } },
        perObject: true,
      },
    });
  });

  test.each([
    ['a group', 'Creatures you control are all colors.'],
    ['another color word', '~ is all colors and has flying.'],
    ['a duration', '~ is all colors until end of turn.'],
    [
      'another count of colors',
      'Each other multicolored creature you control gets +2/+2 for each of its colors.',
    ],
    [
      'another number of counters',
      'For each of them, put a number of +1/+1 counters on it equal to the number of colors among them.',
    ],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });
});

describe('Transguild Courier and Fallaji Wayfarer are all colors (CR 105.1, 604.3, 613.3)', () => {
  const recolor = parsed(
    'SYNTHETIC Dull Spell',
    'Sorcery',
    'Target creature becomes blue until end of turn.',
    { manaCost: '{U}' },
  );

  test('on the battlefield each has the five colors, and its color identity is the card data', () => {
    const g = scenario({ seats: 3 })
      .define(courierCard)
      .define(fallajiCard)
      .seat(0)
      .battlefield(courierCard.name, fallajiCard.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.derived(courierCard.name, { colors: ALL });
    g.expect.derived(fallajiCard.name, { colors: ALL });
    expect([...courierCard.colorIdentity].sort()).toEqual(ALL);
    expect(fallajiCard.colorIdentity).toEqual(['G']);
  });

  test('a later effect that sets a color replaces them (CR 105.3, 613.1e)', () => {
    const g = scenario({ seats: 3 })
      .define(courierCard)
      .define(recolor)
      .seat(0)
      .battlefield(courierCard.name, 'Island')
      .hand(recolor.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(recolor.name, { targets: [courierCard.name], pay: true });
    g.passAll();
    g.expect.derived(courierCard.name, { colors: ['U'] });
    g.expect.invariants();
  });

  test('a card in the graveyard is all colors too: it is a multicolored card and an all-colors card (CR 604.3)', () => {
    const g = scenario({ seats: 3 })
      .define(jaredCard)
      .define(courierCard)
      .define(white)
      .seat(0)
      .battlefield(jaredCard.name, { counters: { loyalty: 7 } })
      .graveyard(courierCard.name, white.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();
    // Only the Courier is a multicolored card of the graveyard: the white creature is not a legal target.
    g.act(0).try.activate(jaredCard.name, { ability: 2 });
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    expect(d.specs[0]?.legal).toHaveLength(1);
  });

  test('and it can be returned by Jared Carthalion', () => {
    const g = scenario({ seats: 3 })
      .define(jaredCard)
      .define(courierCard)
      .seat(0)
      .battlefield(jaredCard.name, { counters: { loyalty: 7 } })
      .graveyard(courierCard.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(jaredCard.name, { ability: 2, targets: [courierCard.name] });
    g.passAll();
    g.expect.zone(courierCard.name, 'hand', { seat: 0 });
  });
});

describe('Fallaji Wayfarer: multicolored spells you cast have convoke (CR 702.51a)', () => {
  const goldSpell = parsed('SYNTHETIC Gold Charm', 'Sorcery', 'Draw a card.', {
    manaCost: '{2}{W}{U}',
    colors: ['W', 'U'],
  });
  const whiteSpell = parsed('SYNTHETIC White Charm', 'Sorcery', 'Draw a card.', {
    manaCost: '{2}{W}',
    colors: ['W'],
  });
  const blue = creature('Blue Bear', ['U']);

  const build = () =>
    scenario({ seats: 3 })
      .define(fallajiCard)
      .define(goldSpell)
      .define(whiteSpell)
      .define(blue)
      .define(white)
      .define(gray)
      .seat(0)
      .battlefield(fallajiCard.name, blue.name, white.name, gray.name)
      .hand(goldSpell.name, whiteSpell.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();

  test('a multicolored spell is paid by tapping creatures, each paying {1} or a color it is', () => {
    const g = build();
    g.act(0).cast(goldSpell.name);
    const d = g.state.pending;
    if (d?.kind !== 'choosePayOptions')
      throw new Error(`expected choosePayOptions, got ${d?.kind}`);
    expect(d.mechanism).toBe('convoke');
    g.act(0).choose({ kind: 'choosePayOptions', objects: [...d.candidates] });
    g.expect.stack([goldSpell.name]);
    g.expect.tapped(fallajiCard.name);
    g.expect.invariants();
  });

  test('a spell with one color does not have convoke', () => {
    const g = build();
    const cast = g.act(0).try.cast(whiteSpell.name);
    // Nothing to pay with: no mana, and no creature may be tapped for it.
    expect(g.state.pending?.kind === 'choosePayOptions').toBe(false);
    expect(cast.ok === true && g.state.stack.length === 1).toBe(false);
  });
});

describe('Iridian Maelstrom destroys each creature that is not all colors (CR 105.1, 105.2)', () => {
  test('creatures with fewer than five colors die, an all-colors creature and a creature with all five colors from an effect stay', () => {
    const g = scenario({ seats: 3 })
      .define(maelstromCard)
      .define(courierCard)
      .define(fallajiCard)
      .define(white)
      .define(gold)
      .define(gray)
      .seat(0)
      .battlefield(courierCard.name, white.name, 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest')
      .hand(maelstromCard.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(fallajiCard.name, gold.name, gray.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(maelstromCard.name, { pay: true });
    g.passAll();
    g.expect.zone(courierCard.name, 'battlefield', { seat: 0 });
    g.expect.zone(fallajiCard.name, 'battlefield', { seat: 1 });
    g.expect.zone(white.name, 'graveyard', { seat: 0 });
    g.expect.zone(gold.name, 'graveyard', { seat: 1 });
    g.expect.zone(gray.name, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });
});

describe('Knight of New Alara: +1/+1 for each color of each other multicolored creature you control (CR 105.2, 613.4c)', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(knightCard)
      .define(courierCard)
      .define(white)
      .define(gold)
      .define(trio)
      .define(gray)
      .seat(0)
      .battlefield(knightCard.name, white.name, gold.name, trio.name, gray.name, courierCard.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(gold.name, { label: 'rival' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();

  test('each other multicolored creature you control gets +1/+1 for each of its colors', () => {
    const g = build();
    g.expect.pt({ name: gold.name, seat: 0 }, 4, 4);
    g.expect.pt(trio.name, 5, 5);
    // The Courier is a 3/3 with five colors.
    g.expect.pt(courierCard.name, 8, 8);
  });

  test('a creature with one color or none gets nothing, nor the Knight itself, nor an opponent’s creature', () => {
    const g = build();
    g.expect.pt(white.name, 2, 2);
    g.expect.pt(gray.name, 2, 2);
    g.expect.pt('rival', 2, 2);
    g.expect.pt(knightCard.name, 2, 2);
  });
});

describe('Jared Carthalion (CR 306.5, 606, 105.2)', () => {
  const build = (graveyard: readonly string[]) =>
    scenario({ seats: 3 })
      .define(jaredCard)
      .define(courierCard)
      .define(white)
      .define(gold)
      .define(trio)
      .seat(0)
      .battlefield(jaredCard.name, { counters: { loyalty: 7 } })
      .battlefield(white.name, gold.name, trio.name)
      .graveyard(...graveyard)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();

  test('+1 makes a 3/3 Kavu token with trample that has the five colors', () => {
    const g = build([]);
    g.act(0).activate(jaredCard.name, { ability: 0 });
    g.passAll();
    g.expect.pt('Kavu', 3, 3);
    g.expect.derived('Kavu', { colors: ALL, subtypes: ['Kavu'], keywords: ['trample'] });
    g.expect.counters(jaredCard.name, { loyalty: 8 });
  });

  test('-3 puts on each of up to two creatures as many +1/+1 counters as it has colors', () => {
    const g = build([]);
    g.act(0).activate(jaredCard.name, { ability: 1, targets: [gold.name, trio.name] });
    g.passAll();
    g.expect.counters(gold.name, { '+1/+1': 2 });
    g.expect.counters(trio.name, { '+1/+1': 3 });
    g.expect.counters(white.name, {});
    g.expect.invariants();
  });

  test('-6 returns an all-colors card, then draws a card and makes two Treasures', () => {
    const g = build([courierCard.name]);
    g.act(0).activate(jaredCard.name, { ability: 2, targets: [courierCard.name] });
    g.passAll();
    g.expect.zone(courierCard.name, 'hand', { seat: 0 });
    g.expect.handSize(0, 2);
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 2 });
    g.expect.invariants();
  });

  test('-6 returns a multicolored card that is not all colors and does nothing more', () => {
    const g = build([gold.name]);
    g.act(0).activate(jaredCard.name, {
      ability: 2,
      targets: [{ name: gold.name, zone: 'graveyard' }],
    });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.noObject('Treasure');
    g.expect.invariants();
  });
});
