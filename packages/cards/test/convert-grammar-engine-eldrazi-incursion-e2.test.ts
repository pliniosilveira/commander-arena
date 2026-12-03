// The Eldrazi Incursion deck (issue 115), group E2: type-changing and choice effects. REAL cards of the golden corpus read through the grammar only (no override), defined in an
// engine scenario and played through applyAction on three and four seats: Inversion Behemoth ("At the beginning of combat on your turn, switch the power and toughness of each of any
// number of target creatures until end of turn", CR 613.4d, 115.1, 514.2) and Imprisoned in the Moon ("Enchanted permanent is a colorless land with \"{T}: Add {C}\" and
// loses all other card types and abilities.", CR 613.1d-f, 205.1a, 704.5m, 704.5n) and Selective Obliteration ("Each player chooses a color. Then exile each permanent unless it's
// colorless or it's only the color its controller chose.", CR 105.1, 105.2, 101.4, 608.2d).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const BEHEMOTH = real('Inversion Behemoth');
const MOON = real('Imprisoned in the Moon');
const OBLITERATION = real('Selective Obliteration');
/** SYNTHETIC: a green instant that gives +3/+3 until end of turn. */
const GROWTH = parsed(
  'SYNTHETIC Growth',
  'Instant',
  'Target creature gets +3/+3 until end of turn.',
  {
    manaCost: '{G}',
  },
);
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';

describe('the cards read', () => {
  test.each([BEHEMOTH, MOON, OBLITERATION])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Inversion Behemoth: a switch of each of any number of target creatures, at the beginning of combat on your turn', () => {
    const [trigger] = BEHEMOTH.card.definition.faces[0]?.abilities ?? [];
    expect(trigger).toMatchObject({
      kind: 'triggered',
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          anyNumber: true,
        },
      ],
      effect: {
        kind: 'switchPt',
        objects: { kind: 'target', id: 't1' },
        duration: 'untilEndOfTurn',
      },
    });
  });
});

describe('Imprisoned in the Moon: the statics read', () => {
  test('the types, then the colors, then the loss of all abilities, then the mana ability, all of the attached permanent', () => {
    const [enchant, ...statics] = MOON.card.definition.faces[0]?.abilities ?? [];
    expect(enchant).toMatchObject({ kind: 'keyword', keyword: { kind: 'enchant' } });
    const attached = { kind: 'attached' };
    expect(statics).toEqual([
      { kind: 'static', static: { kind: 'setTypes', subject: attached, types: ['land'] } },
      { kind: 'static', static: { kind: 'setColors', subject: attached, colors: [] } },
      { kind: 'static', static: { kind: 'loseAllAbilities', subject: attached } },
      {
        kind: 'static',
        static: {
          kind: 'grantAbility',
          subject: attached,
          ability: {
            kind: 'mana',
            cost: [{ kind: 'tap' }],
            production: { kind: 'fixed', mana: ['C'] },
          },
        },
      },
    ]);
  });
});

