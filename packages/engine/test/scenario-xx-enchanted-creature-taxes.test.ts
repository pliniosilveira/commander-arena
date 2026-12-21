// "Enchanted creature can't attack or block unless its controller pays {3}." and "Activated abilities of enchanted creature cost {3} more to activate." (Psemilla deck, issue 1165).
// Pins: CR 508.1d (a player is never required to pay a cost to attack), CR 508.1h (the total cost to attack: only the taxed creature pays, whatever it attacks), CR 509.1c (a player is
// never required to pay a cost to block, so the requirements of the creatures that block for free still bind), CR 509.1d (the total cost to block is the sum of what each blocker costs),
// CR 601.2f and 602.2b (the increase is part of the total cost of an activation, whoever activates it), CR 605.1a and 605.3 (a mana ability is an activated ability: it costs more too, and
// the payment planner pays its cost). Three seats where it matters. Cards are SYNTHETIC: the AST is written here by hand; the real card is tested in packages/cards.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type CardDefinition, getLegalActions, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RAYS = 'SYNTHETIC Heavy Rays';
const TOLL = 'SYNTHETIC Toll Bridge'; // creatures can't block unless their controller pays {1} for each of those creatures
const LURE = 'SYNTHETIC Rays Lure';
const WELL = 'SYNTHETIC Rays Well'; // a 1/1 creature, {1}: you gain 1 life
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 6 }, () => 'Island');

const HOST = { hostOfSource: true } as const;
const three = [{ kind: 'mana' as const, symbols: ['3'] }];

const rays = singleFace({
  name: RAYS,
  manaCost: ['W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: { kind: 'attackTax', cost: three, creatures: HOST, anyDefender: true },
    },
    { kind: 'static', static: { kind: 'blockTax', cost: three, creatures: HOST } },
    {
      kind: 'static',
      static: { kind: 'abilityCostIncrease', activators: 'anyone', objects: HOST, amount: 3 },
    },
  ],
});
const well = singleFace({
  name: WELL,
  manaCost: ['1'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1'] }],
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    },
  ],
});
const mustBlock: Ability = {
  kind: 'static',
  static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBlock' },
};
const lure = singleFace({
  name: LURE,
  manaCost: ['1'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC',
  abilities: [mustBlock],
});
const CARDS: readonly CardDefinition[] = [rays, well, lure];

/** A creature of seat 1 by its name (a block names its blocker by seat when three players play). */
const theirs = (name: string) => ({ name, zone: 'battlefield' as const, seat: 1 as const, nth: 0 });

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

/** The blocks declared, as blocker and attacker ids (the DSL's combat expectation names one defender only). */
const blocksOf = (g: Game) =>
  (g.state.combat?.blocks ?? []).map((b) => [b.blocker, b.attacker]).sort();
const pairs = (g: Game, ...list: readonly [Parameters<Game['id']>[0], string][]) =>
  list.map(([b, a]) => [g.id(b), g.id(a)]).sort();

const plains = (n: number) => Array.from({ length: n }, () => 'Plains');

describe('the card is valid', () => {
  test.each(CARDS.map((c) => [c.name, c] as const))('%s', (_, card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

/** Seat 0 has `mine` (a Bears labelled `taxed` carries the Rays of `raysSeat`); seats 1 and 2 are opponents. Seat 0 is at its declaration of attackers. */
function atAttackers(mine: readonly string[], raysSeat: 0 | 1 = 1) {
  const b = scenario({ seats: 3 });
  for (const card of CARDS) b.define(card);
  b.seat(0)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'taxed' })
    .battlefield(...mine);
  if (raysSeat === 0) b.seat(0).battlefield(RAYS, { attachedTo: 'taxed' });
  b.seat(1).library(...LIBRARY);
  if (raysSeat === 1) b.seat(1).battlefield(RAYS, { attachedTo: 'taxed' });
  b.seat(2).library(...LIBRARY);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
}

describe('"Enchanted creature can\'t attack ... unless its controller pays {3}" (CR 508.1d, 508.1h)', () => {
  test('the decision taxes only the enchanted creature, at every target', () => {
    const g = atAttackers([BEARS, ...plains(3)]);
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers')
      throw new Error(`expected declareAttackers, got ${d?.kind}`);
    const taxed = g.id('taxed');
    expect(d.attackCosts).toEqual([
      { target: { kind: 'player', seat: 1 }, cost: ['3'], affordable: 1, attackers: [taxed] },
      { target: { kind: 'player', seat: 2 }, cost: ['3'], affordable: 1, attackers: [taxed] },
    ]);
  });

  test.each([1, 2] as const)('with three lands it attacks seat %i once {3} is paid', (seat) => {
    const g = atAttackers(plains(3));
    g.act(0).attack('taxed', { player: seat });
    g.expect.pending('payMana', 0);
    g.act(0).payAuto();
    g.expect.combat({ attackers: ['taxed'] });
    for (let nth = 0; nth < 3; nth++) {
      g.expect.tapped({ name: 'Plains', zone: 'battlefield', seat: 0, nth }, true);
    }
  });

  test('with two lands it cannot attack, and no listed declaration has it', () => {
    const g = atAttackers(plains(2));
    expect(g.act(0).try.declareAttackers([{ attacker: 'taxed', target: { player: 1 } }]).ok).toBe(
      false,
    );
    const taxed = g.id('taxed');
    const listed = getLegalActions(g.state, 0).filter((a) => a.kind === 'declareAttackers');
    expect(
      listed.some(
        (a) => a.kind === 'declareAttackers' && a.attacks.some((x) => x.attacker === taxed),
      ),
    ).toBe(false);
  });

  test('another creature attacks for free beside it, and the payment is {3} for the one creature', () => {
    const g = atAttackers([BEARS, ...plains(3)]);
    g.act(0).declareAttackers([
      { attacker: 'taxed', target: { player: 1 } },
      { attacker: `${BEARS}[1]`, target: { player: 2 } },
    ]);
    const d = g.state.pending;
    if (d?.kind !== 'payMana') throw new Error(`expected payMana, got ${d?.kind}`);
    expect(d.totalCost).toEqual(['3']);
  });

  test('the other creature attacks with no mana at all, and no payment is asked', () => {
    const g = atAttackers([BEARS]);
    g.act(0).attack(`${BEARS}[1]`, { player: 2 });
    g.expect.combat({ attackers: [`${BEARS}[1]`] });
  });

  test('the Aura of its own controller taxes it too', () => {
    const g = atAttackers(plains(2), 0);
    expect(g.act(0).try.declareAttackers([{ attacker: 'taxed', target: { player: 1 } }]).ok).toBe(
      false,
    );
  });
});

/** Seat 0 attacks seat 1 with two Bears; seat 1 has `theirs`, and a Bears labelled `taxed` that carries the Rays (of seat 2). Seat 1 is at its declaration of blockers. */
function atBlockers(theirs: readonly string[], toll = false) {
  const b = scenario({ seats: 3 });
  for (const card of CARDS) b.define(card);
  b.seat(0)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'a' })
    .battlefield(BEARS, { label: 'b' });
  b.seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'taxed' })
    .battlefield(...theirs);
  b.seat(2)
    .library(...LIBRARY)
    .battlefield(RAYS, { attachedTo: 'taxed' });
  if (toll) b.seat(2).battlefield(TOLL);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([
    { attacker: 'a', target: { player: 1 } },
    { attacker: 'b', target: { player: 1 } },
  ]);
  g.advanceTo('declareBlockers');
  return g;
}

