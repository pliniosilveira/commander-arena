// Psychic Paper: "As this Equipment becomes attached to a creature, choose a creature card name and a creature type. Equipped creature has ward {1}, it can't be blocked, and its name
// and creature type are the last chosen name and creature type. Equip {2}" (the card of this file is SYNTHETIC: it carries the AST the real card lowers to).
// Pins: CR 614.12a by analogy (the choice is made before the event), CR 701.3b (attaching to what it is attached to asks nothing), CR 701.3c (a new attachment asks again),
// CR 612.8 (a set name replaces the names the object had), CR 205.1a (a set creature type replaces the creature types), CR 613.1d, CR 607.2d (the last choice), ruling 2023-10-13
// (only an existing creature type), the legend rule read with the set name.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const PAPER = 'SYNTHETIC Psychic Paper';
const BEARS = 'Grizzly Bears';
const SHIFTER = 'SYNTHETIC Shifter';
const HERO = 'SYNTHETIC Hero';
const TWIN = 'SYNTHETIC Twin';
const LORD = 'SYNTHETIC Goblin Lord';
const RETURNER = 'SYNTHETIC Returner';
const THIEF = 'SYNTHETIC Meddler';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const paper = singleFaceCard({
  name: PAPER,
  manaCost: ['2'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText:
    "As this Equipment becomes attached to a creature, choose a creature card name and a creature type. Equipped creature has ward {1}, it can't be blocked, and its name and creature type are the last chosen name and creature type. Equip {2}",
  abilities: [
    { kind: 'replacement', replacement: { kind: 'asAttachedChoose', what: 'cardNameAndType' } },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached', types: ['creature'] },
        keyword: { kind: 'ward', cost: [{ kind: 'mana', symbols: ['1'] }] },
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: { kind: 'attached', types: ['creature'] },
        restriction: 'cantBeBlocked',
      },
    },
    {
      kind: 'static',
      static: { kind: 'nameAndTypeAsChosen', subject: { kind: 'attached', types: ['creature'] } },
    },
    { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['2'] }] } },
  ],
});

const creature = (name: string, extra: Partial<Parameters<typeof singleFaceCard>[0]> = {}) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Elf'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC',
    abilities: [],
    ...extra,
  });

const shifter = creature(SHIFTER, {
  abilities: [{ kind: 'keyword', keyword: { kind: 'changeling' } }],
});
const hero = creature(HERO, { supertypes: ['legendary'] });
const twin = creature(TWIN, { supertypes: ['legendary'], subtypes: ['Human'] });
const lord = creature(LORD, {
  subtypes: ['Wizard'],
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'filter', filter: { subtypes: ['Goblin'], controller: 'you' } },
        power: 1,
        toughness: 1,
      },
    },
  ],
});
const returner = creature(RETURNER, {
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'graveyard', subtypes: ['Equipment'] } },
        },
        {
          id: 't2',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          },
        },
      ],
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'target', id: 't1' },
        to: 'battlefield',
        attachTo: { kind: 'target', id: 't2' },
      },
    },
  ],
});
const thief = creature(THIEF, {
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', subtypes: ['Equipment'] } },
        },
        {
          id: 't2',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: {
        kind: 'attach',
        object: { kind: 'target', id: 't1' },
        to: { kind: 'target', id: 't2' },
      },
    },
  ],
});

function board(seats: 2 | 3 = 2) {
  const b = scenario({ seats })
    .seat(0)
    .define(paper)
    .define(shifter)
    .define(hero)
    .define(twin)
    .define(lord)
    .define(returner)
    .define(thief)
    .library(...LIBRARY)
    .battlefield(PAPER, ...Array.from({ length: 6 }, () => 'Plains'))
    .battlefield(BEARS)
    .battlefield(SHIFTER)
    .battlefield(HERO)
    .battlefield(TWIN)
    .battlefield(LORD)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS);
  return (seats === 3 ? b.seat(2).library(...LIBRARY) : b)
    .at('precombatMain', { active: 0 })
    .build();
}

type Game = ReturnType<typeof board>;

/** Equips `target` and answers both questions. */
function equip(g: Game, target: string, name: string, type: string): void {
  g.act(0).activate(PAPER, { targets: [target], pay: true });
  g.passAll();
  g.act(0).chooseOption(name);
  g.act(0).chooseOption(type);
}

const nameOf = (g: Game, what: string) => derive(g.state, g.object(what)).name;
const typesOf = (g: Game, what: string) => derive(g.state, g.object(what)).subtypes;

