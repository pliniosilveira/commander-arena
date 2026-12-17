// "You may cast this spell as though it had flash if it targets a commander." (CR 601.3b, 601.3d), cast when only an instant could be: one of the targets has to be a commander, in
// whichever slot or mode, and the others may be anything. Also the rules between slots ("another target", CR 115.3) where the targets change the cost or the timing.
// Pins: CR 601.2b, 601.2c, 601.2f, 601.2h, 601.3b, 601.3d, 115.3. All the spells are SYNTHETIC; the creatures are real fixtures.
import { describe, expect, test } from 'vitest';
import { applyAction, type CardDefinition, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const CHIEF = 'Isamaru, Hound of Konda';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const SPELL = 'SYNTHETIC Ambush';
const LIBRARY = ['Plains', 'Plains', 'Plains'];

const creature = { zone: 'battlefield', types: ['creature'] } as const;
const any = (id: string, more: object = {}) => ({
  id,
  what: { kind: 'object', filter: creature },
  ...more,
});
const mine = (id: string, more: object = {}) => ({
  id,
  what: { kind: 'object', filter: { ...creature, controller: 'you' } },
  ...more,
});
const theirs = (id: string, more: object = {}) => ({
  id,
  what: { kind: 'object', filter: { ...creature, controller: 'opponent' } },
  ...more,
});
const draw = { kind: 'draw', player: { kind: 'you' }, count: 1 };
const COMMANDER = { kind: 'spellTargets', filter: { commander: true } };

const ambush = (spell: object, more: { cost?: string[]; also?: object[]; when?: object } = {}) =>
  singleFaceCard({
    name: SPELL,
    manaCost: more.cost ?? ['G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText:
      'SYNTHETIC: You may cast this spell as though it had flash if it targets a commander.',
    abilities: [
      {
        kind: 'static',
        static: { kind: 'castAsThoughFlash', spells: { kind: 'this' } },
        condition: more.when ?? COMMANDER,
      },
      ...(more.also ?? []),
    ],
    spell,
  } as unknown as Parameters<typeof singleFaceCard>[0]);

/** Seat 0 holds the spell; it is the main phase of seat 1 (`active` 1), where only an instant can be cast. Seat 1 has its commander there unless `chief` says otherwise. */
function board(
  card: CardDefinition,
  o: {
    forests?: number;
    own?: string[];
    other?: string[];
    chief?: 'mine' | 'theirs' | null;
    active?: 0 | 1;
  } = {},
): ScenarioGame {
  const chief = o.chief === undefined ? 'theirs' : o.chief;
  let g = scenario()
    .define(card)
    .seat(0)
    .hand(SPELL)
    .battlefield(...Array.from({ length: o.forests ?? 1 }, () => 'Forest'), ...(o.own ?? []))
    .library(...LIBRARY);
  if (chief === 'mine') g = g.battlefield(CHIEF, { commander: true });
  g = g
    .seat(1)
    .battlefield(...(o.other ?? []))
    .library(...LIBRARY);
  if (chief === 'theirs') g = g.battlefield(CHIEF, { commander: true });
  return g.at('precombatMain', { active: o.active ?? 1, priority: 0 }).build();
}

const castable = (g: ScenarioGame) => g.legalActions(0).some((a) => a.kind === 'castSpell');

/** Whether the engine takes these targets, and can then be paid. */
function takes(g: ScenarioGame, ...picks: (readonly [slot: string, name: string])[]): boolean {
  const answer = applyAction(g.state, 0, {
    kind: 'chooseTargets',
    targets: picks.map(([specId, name]) => ({ kind: 'object' as const, id: g.id(name), specId })),
  });
  if (answer.ok) expect(applyAction(answer.state, 0, { kind: 'payAuto' }).ok).toBe(true);
  return answer.ok;
}

describe('several slots', () => {
  const two = ambush({ targets: [mine('t1'), theirs('t2')], effect: draw });

  test('the second slot alone can be the commander; the first may be any creature', () => {
    const g = board(two, { own: [BEARS], other: [ANGEL] });
    expect(castable(g)).toBe(true);
    g.act(0).cast(SPELL);
    expect(takes(g, ['t1', BEARS], ['t2', CHIEF])).toBe(true);
    expect(takes(g, ['t1', BEARS], ['t2', ANGEL])).toBe(false);
  });

  test('the first slot alone can be it, and then the second may be any creature', () => {
    const g = board(two, { own: [BEARS], other: [ANGEL], chief: 'mine' });
    g.act(0).cast(SPELL);
    expect(takes(g, ['t1', CHIEF], ['t2', ANGEL])).toBe(true);
    expect(takes(g, ['t1', BEARS], ['t2', ANGEL])).toBe(false);
  });

  test('with no commander for either slot it is not offered; in the main phase of its caster nothing is asked', () => {
    expect(castable(board(two, { own: [BEARS], other: [ANGEL], chief: null }))).toBe(false);
    const g = board(two, { own: [BEARS], other: [ANGEL], chief: null, active: 0 });
    g.act(0).cast(SPELL);
    expect(takes(g, ['t1', BEARS], ['t2', ANGEL])).toBe(true);
  });

  test('an optional target can be it, and then has to be chosen', () => {
    const card = ambush({ targets: [mine('t1'), theirs('t2', { min: 0, max: 1 })], effect: draw });
    const g = board(card, { own: [BEARS], other: [ANGEL] });
    expect(castable(g)).toBe(true);
    g.act(0).cast(SPELL);
    expect(takes(g, ['t1', BEARS])).toBe(false);
    expect(takes(g, ['t1', BEARS], ['t2', CHIEF])).toBe(true);
  });

  test('"up to two target creatures": one of them is the commander, the other any', () => {
    const g = board(ambush({ targets: [any('t1', { min: 0, max: 2 })], effect: draw }), {
      own: [BEARS],
      other: [ANGEL],
    });
    g.act(0).cast(SPELL);
    expect(takes(g)).toBe(false);
    expect(takes(g, ['t1', BEARS], ['t1', ANGEL])).toBe(false);
    expect(takes(g, ['t1', CHIEF])).toBe(true);
    expect(takes(g, ['t1', CHIEF], ['t1', ANGEL])).toBe(true);
    const listed = g.legalActions(0).filter((a) => a.kind === 'chooseTargets');
    expect(listed.length).toBeGreaterThan(0);
    for (const a of listed) expect(applyAction(g.state, 0, a).ok).toBe(true);
  });
});

describe('modes', () => {
  const modal = ambush({
    chooseModes: { min: 1, max: 1 },
    modes: [
      { text: 'Choose target creature you control.', targets: [mine('m1')], effect: draw },
      { text: 'You draw a card.', effect: draw },
      {
        text: 'Choose target creature an opponent controls.',
        targets: [theirs('m3')],
        effect: draw,
      },
    ],
  });

  test('only a mode that can target a commander is offered, and then only the commander', () => {
    const g = board(modal, { own: [BEARS], other: [ANGEL] });
    expect(castable(g)).toBe(true);
    g.act(0).cast(SPELL);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
    expect(d.specs.map((s) => s.legal)).toEqual([
      [{ kind: 'object', id: g.id(CHIEF), specId: d.specs[0]?.specId }],
    ]);
  });

  test('in the main phase of its caster every mode is', () => {
    const g = board(modal, { own: [BEARS], other: [ANGEL], active: 0 });
    g.act(0).cast(SPELL);
    const d = g.state.pending;
    expect(d?.kind === 'chooseModes' ? d.sets : null).toEqual([[0], [1], [2]]);
  });

  test('no mode can target one: not offered', () => {
    expect(castable(board(modal, { own: [BEARS], other: [ANGEL], chief: null }))).toBe(false);
  });
});

describe('together with a discount by the targets', () => {
  const discount = {
    kind: 'static',
    static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 2 },
    condition: { kind: 'spellTargets', filter: { ...creature, subtypes: ['Bear'] } },
  };
  const card = (max: number) =>
    ambush(
      { targets: [any('t1', { min: 1, max })], effect: draw },
      { cost: ['2', 'G'], also: [discount] },
    );

  test('one target: the commander gives no discount, so the full cost is needed', () => {
    expect(castable(board(card(1), { forests: 1, own: [BEARS] }))).toBe(false);
    expect(castable(board(card(1), { forests: 3, own: [BEARS] }))).toBe(true);
  });

  test('two targets: the commander for the timing and the Bear for the cost', () => {
    const g = board(card(2), { forests: 1, own: [BEARS], other: [ANGEL] });
    expect(castable(g)).toBe(true);
    g.act(0).cast(SPELL);
    expect(takes(g, ['t1', CHIEF])).toBe(false);
    expect(takes(g, ['t1', BEARS])).toBe(false);
    expect(takes(g, ['t1', CHIEF], ['t1', ANGEL])).toBe(false);
    expect(takes(g, ['t1', CHIEF], ['t1', BEARS])).toBe(true);
  });
});

describe('"X target creatures"', () => {
  test('X = 0 has no target to be the commander, so it is not offered', () => {
    const card = ambush(
      { x: true, targets: [any('t1', { countX: true })], effect: draw },
      { cost: ['X', 'G'] },
    );
    expect(castable(board(card, { forests: 1 }))).toBe(false);
    const g = board(card, { forests: 3, own: [BEARS] });
    g.act(0).cast(SPELL);
    const d = g.state.pending;
    expect(d?.kind === 'chooseX' ? d.values : null).toEqual([1, 2]);
  });
});

describe('the condition of the permission', () => {
  test('either of two kinds of target is read; both, or none, is refused by the validator', () => {
    const bear = { kind: 'spellTargets', filter: { subtypes: ['Bear'] } };
    const spell = { targets: [any('t1')], effect: draw };
    const either = ambush(spell, { when: { kind: 'or', terms: [COMMANDER, bear] } });
    expect(validateCard(either)).toEqual([]);
    const g = board(either, { own: [BEARS], other: [ANGEL] });
    g.act(0).cast(SPELL);
    expect([CHIEF, BEARS, ANGEL].map((n) => takes(g, ['t1', n]))).toEqual([true, true, false]);
    const both = ambush(spell);
    for (const when of [
      { kind: 'and', terms: [COMMANDER, bear] },
      { kind: 'not', term: COMMANDER },
    ]) {
      const odd = {
        ...both,
        faces: both.faces.map((f) => ({
          ...f,
          abilities: f.abilities.map((a) => ({ ...a, condition: when })),
        })),
      } as CardDefinition;
      expect(validateCard(odd)).not.toEqual([]);
    }
  });
});

describe('rules between the slots, where the targets change the cost: "Spells your opponents cast that target this creature cost {2} more"', () => {
  const WARDEN = 'SYNTHETIC Warden';
  const warden = singleFaceCard({
    name: WARDEN,
    manaCost: ['2'],
    types: ['creature'],
    subtypes: ['Bird'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'costIncrease',
          spells: { controller: 'opponent', targetsObject: { isSource: true } },
          amount: 2,
        },
      },
    ],
  } as Parameters<typeof singleFaceCard>[0]);
  const PLAIN = 'SYNTHETIC Pair';
  const plain = (targets: object[]) =>
    singleFaceCard({
      name: PLAIN,
      manaCost: ['G'],
      types: ['sorcery'],
      colors: ['G'],
      colorIdentity: ['G'],
      oracleText: 'SYNTHETIC',
      spell: { targets, effect: draw },
    } as unknown as Parameters<typeof singleFaceCard>[0]);
  const against = (targets: object[], forests: number, other: string[], own: string[] = []) =>
    scenario()
      .define(warden)
      .define(plain(targets))
      .seat(0)
      .hand(PLAIN)
      .battlefield(...Array.from({ length: forests }, () => 'Forest'), ...own)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(...other)
      .library(...LIBRARY)
      .at('precombatMain')
      .build();

  test('"another target creature" cannot be the untaxed one a second time', () => {
    const pair = [theirs('t1'), theirs('t2', { differentFrom: 't1' })];
    expect(castable(against(pair, 1, [WARDEN, BEARS]))).toBe(false);
    expect(castable(against(pair, 3, [WARDEN, BEARS]))).toBe(true);
    expect(castable(against(pair, 1, [WARDEN, BEARS, ANGEL]))).toBe(true);
    const g = against(pair, 1, [WARDEN, BEARS, ANGEL]);
    g.act(0).cast(PLAIN);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
    expect(d.specs.map((s) => s.legal.length)).toEqual([2, 2]);
  });

  test('"another target creature that player controls": the only untaxed one has no partner', () => {
    const pair = [any('t1'), any('t2', { differentFrom: 't1', sameControllerAs: 't1' })];
    expect(castable(against(pair, 1, [WARDEN, BEARS], [ANGEL]))).toBe(false);
    expect(castable(against(pair, 3, [WARDEN, BEARS], [ANGEL]))).toBe(true);
    expect(castable(against(pair, 1, [WARDEN], [ANGEL, BEARS]))).toBe(true);
  });
});
