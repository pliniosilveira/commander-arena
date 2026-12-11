// The Everyone's Invited deck (issue 142), group 1: "gains / loses all creature types until end of turn" and "are the chosen type in addition to their other types". The wordings of
// the real cards go through the grammar (cards named SYNTHETIC) and are played through applyAction with 3 and 4 seats, so the nodes the parser writes are what the engine runs.
// Pins: CR 205.3m (creature types), CR 613.1d (layer 4), CR 613.3 (a characteristic-defining ability, Changeling, applies first), CR 611.2a, 611.2c, CR 702.73a.
import { getView, type ObjectView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

const GAINS = 'Target creature gains all creature types until end of turn.';
const LOSES = 'Target creature loses all creature types until end of turn.';
const INVERT = 'Target creature gets +3/-3 and loses all creature types until end of turn.';
const SHIELDS =
  'Creatures target player controls get +0/+1 and gain all creature types until end of turn.';
const ADAPT =
  "Creatures you control are the chosen type in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.";

const END = 'untilEndOfTurn';

describe('what the grammar reads', () => {
  test('gains all creature types', () => {
    expect(readAll(GAINS, 'instant').spell).toMatchObject({
      effect: {
        kind: 'setTypes',
        allCreatureTypes: true,
        duration: END,
        objects: { kind: 'target' },
      },
    });
  });

  test('loses all creature types', () => {
    expect(readAll(LOSES, 'instant').spell).toMatchObject({
      effect: { kind: 'setTypes', loseCreatureTypes: true, duration: END },
    });
  });

  test('a change of power and toughness and the loss are two effects of one target', () => {
    const { spell } = readAll(INVERT, 'instant');
    expect(spell).toMatchObject({
      targets: [{ id: 't1' }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'modifyPt', power: 3, toughness: -3, duration: END },
          { kind: 'setTypes', loseCreatureTypes: true, duration: END },
        ],
      },
    });
    expect(spell?.targets).toHaveLength(1);
  });

  test('the creatures a player controls, and the chosen type of the creatures you control', () => {
    expect(readAll(SHIELDS, 'instant').spell).toMatchObject({
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'modifyPt', power: 0, toughness: 1 },
          { kind: 'setTypes', allCreatureTypes: true },
        ],
      },
    });
    expect(readAll(ADAPT, 'enchantment').abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'giveChosenCreatureType',
          what: { types: ['creature'], controller: 'you' },
          alsoCardsAndSpells: true,
        },
      },
    ]);
  });

  test('near misses stay unread', () => {
    for (const text of [
      'Target creature gains all creature types and you draw a card.',
      'Target creature gains all creature types until your next turn.',
      'Target creature gains all land types until end of turn.',
      'Target creature gains all creature types and flying until end of turn.',
      'Target creatures gain all creature types until end of turn.',
    ]) {
      expect(dropped(text, 'instant').text, text).toBe(text);
    }
    expect(dropped(ADAPT.split('. ')[0] ?? '', 'enchantment').text).toBe(
      ADAPT.split('. ')[0] ?? '',
    );
  });
});

const AMOEBOID = parsed(
  'SYNTHETIC Amoeba Changer',
  'Artifact Creature — Shapeshifter',
  `Changeling (This card is every creature type.)\n{T}: ${GAINS}\n{T}: ${LOSES}`,
  { manaCost: '{3}', power: '1', toughness: '1' },
);
const INVERSION = parsed(
  'SYNTHETIC Inverted Name',
  'Kindred Instant — Shapeshifter',
  `Changeling (This card is every creature type.)\n${INVERT}`,
  { manaCost: '{1}{B}', colors: ['B'] },
);
const VELIS = parsed(
  'SYNTHETIC Velis Shields',
  'Kindred Instant — Shapeshifter',
  `Changeling (This card is every creature type.)\n${SHIELDS}`,
  { manaCost: '{1}{W}', colors: ['W'] },
);
const ADAPTATION = parsed(
  'SYNTHETIC Arcane Shift',
  'Enchantment',
  `As ~ enters, choose a creature type.\n${ADAPT}`,
  { manaCost: '{3}{U}', colors: ['U'] },
);

/** The creature types the card has now, as the view of its owner lists it in the zone. */
const subtypesOf = (
  g: ScenarioGame,
  name: string,
  zone: 'battlefield' | 'stack' | 'hand' | 'graveyard',
  seat: number,
): readonly string[] => {
  const view = getView(g.state, seat);
  const pool: readonly ObjectView[] =
    zone === 'battlefield'
      ? view.battlefield
      : zone === 'stack'
        ? view.stack
        : ((zone === 'hand' ? view.seats[seat]?.hand : view.seats[seat]?.graveyard) ?? []);
  const found = pool.find((o) => o.name === name && o.controller === seat);
  if (found === undefined) throw new Error(`${name} is not in ${zone} of seat ${seat}`);
  return found.subtypes;
};