describe('Imprisoned in the Moon (CR 613.1d, 613.1e, 613.1f, 205.1a, 704.5m, 704.5n)', () => {
  const NAME = MOON.golden.name;
  const ANGEL = 'Serra Angel';
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(MOON.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Island', 'Island', 'Island')
      .seat(1)
      .library(...FILLER)
      .battlefield(ANGEL, 'Forest', 'Isamaru, Hound of Konda')
      .battlefield('SYNTHETIC Might Aura', { attachedTo: ANGEL })
      .battlefield('SYNTHETIC Blade', { attachedTo: ANGEL })
      .seat(2)
      .library(...FILLER)
      .battlefield(SPIDER);
    const withFour = seats === 4 ? b.seat(3).library(...FILLER) : b;
    return withFour.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test.each([3, 4] as const)(
    "%i seats: an opponent's creature becomes a colorless land with only {T}: Add {C}; its controller taps it for {C}",
    (seats) => {
      const g = table(seats);
      g.expect.derived(ANGEL, { types: ['creature'], keywords: ['flying', 'vigilance'] });
      g.act(0).cast(NAME, { targets: [ANGEL], pay: true });
      g.passAll();
      g.expect.attached(NAME, ANGEL);
      g.expect.derived(ANGEL, { types: ['land'], subtypes: [], colors: [], keywords: [] });
      // The ruling: an Aura that can no longer enchant it goes to the graveyard, an Equipment becomes unattached and stays.
      g.expect.zone('SYNTHETIC Might Aura', 'graveyard', { seat: 1 });
      g.expect.zone('SYNTHETIC Blade', 'battlefield', { seat: 1 });
      g.expect.attached('SYNTHETIC Blade', null);
      g.act(0).pass();
      g.act(1).tapForMana(ANGEL);
      g.expect.pool(1, 'C');
    },
  );

  test('the ruling: a land keeps its land types and taps only for {C}', () => {
    const g = table(4);
    g.act(0).cast(NAME, { targets: ['Forest'], pay: true });
    g.passAll();
    g.expect.derived('Forest', { types: ['land'], subtypes: ['Forest'], colors: [] });
    g.act(0).pass();
    g.act(1).tapForMana('Forest');
    g.expect.pool(1, 'C');
  });

  test('the ruling: a legendary creature stays legendary', () => {
    const g = table(3);
    g.act(0).cast(NAME, { targets: ['Isamaru, Hound of Konda'], pay: true });
    g.passAll();
    g.expect.derived('Isamaru, Hound of Konda', {
      types: ['land'],
      supertypes: ['legendary'],
      subtypes: [],
      colors: [],
    });
  });

  test('a creature of another opponent is a legal target too: it loses reach and its creature type', () => {
    const g = table(4);
    g.act(0).cast(NAME, { targets: [SPIDER], pay: true });
    g.passAll();
    g.expect.derived(SPIDER, { types: ['land'], subtypes: [], keywords: [] });
  });
});

describe('Inversion Behemoth (CR 613.4d, 115.1, 514.2)', () => {
  const NAME = BEHEMOTH.golden.name;
  const table = (seats: 3 | 4, active: 0 | 1) => {
    const b = scenario({ seats })
      .define(BEHEMOTH.card.definition)
      .define(GROWTH)
      .seat(0)
      .library(...FILLER)
      .hand(GROWTH.name)
      .battlefield(NAME, 'Forest')
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS)
      .seat(2)
      .library(...FILLER)
      .battlefield(SPIDER);
    const withFour = seats === 4 ? b.seat(3).library(...FILLER) : b;
    return withFour.at('precombatMain', { active, turn: 3 }).build();
  };

  test.each([3, 4] as const)(
    '%i seats: the creatures of two opponents and its own are switched until end of turn',
    (seats) => {
      const g = table(seats, 0);
      g.advanceTo('beginningOfCombat', { attack: false });
      g.act(0).chooseTargets(NAME, BEARS, SPIDER);
      g.passAll();
      g.expect.pt(NAME, 9, 2);
      g.expect.pt(BEARS, 2, 2);
      g.expect.pt(SPIDER, 4, 2);
      // CR 514.2: the switch ends in the cleanup step.
      g.advanceTo('precombatMain', { turn: 'next' });
      g.expect.pt(NAME, 2, 9);
      g.expect.pt(SPIDER, 2, 4);
    },
  );

  test('any number includes none: no creature changes', () => {
    const g = table(4, 0);
    g.advanceTo('beginningOfCombat', { attack: false });
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.pt(NAME, 2, 9);
    g.expect.pt(SPIDER, 2, 4);
  });

  test('the ruling: a pump given after the switch adds to the switched values (layer 7d applies last)', () => {
    const g = table(3, 0);
    g.advanceTo('beginningOfCombat', { attack: false });
    g.act(0).chooseTargets(SPIDER);
    g.passAll();
    g.expect.pt(SPIDER, 4, 2);
    g.act(0).cast(GROWTH.name, { targets: [SPIDER], pay: true });
    g.passAll();
    // 2/4 switched is 4/2; +3/+3 later is 5/7 switched to 7/5.
    g.expect.pt(SPIDER, 7, 5);
  });

  test("on an opponent's turn it does not trigger", () => {
    const g = table(4, 1);
    g.advanceTo('beginningOfCombat', { attack: false });
    g.expect.stack([]);
    g.expect.pt(NAME, 2, 9);
  });
});

