// "Waterbend {N}: Draw a card." (Avatar): the cost of an activated ability whose generic mana may be paid by tapping untapped artifacts and creatures (CR 701.67a, 701.67b).
// Pins: CR 701.67a (pay the cost, and for each generic mana in it tap an untapped artifact or creature rather than pay that mana), CR 701.67b (the taps pay only for the generic
// mana of the waterbend cost, even when the total cost has more generic mana), CR 302.6 (summoning sickness does not matter for a tap that is no {T} ability), CR 601.2h (the costs
// are paid in any order, so the permanents are tapped before the mana), CR 118.3 (a cost that can't be paid can't be paid), CR 733 (a cost can be taken back), CR 101.4/800 (only
// the permanents of the player who activates can be tapped, at a table of three). Cards are SYNTHETIC probes built here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import {
  type Ability,
  applyAction,
  type CardDefinition,
  type Cost,
  getLegalActions,
  isFeatureSupported,
  validateCard,
} from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const PROBE = 'SYNTHETIC Waterbend Probe'; // "Waterbend {3}: Draw a card."
const MIXED = 'SYNTHETIC Waterbend Mixed'; // "{1}{U}, Waterbend {2}: Draw a card."
const BEARS = 'Grizzly Bears';
const DORK = 'SYNTHETIC Waterbend Dork'; // 1/1 "{T}: Add {G}."
const RELIC = 'SYNTHETIC Waterbend Relic'; // artifact, no abilities

const activated = (name: string, cost: Cost[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['2'],
    types: ['enchantment'], // not an artifact or a creature: it is no candidate to tap for its own cost
    colors: [],
    colorIdentity: [],
    oracleText: 'SYNTHETIC probe',
    abilities: [
      {
        kind: 'activated',
        cost,
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      } as Ability,
    ],
  });

const probe = activated(PROBE, [{ kind: 'waterbend', amount: 3 }]);
const mixed = activated(MIXED, [
  { kind: 'mana', symbols: ['1', 'U'] },
  { kind: 'waterbend', amount: 2 },
]);
const dork = singleFace({
  name: DORK,
  manaCost: ['G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 1,
  toughness: 1,
  oracleText: '{T}: Add {G}.',
  abilities: [
    { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['G'] } },
  ],
});
const relic = singleFace({
  name: RELIC,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC probe',
  abilities: [],
});

const start = (mine: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) =>
  mine(
    scenario()
      .define(probe)
      .define(mixed)
      .define(dork)
      .define(relic)
      .seat(0)
      .life(20)
      .library('Plains', 'Plains', 'Plains'),
  )
    .seat(1)
    .life(20)
    .library('Plains', 'Plains')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

const offered = (g: ScenarioGame, card: string): boolean =>
  getLegalActions(g.state, 0).some((a) => a.kind === 'activate' && a.object === g.id(card));

const waterbendDecision = (g: ScenarioGame) => {
  const d = g.state.pending;
  if (d?.kind !== 'choosePermanent' || d.purpose !== 'waterbendCost') {
    throw new Error(`expected the waterbend question, got ${d?.kind}`);
  }
  return d;
};

describe('validateCard and the feature', () => {
  test('the probes are valid and the cost in an ability is a supported feature', () => {
    expect(validateCard(probe)).toEqual([]);
    expect(validateCard(mixed)).toEqual([]);
    expect(isFeatureSupported('ability:activatedWaterbend')).toBe(true);
  });

  test('an optional waterbend or two waterbend costs are not run in an ability', () => {
    const optional = activated('SYNTHETIC Optional Waterbend', [
      { kind: 'waterbend', amount: 2, optional: true },
    ]);
    const twice = activated('SYNTHETIC Twice Waterbend', [
      { kind: 'waterbend', amount: 2 },
      { kind: 'waterbend', amount: 1 },
    ]);
    const withTaps = activated('SYNTHETIC Waterbend And Tap', [
      { kind: 'waterbend', amount: 2 },
      { kind: 'tapPermanents', filter: { types: ['creature'] }, count: 1 },
    ]);
    for (const card of [optional, twice, withTaps]) {
      expect(validateCard(card).length, card.faces[0]?.name).toBeGreaterThan(0);
    }
  });
});