describe('"Enchanted creature can\'t ... block unless its controller pays {3}" (CR 509.1c, 509.1d)', () => {
  test('the decision names the enchanted creature as the one that pays', () => {
    const g = atBlockers([ELVES]);
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error(`expected declareBlockers, got ${d?.kind}`);
    expect(d.blockCost).toEqual({
      cost: ['3'],
      affordable: 0,
      source: g.id(RAYS),
      blockers: [g.id('taxed')],
    });
  });

  test('with no mana the enchanted creature cannot block, and another creature blocks for free', () => {
    const g = atBlockers([ELVES]);
    expect(g.act(1).try.declareBlockers([{ blocker: 'taxed', attacker: 'a' }]).ok).toBe(false);
    const listed = g.legalActions(1).filter((a) => a.kind === 'declareBlockers');
    expect(listed).toContainEqual({
      kind: 'declareBlockers',
      blocks: [{ blocker: g.id(ELVES), attacker: g.id('a') }],
    });
    expect(
      listed.some(
        (a) => a.kind === 'declareBlockers' && a.blocks.some((x) => x.blocker === g.id('taxed')),
      ),
    ).toBe(false);
    g.act(1).declareBlockers([{ blocker: ELVES, attacker: 'a' }]);
    expect(blocksOf(g)).toEqual(pairs(g, [theirs(ELVES), 'a']));
  });

  test('with three lands it blocks once {3} is paid; the free creature adds nothing', () => {
    const g = atBlockers([ELVES, ...plains(3)]);
    g.act(1).declareBlockers([
      { blocker: 'taxed', attacker: 'a' },
      { blocker: ELVES, attacker: 'b' },
    ]);
    const d = g.state.pending;
    if (d?.kind !== 'payMana') throw new Error(`expected payMana, got ${d?.kind}`);
    expect(d.purpose).toBe('blockTax');
    expect(d.totalCost).toEqual(['3']);
    g.act(1).payAuto();
    expect(blocksOf(g)).toEqual(pairs(g, ['taxed', 'a'], [theirs(ELVES), 'b']));
  });

  test('with a tax on every blocker the costs add up: {3} and {1} for the enchanted one, {1} for the other', () => {
    const short = atBlockers([WELL, ...plains(4)], true);
    const both = [
      { blocker: 'taxed', attacker: 'a' },
      { blocker: WELL, attacker: 'b' },
    ];
    expect(short.act(1).try.declareBlockers(both).ok).toBe(false);
    const g = atBlockers([WELL, ...plains(5)], true);
    g.act(1).declareBlockers(both);
    const d = g.state.pending;
    if (d?.kind !== 'payMana') throw new Error(`expected payMana, got ${d?.kind}`);
    expect(d.totalCost).toEqual(['3', '1', '1']);
  });

  test('CR 509.1c: a creature that must block and blocks for free still must; the enchanted one is not required', () => {
    const g = atBlockers([LURE, ...plains(3)]);
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error(`expected declareBlockers, got ${d?.kind}`);
    expect(d.candidates.find((c) => c.blocker === g.id(LURE))?.mustBlock).toBe(true);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    g.act(1).declareBlockers([{ blocker: LURE, attacker: 'a' }]);
    expect(blocksOf(g)).toEqual(pairs(g, [theirs(LURE), 'a']));
  });

  test('CR 509.1c: an enchanted creature that must block is not required to pay', () => {
    const b = scenario({ seats: 3 });
    for (const card of CARDS) b.define(card);
    b.seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'a' });
    b.seat(1)
      .library(...LIBRARY)
      .battlefield(LURE, { label: 'taxed' })
      .battlefield(...plains(3));
    b.seat(2)
      .library(...LIBRARY)
      .battlefield(RAYS, { attachedTo: 'taxed' });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('a', { player: 1 });
    g.advanceTo('declareBlockers');
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error(`expected declareBlockers, got ${d?.kind}`);
    expect(d.candidates.find((c) => c.blocker === g.id('taxed'))?.mustBlock).toBeUndefined();
    g.act(1).noBlocks();
    expect(blocksOf(g)).toEqual([]);
    expect(g.state.combat?.attackers.map((a) => a.object)).toEqual([g.id('a')]);
  });
});