describe('Selective Obliteration (CR 105.1, 105.2a, 105.2c, 101.4, 608.2d)', () => {
  const NAME = OBLITERATION.golden.name;
  const CZAR = 'SYNTHETIC Czar of Two Colors';
  const ANGEL = 'Serra Angel';

  test('the AST: every player chooses one of the five colors, then the exile reads the choices', () => {
    expect(OBLITERATION.card.definition.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'eachPlayerChooses',
          players: { kind: 'eachPlayer' },
          options: ['white', 'blue', 'black', 'red', 'green'],
        },
        {
          kind: 'exile',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', notColorlessNorOnlyChosenColor: true },
          },
        },
      ],
    });
  });

  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(OBLITERATION.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Sol Ring', 'Island', 'Island', 'Island', ANGEL, BEARS, CZAR)
      .seat(1)
      .library(...FILLER)
      .battlefield(ANGEL, BEARS, 'Forest')
      .seat(2)
      .library(...FILLER)
      .battlefield(SPIDER, 'Llanowar Elves');
    const withFour =
      seats === 4
        ? b
            .seat(3)
            .library(...FILLER)
            .battlefield(BEARS)
        : b;
    return withFour.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test.each([3, 4] as const)(
    '%i seats: each player keeps only their permanents of the one color they chose, and every colorless one',
    (seats) => {
      const g = table(seats);
      g.act(0).cast(NAME, { pay: true });
      g.passAll();
      // The ruling: in turn order, starting with the active player (CR 101.4).
      g.expect.pending('chooseOption', 0);
      g.act(0).chooseOption('white');
      g.expect.pending('chooseOption', 1);
      g.act(1).chooseOption('green');
      g.expect.pending('chooseOption', 2);
      g.act(2).chooseOption('green');
      if (seats === 4) g.act(3).chooseOption('red');
      // Seat 0 chose white: its Angel stays, its Bears and its two-color Czar go; the Sol Ring and the lands are colorless (CR 105.2c).
      g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
      g.expect.zone(BEARS, 'exile', { seat: 0 });
      g.expect.zone(CZAR, 'exile', { seat: 0 });
      g.expect.zone('Sol Ring', 'battlefield', { seat: 0 });
      g.expect.zone('Island', 'battlefield', { seat: 0 });
      // The ruling: one player's choice says nothing of another player's permanents. Seat 1 chose green: its Bears stay, its Angel goes.
      g.expect.zone(BEARS, 'battlefield', { seat: 1 });
      g.expect.zone(ANGEL, 'exile', { seat: 1 });
      g.expect.zone('Forest', 'battlefield', { seat: 1 });
      g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
      g.expect.zone('Llanowar Elves', 'battlefield', { seat: 2 });
      if (seats === 4) g.expect.zone(BEARS, 'exile', { seat: 3 });
    },
  );

  test('the ruling: a multicolored permanent goes whatever its controller chose', () => {
    const g = table(4);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseOption('blue');
    g.act(1).chooseOption('white');
    g.act(2).chooseOption('black');
    g.act(3).chooseOption('green');
    g.expect.zone(CZAR, 'exile', { seat: 0 });
    g.expect.zone(ANGEL, 'exile', { seat: 0 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'exile', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 3 });
  });
});