describe('Waterbend {3} (CR 701.67a)', () => {
  test('three creatures pay the whole cost with no mana', () => {
    const g = start((b) =>
      b
        .battlefield(PROBE)
        .battlefield(BEARS, { label: 'a' })
        .battlefield(BEARS, { label: 'b' })
        .battlefield(BEARS, { label: 'c' }),
    );
    expect(offered(g, PROBE)).toBe(true);
    g.act(0).activate(PROBE);
    const d = waterbendDecision(g);
    expect([d.forCost, d.min, d.max, d.legal.length]).toEqual([true, 0, 3, 3]);
    expect(g.state.casting?.stage).toBe('waterbend');
    g.act(0).choosePermanents('a', 'b', 'c');
    g.expect.tapped('a', true);
    g.expect.tapped('b', true);
    g.expect.tapped('c', true);
    g.expect.eventLog([{ kind: 'permanentsChosen', purpose: 'waterbendCost', automatic: false }]);
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('artifacts pay too, and a creature with summoning sickness may be tapped (CR 302.6)', () => {
    const g = start((b) =>
      b
        .battlefield(PROBE)
        .battlefield(RELIC, { label: 'relic' })
        .battlefield(BEARS, { label: 'fresh', fresh: true })
        .battlefield(BEARS, { label: 'old' }),
    );
    expect(offered(g, PROBE)).toBe(true);
    g.act(0).activate(PROBE);
    g.act(0).choosePermanents('relic', 'fresh', 'old');
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('the taps and the mana share the cost: two creatures and one land (CR 601.2h)', () => {
    const g = start((b) =>
      b
        .battlefield(PROBE)
        .battlefield('Plains', { label: 'land' })
        .battlefield(BEARS, { label: 'a' })
        .battlefield(BEARS, { label: 'b' }),
    );
    g.act(0).activate(PROBE);
    g.act(0).choosePermanents('a', 'b');
    expect(g.state.pending?.kind).toBe('payMana');
    expect(g.state.casting?.totalCost).toEqual(['1']);
    g.act(0).payAuto();
    g.expect.tapped('land', true);
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('choosing nothing pays all of it in mana', () => {
    const g = start((b) =>
      b.battlefield(PROBE, 'Plains', 'Plains', 'Plains').battlefield(BEARS, { label: 'a' }),
    );
    g.act(0).activate(PROBE);
    expect(waterbendDecision(g).choices?.some((c) => c.length === 0)).toBe(true);
    g.act(0).choosePermanents();
    expect(g.state.casting?.totalCost).toEqual(['3']);
    g.act(0).payAuto();
    g.expect.tapped('a', false);
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('without enough of both the ability is not offered (CR 118.3)', () => {
    const g = start((b) => b.battlefield(PROBE, 'Plains').battlefield(BEARS));
    expect(offered(g, PROBE)).toBe(false);
  });

  test('a mana creature counts once: tapped for the cost or for mana, never both', () => {
    const g = start((b) => b.battlefield(PROBE, DORK, BEARS, RELIC));
    // Three permanents that could be tapped, one of them a mana source: two taps and the dork's mana.
    expect(offered(g, PROBE)).toBe(true);
    g.act(0).activate(PROBE);
    const d = waterbendDecision(g);
    expect(d.legal.length).toBe(3);
    expect(d.choices?.[0]?.length).toBe(2);
    expect(d.choices?.[0]).not.toContain(g.id(DORK));
    g.act(0).choosePermanents(BEARS, RELIC);
    g.act(0).payAuto();
    g.expect.tapped(DORK, true);
  });

  test('a choice that leaves a cost nothing can pay, or of the wrong kind or size, is refused', () => {
    const g = start((b) =>
      b
        .battlefield(PROBE, 'Plains')
        .battlefield(BEARS, { label: 'a' })
        .battlefield(BEARS, { label: 'b' })
        .battlefield(BEARS, { label: 'c' }),
    );
    g.act(0).activate(PROBE);
    const choose = (...names: string[]) =>
      applyAction(g.state, 0, { kind: 'choosePermanents', objects: names.map((n) => g.id(n)) });
    expect(choose('a').ok).toBe(false); // {2} left, one land
    expect(choose(PROBE, 'a').ok).toBe(false); // the probe is an enchantment: not a candidate
    expect(choose('a', 'a').ok).toBe(false);
    expect(choose('a', 'b').ok).toBe(true);
    expect(choose('a', 'b', 'c').ok).toBe(true);
  });

  test('cancel takes the activation back (CR 733)', () => {
    const g = start((b) =>
      b
        .battlefield(PROBE)
        .battlefield(BEARS, { label: 'a' })
        .battlefield(BEARS, { label: 'b' })
        .battlefield(BEARS, { label: 'c' }),
    );
    const before = g.positionHash();
    g.act(0).activate(PROBE);
    g.act(0).cancel();
    g.expect.position(before);
  });

  test('every listed answer is accepted', () => {
    const g = start((b) =>
      b
        .battlefield(PROBE, 'Plains')
        .battlefield(BEARS)
        .battlefield(BEARS)
        .battlefield(BEARS)
        .battlefield(RELIC),
    );
    g.act(0).activate(PROBE);
    const listed = getLegalActions(g.state, 0);
    expect(listed.some((a) => a.kind === 'choosePermanents')).toBe(true);
    for (const action of listed) {
      if (action.kind === 'concede') continue;
      expect(applyAction(g.state, 0, action).ok, JSON.stringify(action)).toBe(true);
    }
  });
});

describe('CR 701.67b: the taps pay only for the generic mana of the waterbend cost', () => {
  test('"{1}{U}, Waterbend {2}" with three creatures and one Island cannot be paid: the {1} of the mana cost needs mana', () => {
    const g = start((b) =>
      b.battlefield(MIXED, 'Island').battlefield(BEARS).battlefield(BEARS).battlefield(BEARS),
    );
    expect(offered(g, MIXED)).toBe(false);
  });

  test('with a Plains for the {1}, two taps pay the waterbend cost and no more may be used', () => {
    const g = start((b) =>
      b
        .battlefield(MIXED, 'Island', 'Plains')
        .battlefield(BEARS, { label: 'a' })
        .battlefield(BEARS, { label: 'b' })
        .battlefield(BEARS, { label: 'c' }),
    );
    expect(offered(g, MIXED)).toBe(true);
    g.act(0).activate(MIXED);
    const d = waterbendDecision(g);
    expect(d.max).toBe(2);
    expect(
      applyAction(g.state, 0, {
        kind: 'choosePermanents',
        objects: ['a', 'b', 'c'].map((n) => g.id(n)),
      }).ok,
    ).toBe(false);
    g.act(0).choosePermanents('a', 'b');
    expect(g.state.casting?.totalCost).toEqual(['1', 'U']);
    g.act(0).payAuto();
    g.passAll();
    g.expect.handSize(0, 1);
  });
});

describe('a table of three', () => {
  test('only the permanents of the player who activates can be tapped', () => {
    const g = scenario({ seats: 3 })
      .define(probe)
      .define(relic)
      .seat(0)
      .life(20)
      .library('Plains', 'Plains')
      .battlefield(PROBE, { label: 'mine' })
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .seat(1)
      .life(20)
      .library('Plains')
      .battlefield(BEARS, { label: 'theirs' })
      .battlefield(RELIC)
      .seat(2)
      .life(20)
      .library('Plains')
      .battlefield(BEARS, { label: 'theirs2' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    // Two permanents and nothing else of their own: not enough, whatever the opponents control.
    expect(offered(g, PROBE)).toBe(false);
  });
});
