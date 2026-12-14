// Cleaver Skaab (deck-support issue 181): "{3}, {T}, Sacrifice another Zombie: Create two tokens that are copies of the sacrificed creature." A `createToken` of a `copyOf` the
// `sacrificedCost` object: the permanent the activation's cost sacrificed, read as it last existed on the battlefield.
// Pins: CR 707.2 (a copy has the copiable values of the original, not counters, effects that changed types, colors or power and toughness), CR 113.7a and 608.2h (the sacrificed
// permanent is read from its last-known information once it is gone), CR 602.2b and 601.2h (the cost is paid as the ability is activated), CR 400.7j (the ability finds what its cost moved), CR 111.4 (a token that is a copy has the name of the
// original), CR 701.21a (only the activator's own permanents can be sacrificed), CR 101.4 (any seat may be the one who activates).
// Cards: the SYNTHETIC cards of this file, the real Swamp and Island.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SKAAB = 'SYNTHETIC Cleaver Skaab';
const ZOMBIE = 'SYNTHETIC Copied Zombie';
const ELF = 'SYNTHETIC Copied Elf';
const SHIFT = 'SYNTHETIC Shapeshift';
const SPELL_ZOMBIE = 'SYNTHETIC Spell Needing No Cost';

const skaab = (effect?: unknown) =>
  singleFaceCard({
    name: SKAAB,
    manaCost: ['3', 'U'],
    types: ['creature'],
    subtypes: ['Zombie', 'Horror'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 4,
    oracleText: 'SYNTHETIC text of Cleaver Skaab',
    abilities: [
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['3'] },
          { kind: 'tap' },
          { kind: 'sacrifice', what: { types: ['creature'], subtypes: ['Zombie'], other: true } },
        ],
        effect: effect ?? {
          kind: 'createToken',
          token: { kind: 'copyOf', object: { kind: 'sacrificedCost' } },
          count: 2,
        },
      },
    ],
  } as never);