/** A table of 3 or 4 seats, each with a library; the caller sets up seats 0 to 2 and `finish` builds it with seat 0 to act. */
function table(seats: 3 | 4) {
  const b = scenario({ seats });
  return {
    builder: b,
    finish() {
      if (seats === 4) b.seat(3).library(...FILLER);
      return b.at('precombatMain', { active: 0 }).build();
    },
  };
}

describe('Amoeboid Changeling: {T}: Target creature gains / loses all creature types', () => {
  test.each([3, 4] as const)(
    '%i seats: gains every creature type, keeping its own, until end of turn',
    (seats) => {
      const t = table(seats);
      t.builder
        .define(AMOEBOID)
        .seat(0)
        .library(...FILLER)
        .battlefield(AMOEBOID.name)
        .battlefield(BEARS)
        .seat(1)
        .library(...FILLER)
        .seat(2)
        .library(...FILLER);
      const g = t.finish();
      g.act(0).activate(AMOEBOID.name, { ability: 1, targets: [{ name: BEARS }] });
      g.passAll();
      const types = subtypesOf(g, BEARS, 'battlefield', 0);
      expect(types).toContain('Bear');
      expect(types).toContain('Elf');
      expect(types).toContain('Shapeshifter');
      expect(types.length).toBeGreaterThan(100);
      g.expect.derived(BEARS, { types: ['creature'] });
      g.advanceTo('upkeep', { turn: 'next' });
      expect(subtypesOf(g, BEARS, 'battlefield', 0)).toEqual(['Bear']);
      g.expect.invariants();
    },
  );

  test.each([3, 4] as const)(
    '%i seats: a creature of an opponent loses its creature types until end of turn',
    (seats) => {
      const t = table(seats);
      t.builder
        .define(AMOEBOID)
        .seat(0)
        .library(...FILLER)
        .battlefield(AMOEBOID.name)
        .seat(1)
        .library(...FILLER)
        .seat(2)
        .library(...FILLER)
        .battlefield(ANGEL);
      const g = t.finish();
      g.act(0).activate(AMOEBOID.name, { ability: 2, targets: [{ name: ANGEL }] });
      g.passAll();
      expect(subtypesOf(g, ANGEL, 'battlefield', 2)).toEqual([]);
      g.expect.derived(ANGEL, { types: ['creature'], subtypes: [] });
      g.expect.pt(ANGEL, 4, 4);
      g.advanceTo('upkeep', { turn: 'next' });
      expect(subtypesOf(g, ANGEL, 'battlefield', 2)).toEqual(['Angel']);
    },
  );

  test('a Changeling loses every creature type too: the effect comes after the characteristic-defining ability (CR 613.3)', () => {
    const g = scenario()
      .define(AMOEBOID)
      .seat(0)
      .library(...FILLER)
      .battlefield(AMOEBOID.name)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    expect(subtypesOf(g, AMOEBOID.name, 'battlefield', 0).length).toBeGreaterThan(100);
    g.act(0).activate(AMOEBOID.name, { ability: 2, targets: [{ name: AMOEBOID.name }] });
    g.passAll();
    // It keeps its card types (artifact creature) and loses every creature type.
    expect(subtypesOf(g, AMOEBOID.name, 'battlefield', 0)).toEqual([]);
    g.expect.derived(AMOEBOID.name, { types: ['artifact', 'creature'] });
  });

  test('gaining them after losing them (a later timestamp) gives them back', () => {
    const g = scenario()
      .define(AMOEBOID)
      .seat(0)
      .library(...FILLER)
      .battlefield(AMOEBOID.name, { count: 2 })
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(`${AMOEBOID.name}[0]`, { ability: 2, targets: [{ name: BEARS }] });
    g.passAll();
    expect(subtypesOf(g, BEARS, 'battlefield', 0)).toEqual([]);
    g.act(0).activate(`${AMOEBOID.name}[1]`, { ability: 1, targets: [{ name: BEARS }] });
    g.passAll();
    expect(subtypesOf(g, BEARS, 'battlefield', 0)).toContain('Elf');
  });
});