describe('Psychic Paper', () => {
  test('the card is valid, and reading the choice needs the question', () => {
    expect(validateCard(paper)).toEqual([]);
    const unasked = {
      ...paper,
      faces: paper.faces.map((f) => ({
        ...f,
        abilities: f.abilities.filter((a) => a.kind !== 'replacement'),
      })),
    };
    expect(validateCard(unasked as typeof paper).length).toBeGreaterThan(0);
  });

  test('equipping asks for a creature card name and then a creature type before it attaches', () => {
    const g = board();
    g.act(0).activate(PAPER, { targets: [HERO], pay: true });
    g.expect.pending('priority', 0);
    g.passAll();
    let d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected the name question');
    expect(d.purpose).toBe('resolvingCardName');
    expect(d.options).toContain('Grizzly Bears');
    g.expect.attached(PAPER, null);
    g.act(0).chooseOption('Llanowar Elves');
    d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected the type question');
    expect(d.purpose).toBe('creatureType');
    expect(d.options).toContain('Goblin');
    expect(d.options).toContain('Time Lord');
    expect(d.options).not.toContain('Artifact');
    g.expect.attached(PAPER, null);
    expect(nameOf(g, HERO)).toBe(HERO);
    g.act(0).chooseOption('Goblin');
    g.expect.attached(PAPER, HERO);
    expect(nameOf(g, HERO)).toBe('Llanowar Elves');
    expect(typesOf(g, HERO)).toEqual(['Goblin']);
    g.expect.invariants();
  });

  test('the creature has ward, and a tribal effect sees the chosen type', () => {
    const g = board();
    equip(g, HERO, HERO, 'Goblin');
    g.expect.pt(HERO, 2, 2);
    expect(
      derive(g.state, g.object(HERO)).abilities.some(
        (a) => a.kind === 'keyword' && a.keyword.kind === 'ward',
      ),
    ).toBe(true);
  });

  test('a changeling keeps only the chosen creature type', () => {
    const g = board();
    equip(g, SHIFTER, 'Grizzly Bears', 'Bear');
    expect(typesOf(g, SHIFTER)).toEqual(['Bear']);
    expect(nameOf(g, SHIFTER)).toBe('Grizzly Bears');
  });

  test('equipping the creature it is on asks nothing; another creature asks again and the last choice stands', () => {
    const g = board();
    equip(g, HERO, 'Grizzly Bears', 'Bear');
    g.act(0).activate(PAPER, { targets: [HERO], pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
    equip(g, SHIFTER, 'Llanowar Elves', 'Elf');
    expect(nameOf(g, HERO)).toBe(HERO);
    expect(typesOf(g, HERO)).toEqual(['Elf']);
    expect(nameOf(g, SHIFTER)).toBe('Llanowar Elves');
    expect(g.object(PAPER).chosen).toEqual({ cardName: 'Llanowar Elves', creatureType: 'Elf' });
  });

  test('the legend rule reads the chosen name', () => {
    const g = board();
    const both = [g.id(HERO), g.id(TWIN)].sort();
    equip(g, HERO, TWIN, 'Human');
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected the legend rule question');
    expect(d.purpose).toBe('legendRule');
    expect([...d.legal].sort()).toEqual(both);
  });

  test('an effect that attaches it asks the controller of the Equipment', () => {
    const g = scenario()
      .seat(0)
      .define(paper)
      .library(...LIBRARY)
      .battlefield(PAPER, BEARS)
      .seat(1)
      .define(thief)
      .library(...LIBRARY)
      .battlefield(THIEF)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).activate(THIEF, { targets: [PAPER, THIEF] });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('Grizzly Bears');
    g.act(0).chooseOption('Bear');
    g.expect.attached(PAPER, THIEF);
    expect(nameOf(g, THIEF)).toBe('Grizzly Bears');
  });

  test('put onto the battlefield attached, it asks before it enters', () => {
    const g = scenario()
      .seat(0)
      .define(paper)
      .define(returner)
      .library(...LIBRARY)
      .graveyard(PAPER)
      .battlefield(RETURNER, BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(RETURNER, { targets: [PAPER, BEARS] });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('Llanowar Elves');
    g.act(0).chooseOption('Elf');
    g.expect.attached(PAPER, BEARS);
    expect(nameOf(g, BEARS)).toBe('Llanowar Elves');
    expect(typesOf(g, BEARS)).toEqual(['Elf']);
    g.expect.invariants();
  });

  test('with three seats no opponent can block it and each sees the chosen name', () => {
    const g = board(3);
    equip(g, HERO, 'Llanowar Elves', 'Elf');
    expect(derive(g.state, g.object(HERO)).restrictions).toContain('cantBeBlocked');
    expect(nameOf(g, HERO)).toBe('Llanowar Elves');
    g.expect.invariants();
  });

  test('attached some other way, with nothing chosen, the creature keeps its name and types', () => {
    const g = scenario()
      .seat(0)
      .define(paper)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield(PAPER, { attachedTo: BEARS })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    expect(nameOf(g, BEARS)).toBe('Grizzly Bears');
    expect(typesOf(g, BEARS)).toEqual(['Bear']);
  });
});