/** Seat 0 has the Well (labelled `taxed`, with the Rays of `raysSeat`), another Well and `lands`, at its main phase. */
function withWells(lands: readonly string[], raysSeat: 0 | 1 = 1) {
  const b = scenario({ seats: 3 });
  for (const card of CARDS) b.define(card);
  b.seat(0)
    .library(...LIBRARY)
    .battlefield(WELL, { label: 'taxed' })
    .battlefield(WELL, { label: 'free' })
    .battlefield(...lands);
  if (raysSeat === 0) b.seat(0).battlefield(RAYS, { attachedTo: 'taxed' });
  b.seat(1).library(...LIBRARY);
  if (raysSeat === 1) b.seat(1).battlefield(RAYS, { attachedTo: 'taxed' });
  b.seat(2).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('"Activated abilities of enchanted creature cost {3} more to activate" (CR 601.2f, 602.2b)', () => {
  test.each([0, 1] as const)(
    'the Rays of seat %i: the {1} ability costs {4}, so three lands are not enough and four are',
    (raysSeat) => {
      const short = withWells(plains(3), raysSeat);
      expect(() => short.act(0).activate('taxed', { pay: true })).toThrow();
      const g = withWells(plains(4), raysSeat);
      g.act(0).activate('taxed', { pay: true });
      g.passAll();
      g.expect.life(0, 41);
      for (let nth = 0; nth < 4; nth++) {
        g.expect.tapped({ name: 'Plains', zone: 'battlefield', seat: 0, nth }, true);
      }
    },
  );

  test('the ability of a creature it does not enchant costs what it says', () => {
    const g = withWells(plains(1));
    g.act(0).activate('free', { pay: true });
    g.passAll();
    g.expect.life(0, 41);
  });
});

/** Seat 0 has the Elves (labelled `taxed`, with the Rays of seat 1), `lands` and an Elves card in hand. */
function withElves(lands: readonly string[]) {
  const b = scenario({ seats: 3 });
  for (const card of CARDS) b.define(card);
  b.seat(0)
    .library(...LIBRARY)
    .battlefield(ELVES, { label: 'taxed' })
    .battlefield(...lands)
    .hand(ELVES);
  b.seat(1)
    .library(...LIBRARY)
    .battlefield(RAYS, { attachedTo: 'taxed' });
  b.seat(2).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('CR 605.1a, 605.3: a mana ability of the enchanted creature costs {3} more too', () => {
  test('tapping the Elves for {G} needs {3} in the pool first', () => {
    const g = withElves([]);
    expect(g.act(0).try.tapForMana('taxed').ok).toBe(false);
  });

  test('the Elves alone cannot pay for a {G} spell', () => {
    const g = withElves([]);
    expect(() => g.act(0).cast(ELVES, { pay: true })).toThrow();
  });

  test('three Plains pay the {3} of the Elves, whose {G} casts the spell', () => {
    const g = withElves(plains(3));
    g.act(0).cast(ELVES, { pay: true });
    g.expect.tapped('taxed', true);
    for (let nth = 0; nth < 3; nth++) {
      g.expect.tapped({ name: 'Plains', zone: 'battlefield', seat: 0, nth }, true);
    }
  });
});