describe('Nameless Inversion: target creature gets +3/-3 and loses all creature types', () => {
  test.each([3, 4] as const)('%i seats: +3/-3 and no creature types on a far seat', (seats) => {
    const t = table(seats);
    t.builder
      .define(INVERSION)
      .seat(0)
      .library(...FILLER)
      .hand(INVERSION.name)
      .battlefield('Swamp', { count: 2 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .battlefield(ANGEL);
    const g = t.finish();
    g.act(0).cast(INVERSION.name, { targets: [{ name: ANGEL }], pay: true });
    g.passAll();
    g.expect.pt(ANGEL, 7, 1);
    expect(subtypesOf(g, ANGEL, 'battlefield', 2)).toEqual([]);
    g.expect.zone(INVERSION.name, 'graveyard', { seat: 0 });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(ANGEL, 4, 4);
    expect(subtypesOf(g, ANGEL, 'battlefield', 2)).toEqual(['Angel']);
  });

  test('a creature of toughness 3 or less dies (CR 704.5f)', () => {
    const g = scenario()
      .define(INVERSION)
      .seat(0)
      .library(...FILLER)
      .hand(INVERSION.name)
      .battlefield('Swamp', { count: 2 })
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(INVERSION.name, { targets: [{ name: BEARS }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });
});

describe('Shields of Velis Vel: creatures target player controls get +0/+1 and gain all creature types', () => {
  test.each([3, 4] as const)(
    '%i seats: only the creatures of the targeted player, until end of turn',
    (seats) => {
      const t = table(seats);
      t.builder
        .define(VELIS)
        .seat(0)
        .library(...FILLER)
        .hand(VELIS.name)
        .battlefield('Plains', { count: 2 })
        .battlefield(BEARS)
        .seat(1)
        .library(...FILLER)
        .battlefield(ANGEL)
        .seat(2)
        .library(...FILLER)
        .battlefield('Serra Angel');
      const g = t.finish();
      g.act(0).cast(VELIS.name, { targets: [{ player: 1 }], pay: true });
      g.passAll();
      g.expect.pt({ name: ANGEL, seat: 1 }, 4, 5);
      expect(subtypesOf(g, ANGEL, 'battlefield', 1)).toContain('Elf');
      expect(subtypesOf(g, ANGEL, 'battlefield', 1)).toContain('Angel');
      // The creatures of seat 0 and of seat 2 are not touched.
      g.expect.pt(BEARS, 2, 2);
      expect(subtypesOf(g, BEARS, 'battlefield', 0)).toEqual(['Bear']);
      expect(subtypesOf(g, ANGEL, 'battlefield', 2)).toEqual(['Angel']);
      g.advanceTo('upkeep', { turn: 'next' });
      g.expect.pt({ name: ANGEL, seat: 1 }, 4, 4);
      expect(subtypesOf(g, ANGEL, 'battlefield', 1)).toEqual(['Angel']);
    },
  );
});

describe('Arcane Adaptation: the creatures you control, creature spells and cards are the chosen type', () => {
  test.each([3, 4] as const)(
    '%i seats: the battlefield, the hand, the graveyard and the stack of its controller only',
    (seats) => {
      const t = table(seats);
      t.builder
        .define(ADAPTATION)
        .seat(0)
        .library(...FILLER)
        .battlefield(ADAPTATION.name, { chosen: { creatureType: 'Elf' } })
        .battlefield('Forest', { count: 2 })
        .battlefield(BEARS)
        .hand('Llanowar Elves')
        .graveyard(ANGEL)
        .seat(1)
        .library(...FILLER)
        .hand('Llanowar Elves')
        .seat(2)
        .library(...FILLER)
        .battlefield(BEARS);
      const g = t.finish();
      expect(subtypesOf(g, BEARS, 'battlefield', 0)).toEqual(['Bear', 'Elf']);
      expect(subtypesOf(g, 'Llanowar Elves', 'hand', 0)).toEqual(['Elf', 'Druid']);
      expect(subtypesOf(g, ANGEL, 'graveyard', 0)).toEqual(['Angel', 'Elf']);
      // The creatures and cards of the opponents are not.
      expect(subtypesOf(g, BEARS, 'battlefield', 2)).toEqual(['Bear']);
      g.act(0).cast('Llanowar Elves', { pay: true });
      expect(subtypesOf(g, 'Llanowar Elves', 'stack', 0)).toEqual(['Elf', 'Druid']);
      g.expect.invariants();
    },
  );

  test('the chosen type is added to the creature’s own (Goblin), in hand too', () => {
    const g = scenario()
      .define(ADAPTATION)
      .seat(0)
      .library(...FILLER)
      .battlefield(ADAPTATION.name, { chosen: { creatureType: 'Goblin' } })
      .battlefield(BEARS)
      .hand(ANGEL)
      .seat(1)
      .library(...FILLER)
      .hand(ANGEL)
      .at('precombatMain', { active: 0 })
      .build();
    expect(subtypesOf(g, BEARS, 'battlefield', 0)).toEqual(['Bear', 'Goblin']);
    expect(subtypesOf(g, ANGEL, 'hand', 0)).toEqual(['Angel', 'Goblin']);
    expect(subtypesOf(g, ANGEL, 'hand', 1)).toEqual(['Angel']);
  });

  test('without a chosen type nothing is given', () => {
    const g = scenario()
      .define(ADAPTATION)
      .seat(0)
      .library(...FILLER)
      .battlefield(ADAPTATION.name)
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    expect(subtypesOf(g, BEARS, 'battlefield', 0)).toEqual(['Bear']);
  });
});