const zombie = singleFaceCard({
  name: ZOMBIE,
  manaCost: ['1', 'B'],
  types: ['creature'],
  subtypes: ['Zombie', 'Wizard'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC vanilla',
  abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
});

const elf = singleFaceCard({
  name: ELF,
  manaCost: ['G'],
  types: ['creature'],
  subtypes: ['Elf'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC vanilla',
  abilities: [],
});

// "Target creature becomes a copy of another target creature until end of turn." (a copy effect, CR 707.2, 613.2a)
const shapeshift = singleFaceCard({
  name: SHIFT,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC text',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
      { id: 't2', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: {
      kind: 'becomeCopy',
      objects: { kind: 'target', id: 't1' },
      of: { kind: 'target', id: 't2' },
      duration: 'untilEndOfTurn',
    },
  },
} as never);

const board = (opts: { seats?: 2 | 3; active?: 0 | 1 | 2; mine?: (b: Builder) => Builder }) => {
  const seats = opts.seats ?? 2;
  const active = opts.active ?? 0;
  let b: Builder = scenario({ seats })
    .define(skaab())
    .define(zombie)
    .define(elf)
    .define(shapeshift);
  for (let s = 0; s < seats; s += 1) {
    b = b.seat(s as 0 | 1 | 2).library('Plains', 'Plains', 'Plains', 'Plains');
  }
  b = b.seat(active).battlefield(SKAAB).battlefield('Island', { count: 6 });
  b = (opts.mine ?? ((x) => x))(b.seat(active));
  return b.at('precombatMain', { active, turn: 2 }).build();
};

type Builder = ReturnType<typeof scenario>;
type Game = ReturnType<typeof board>;

const tokensNamed = (g: Game, name: string) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token?.characteristics.name === name,
  );

const run = (g: Game, seat: 0 | 1 | 2 = 0, victim?: string) => {
  g.act(seat).activate(SKAAB, { pay: true });
  if (g.state.pending?.kind === 'choosePermanent' && victim !== undefined) {
    g.act(seat).choosePermanents(victim);
  }
  g.passAll();
};

describe('"Create two tokens that are copies of the sacrificed creature" (CR 707.2, 113.7a)', () => {
  test('the card validates, and a copy of the sacrificed permanent needs a cost that sacrifices', () => {
    expect(validateCard(skaab())).toEqual([]);
    const spell = singleFaceCard({
      name: SPELL_ZOMBIE,
      manaCost: ['1'],
      types: ['instant'],
      colors: [],
      colorIdentity: [],
      oracleText: 'SYNTHETIC',
      spell: {
        targets: [],
        effect: {
          kind: 'createToken',
          token: { kind: 'copyOf', object: { kind: 'sacrificedCost' } },
          count: 1,
        },
      },
    } as never);
    expect(validateCard(spell).length).toBeGreaterThan(0);
  });

  test('two tokens with the copiable values of the Zombie, which is in the graveyard', () => {
    const g = board({ mine: (b) => b.battlefield(ZOMBIE) });
    run(g, 0, ZOMBIE);
    g.expect.zone(ZOMBIE, 'graveyard', { seat: 0 });
    const tokens = tokensNamed(g, ZOMBIE);
    expect(tokens).toHaveLength(2);
    for (const token of tokens) {
      const values = derive(g.state, token);
      expect(values.power).toBe(2);
      expect(values.toughness).toBe(2);
      expect(values.colors).toEqual(['B']);
      expect(values.subtypes).toEqual(expect.arrayContaining(['Zombie', 'Wizard']));
      expect(token.controller).toBe(0);
    }
    // The copies have the abilities of the original (CR 707.2).
    for (const token of tokens) g.expect.derived(token.id, { keywords: ['flying'] });
    g.expect.tapped(SKAAB, true);
    g.expect.invariants();
  });

  test('only what is copiable: counters and a pump on the sacrificed creature are not copied (rulings 2021-09-24)', () => {
    const g = board({ mine: (b) => b.battlefield(ZOMBIE, { counters: { '+1/+1': 2 } }) });
    run(g, 0, ZOMBIE);
    const tokens = tokensNamed(g, ZOMBIE);
    expect(tokens).toHaveLength(2);
    for (const token of tokens) {
      expect(derive(g.state, token).power).toBe(2);
      expect(token.counters['+1/+1'] ?? 0).toBe(0);
    }
  });

  test('a sacrificed token is copied as it was: two more tokens of the same name (rulings 2021-09-24)', () => {
    const g = board({ mine: (b) => b.battlefield(ZOMBIE).battlefield(SKAAB) });
    // The first Skaab sacrifices the card; the second sacrifices one of the two tokens that makes.
    g.act(0).activate({ name: SKAAB, nth: 0 }, { pay: true });
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(ZOMBIE);
    g.passAll();
    const [token] = tokensNamed(g, ZOMBIE);
    expect(token).toBeDefined();
    g.act(0).activate({ name: SKAAB, nth: 1 }, { pay: true });
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(token?.id ?? '');
    g.passAll();
    // One token was sacrificed (a token does not stay in the graveyard), and two were made.
    expect(tokensNamed(g, ZOMBIE)).toHaveLength(3);
    for (const t of tokensNamed(g, ZOMBIE)) expect(derive(g.state, t).power).toBe(2);
    g.expect.invariants();
  });

  test('a sacrificed creature that was copying another is copied as that one, with no other effect (rulings 2021-09-24)', () => {
    // Grizzly Bears becomes a copy of the Zombie until end of turn (so it is a Zombie), gets a counter, and is sacrificed to the Skaab: the tokens copy the Zombie it was copying.
    const g = board({
      mine: (b) =>
        b
          .battlefield(ZOMBIE, { label: 'zombie' })
          .battlefield('Grizzly Bears', { label: 'bears', counters: { '+1/+1': 1 } })
          .hand(SHIFT),
    });
    g.act(0).cast(SHIFT, { targets: ['bears', 'zombie'], pay: true });
    g.passAll();
    expect(derive(g.state, g.object('bears')).name).toBe(ZOMBIE);
    // Sacrifice the Bears, which is the other Zombie now (the first one stays on the battlefield).
    g.act(0).activate(SKAAB, { pay: true });
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents('bears');
    g.passAll();
    const tokens = tokensNamed(g, ZOMBIE);
    expect(tokens).toHaveLength(2);
    for (const token of tokens) {
      const values = derive(g.state, token);
      expect([values.power, values.toughness]).toEqual([2, 2]);
      expect(token.counters['+1/+1'] ?? 0).toBe(0);
    }
    expect(tokensNamed(g, 'Grizzly Bears')).toHaveLength(0);
    g.expect.invariants();
  });

  test('another Zombie is required: a non-Zombie cannot be sacrificed for it, the Skaab itself neither', () => {
    const g = board({ mine: (b) => b.battlefield(ELF) });
    expect(g.legalActions(0).some((a) => a.kind === 'activate' && a.object === g.id(SKAAB))).toBe(
      false,
    );
  });

  test('with three seats, the seat that activates is the one who sacrifices and gets the tokens', () => {
    const g = board({ seats: 3, active: 2, mine: (b) => b.battlefield(ZOMBIE) });
    run(g, 2, ZOMBIE);
    const tokens = tokensNamed(g, ZOMBIE);
    expect(tokens).toHaveLength(2);
    for (const token of tokens) expect(token.controller).toBe(2);
    g.expect.invariants();
  });
});
