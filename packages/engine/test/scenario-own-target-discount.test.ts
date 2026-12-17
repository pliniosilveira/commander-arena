// "This spell costs {2} less to cast if it targets a Dinosaur you control." (Savage Stomp): the discount of the spell's own text, known only once the targets are chosen (CR 601.2c, 601.2f).
// The spell is castable on the discount alone only while a legal target gives it, and the target question then offers only the targets that leave a cost the player can pay (CR 601.2h).
// Found in a real game: the AI was offered the spell with no Dinosaur on its side, cast it, and could not pay.
// Pins: CR 601.2c, 601.2f, 601.2h. All the spells are SYNTHETIC; the creatures are real or SYNTHETIC fixtures.
import { describe, expect, test } from 'vitest';
import { applyAction, type CardDefinition, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LIBRARY = ['Plains', 'Plains', 'Plains'];
const STOMP = 'SYNTHETIC Discount Stomp';
const SECOND = 'SYNTHETIC Second Slot Stomp';
const MODAL = 'SYNTHETIC Modal Stomp';
const VANILLA = 'SYNTHETIC Vanilla 3/3';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';

const mine = { zone: 'battlefield', types: ['creature'], controller: 'you' } as const;
const theirs = { zone: 'battlefield', types: ['creature'], controller: 'opponent' } as const;

/** {2}{G}: costs {2} less if it targets a Bear you control. Target creature you control, then target creature an opponent controls. */
const discounted = (name: string, filter: object, extra: object): CardDefinition =>
  singleFaceCard({
    name,
    manaCost: ['2', 'G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'SYNTHETIC: This spell costs {2} less to cast if it targets a creature of a kind.',
    abilities: [
      {
        kind: 'static',
        static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 2 },
        condition: { kind: 'spellTargets', filter },
      },
    ],
    ...extra,
  } as Parameters<typeof singleFaceCard>[0]);

const fight = {
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: mine } },
      { id: 't2', what: { kind: 'object', filter: theirs } },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't2' } },
  },
};
const stomp = discounted(STOMP, { ...mine, subtypes: ['Bear'] }, fight);
/** The same spell, the discount given by the second target. */
const second = discounted(SECOND, { ...theirs, subtypes: ['Angel'] }, fight);

function board(
  spell: CardDefinition,
  forests: number,
  own: readonly string[],
  opposing: readonly string[],
): ScenarioGame {
  return scenario()
    .seat(0)
    .define(spell)
    .hand(spell.name)
    .battlefield(...Array.from({ length: forests }, () => 'Forest'), ...own)
    .library(...LIBRARY)
    .seat(1)
    .battlefield(...opposing)
    .library(...LIBRARY)
    .at('precombatMain')
    .build();
}

const castable = (g: ScenarioGame): boolean =>
  g.legalActions(0).some((a) => a.kind === 'castSpell');

/** The ids offered for each slot of the target question. */
function offered(g: ScenarioGame): string[][] {
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
  return d.specs.map((s) => s.legal.map((t) => (t.kind === 'object' ? t.id : `seat ${t.seat}`)));
}

describe('a spell that costs less for some of its targets', () => {
  test('with no target that gives the discount it is not castable on the discounted mana', () => {
    // Vanilla 3/3 is a legal target, but no Bear: one Forest does not pay {2}{G}.
    expect(castable(board(stomp, 1, [VANILLA], [ANGEL]))).toBe(false);
  });

  test('a target of the right kind on the wrong side does not give the discount', () => {
    expect(castable(board(stomp, 1, [VANILLA], [BEARS]))).toBe(false);
  });

  test('with such a target it is castable, and only that target is offered', () => {
    const g = board(stomp, 1, [BEARS, VANILLA], [ANGEL]);
    expect(castable(g)).toBe(true);
    g.act(0).cast(STOMP);
    expect(offered(g)).toEqual([[g.id(BEARS)], [g.id(ANGEL)]]);
    const refused = applyAction(g.state, 0, {
      kind: 'chooseTargets',
      targets: [
        { kind: 'object', id: g.id(VANILLA), specId: 't1' },
        { kind: 'object', id: g.id(ANGEL), specId: 't2' },
      ],
    });
    expect(refused.ok, 'a target that cannot be paid for').toBe(false);
    g.act(0).chooseTargets(BEARS, ANGEL);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('with the full cost in mana every legal target is offered, whether or not it gives the discount', () => {
    const g = board(stomp, 3, [BEARS, VANILLA], [ANGEL]);
    g.act(0).cast(STOMP);
    expect(offered(g)[0]).toHaveLength(2);
    g.act(0).chooseTargets(VANILLA, ANGEL);
    expect(g.state.casting?.totalCost).toEqual(['2', 'G']);
  });

  test('the discount may come from the second target: that slot is the one restricted', () => {
    expect(castable(board(second, 1, [VANILLA], [BEARS]))).toBe(false);
    const g = board(second, 1, [VANILLA], [BEARS, ANGEL]);
    expect(castable(g)).toBe(true);
    g.act(0).cast(SECOND);
    expect(offered(g)).toEqual([[g.id(VANILLA)], [g.id(ANGEL)]]);
    g.act(0).chooseTargets(VANILLA, ANGEL);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
  });

  test('a modal spell is looked at with the targets of its modes, before a mode is chosen', () => {
    const modal = discounted(
      MODAL,
      { ...mine, subtypes: ['Bear'] },
      {
        spell: {
          chooseModes: { min: 1, max: 1 },
          modes: [
            {
              text: 'Destroy target creature you control.',
              targets: [{ id: 'm1', what: { kind: 'object', filter: mine } }],
              effect: { kind: 'destroy', objects: { kind: 'target', id: 'm1' } },
            },
            {
              text: 'You draw a card.',
              effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
            },
          ],
        },
      },
    );
    expect(castable(board(modal, 1, [VANILLA], []))).toBe(false);
    expect(castable(board(modal, 1, [BEARS], []))).toBe(true);
  });
});

/** The answer to the target question as the engine takes it: applied, or refused. */
const answers = (g: ScenarioGame, picks: readonly (readonly [string, string])[]): boolean =>
  applyAction(g.state, 0, {
    kind: 'chooseTargets',
    targets: picks.map(([specId, name]) => ({ kind: 'object', id: g.id(name), specId })),
  }).ok;

/** Every target answer the engine lists must lead to a cost that can be paid: the property all of this is about. */
function everyListedAnswerIsPayable(g: ScenarioGame): number {
  const listed = g.legalActions(0).filter((a) => a.kind === 'chooseTargets');
  for (const action of listed) {
    const aimed = applyAction(g.state, 0, action);
    if (!aimed.ok) throw new Error(`refused: ${aimed.error}`);
    if (aimed.state.pending?.kind !== 'payMana') continue;
    const paid = applyAction(aimed.state, 0, { kind: 'payAuto' });
    expect(paid.ok, JSON.stringify(action)).toBe(true);
  }
  return listed.length;
}

const draw = { kind: 'draw', player: { kind: 'you' }, count: 1 } as const;
const BEAR_YOU_CONTROL = { ...mine, subtypes: ['Bear'] };

describe('modes, when only the discounted cost can be paid (CR 601.2b, 700.2a)', () => {
  const modal = discounted(MODAL, BEAR_YOU_CONTROL, {
    spell: {
      chooseModes: { min: 1, max: 2 },
      modes: [
        {
          text: 'Destroy target creature you control.',
          targets: [{ id: 'm1', what: { kind: 'object', filter: mine } }],
          effect: { kind: 'destroy', objects: { kind: 'target', id: 'm1' } },
        },
        { text: 'You draw a card.', effect: draw },
        {
          text: 'Destroy target creature an opponent controls.',
          targets: [{ id: 'm3', what: { kind: 'object', filter: theirs } }],
          effect: { kind: 'destroy', objects: { kind: 'target', id: 'm3' } },
        },
      ],
    },
  });
  const sets = (g: ScenarioGame) => {
    g.act(0).cast(MODAL);
    const d = g.state.pending;
    if (d?.kind !== 'chooseModes') throw new Error(`asked ${d?.kind}`);
    return d.sets;
  };

  test('only the choices with the mode that can target the Bear are offered', () => {
    expect(sets(board(modal, 1, [BEARS], [ANGEL]))).toEqual([[0], [0, 1], [0, 2]]);
  });

  test('with the full cost in mana every choice is offered', () => {
    expect(sets(board(modal, 3, [BEARS], [ANGEL]))).toHaveLength(6);
  });
});

describe('optional and several targets, when only the discounted cost can be paid (CR 601.2c, 601.2h)', () => {
  const OPTIONAL = 'SYNTHETIC Optional Stomp';
  const optional = discounted(OPTIONAL, BEAR_YOU_CONTROL, {
    spell: {
      targets: [{ id: 't1', what: { kind: 'object', filter: mine }, min: 0, max: 1 }],
      effect: draw,
    },
  });
  const WIDE = 'SYNTHETIC Wide Stomp';
  const wide = discounted(WIDE, BEAR_YOU_CONTROL, {
    spell: {
      targets: [{ id: 't1', what: { kind: 'object', filter: mine }, min: 0, max: 2 }],
      effect: draw,
    },
  });
  const PAIR = 'SYNTHETIC Pair Stomp';
  const anyCreature = { zone: 'battlefield', types: ['creature'] } as const;
  const pair = discounted(
    PAIR,
    { ...anyCreature, subtypes: ['Bear'] },
    {
      spell: {
        targets: [
          { id: 't1', what: { kind: 'object', filter: anyCreature } },
          { id: 't2', what: { kind: 'object', filter: anyCreature } },
        ],
        effect: draw,
      },
    },
  );

  test('an optional target that gives the discount has to be chosen', () => {
    expect(castable(board(optional, 1, [VANILLA], []))).toBe(false);
    const g = board(optional, 1, [BEARS, VANILLA], []);
    g.act(0).cast(OPTIONAL);
    expect(offered(g)).toEqual([[g.id(BEARS)]]);
    expect(answers(g, [])).toBe(false);
    expect(everyListedAnswerIsPayable(g)).toBe(1);
  });

  test('with the full cost in mana no target has to be chosen', () => {
    const g = board(optional, 3, [BEARS, VANILLA], []);
    g.act(0).cast(OPTIONAL);
    expect(answers(g, [])).toBe(true);
    expect(everyListedAnswerIsPayable(g)).toBe(3);
  });

  test('a slot of up to two targets needs the Bear among them, and may have the other creature too', () => {
    const g = board(wide, 1, [BEARS, VANILLA], []);
    g.act(0).cast(WIDE);
    expect(offered(g)[0]).toHaveLength(2);
    expect(answers(g, [])).toBe(false);
    expect(answers(g, [['t1', VANILLA]])).toBe(false);
    expect(answers(g, [['t1', BEARS]])).toBe(true);
    expect(
      answers(g, [
        ['t1', BEARS],
        ['t1', VANILLA],
      ]),
    ).toBe(true);
    expect(everyListedAnswerIsPayable(g)).toBe(2);
  });

  test('when either of two slots may give the discount, one of them has to', () => {
    const g = board(pair, 1, [BEARS, VANILLA], []);
    g.act(0).cast(PAIR);
    expect(offered(g).map((s) => s.length)).toEqual([2, 2]);
    expect(
      answers(g, [
        ['t1', VANILLA],
        ['t2', VANILLA],
      ]),
    ).toBe(false);
    expect(
      answers(g, [
        ['t1', VANILLA],
        ['t2', BEARS],
      ]),
    ).toBe(true);
    expect(everyListedAnswerIsPayable(g)).toBe(3);
  });

  test('two discounts from two different targets are added up (CR 601.2f)', () => {
    // {2}{G}: {1} less for a Bear you control, {1} less for an Angel an opponent controls. One Forest needs both.
    const BOTH = 'SYNTHETIC Both Stomp';
    const less = (filter: object) => ({
      kind: 'static',
      static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 1 },
      condition: { kind: 'spellTargets', filter },
    });
    const both = discounted(
      BOTH,
      {},
      {
        ...fight,
        abilities: [less(BEAR_YOU_CONTROL), less({ ...theirs, subtypes: ['Angel'] })],
      },
    );
    expect(castable(board(both, 1, [BEARS], [VANILLA]))).toBe(false);
    expect(castable(board(both, 1, [VANILLA], [ANGEL]))).toBe(false);
    const g = board(both, 1, [BEARS, VANILLA], [ANGEL, 'Giant Spider']);
    expect(castable(g)).toBe(true);
    g.act(0).cast(BOTH);
    expect(offered(g)).toEqual([[g.id(BEARS)], [g.id(ANGEL)]]);
    expect(everyListedAnswerIsPayable(g)).toBe(1);
  });
});

describe('a tax by the target (CR 601.2c, 601.2f): "Spells your opponents cast that target this creature cost {2} more to cast."', () => {
  const WARDEN = 'SYNTHETIC Taxing Warden';
  const warden = singleFaceCard({
    name: WARDEN,
    manaCost: ['2', 'U'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 2,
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
  const PLAIN = 'SYNTHETIC Plain Stomp';
  const plain = (targets: readonly object[]): CardDefinition =>
    singleFaceCard({
      name: PLAIN,
      manaCost: ['G'],
      types: ['sorcery'],
      colors: ['G'],
      colorIdentity: ['G'],
      oracleText: 'SYNTHETIC',
      spell: { targets, effect: draw },
    } as Parameters<typeof singleFaceCard>[0]);
  const table = (spell: CardDefinition, forests: number, opposing: readonly string[]) =>
    scenario()
      .seat(0)
      .define(spell)
      .define(warden)
      .hand(spell.name)
      .battlefield(...Array.from({ length: forests }, () => 'Forest'), VANILLA)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(...opposing)
      .library(...LIBRARY)
      .at('precombatMain')
      .build();
  const theirCreature = { id: 't2', what: { kind: 'object', filter: theirs } };

  test('a spell whose only target is taxed is not castable without the mana for the tax', () => {
    expect(castable(table(plain([theirCreature]), 1, [WARDEN]))).toBe(false);
    expect(castable(table(plain([theirCreature]), 3, [WARDEN]))).toBe(true);
  });

  test('the taxed creature is left out of a later slot and of an optional one', () => {
    const own = { id: 't1', what: { kind: 'object', filter: mine } };
    for (const slot of [theirCreature, { ...theirCreature, min: 0, max: 1 }]) {
      const g = table(plain([own, slot]), 1, [WARDEN, ANGEL]);
      g.act(0).cast(PLAIN);
      expect(offered(g)).toEqual([[g.id(VANILLA)], [g.id(ANGEL)]]);
      everyListedAnswerIsPayable(g);
    }
  });
});

describe('activated abilities follow the same rule (CR 602.2b)', () => {
  const TUTOR = 'SYNTHETIC Discount Tutor';
  const tutor = (ability: object): CardDefinition =>
    singleFaceCard({
      name: TUTOR,
      manaCost: ['2'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'SYNTHETIC',
      abilities: [{ kind: 'activated', ...ability }],
    } as unknown as Parameters<typeof singleFaceCard>[0]);
  const table = (card: CardDefinition, forests: number, own: readonly string[]) =>
    scenario()
      .seat(0)
      .define(card)
      .battlefield(TUTOR, ...Array.from({ length: forests }, () => 'Forest'), ...own)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(ANGEL)
      .library(...LIBRARY)
      .at('precombatMain')
      .build();
  const activatable = (g: ScenarioGame) => g.legalActions(0).some((a) => a.kind === 'activate');
  const bear = { generic: 2, filter: BEAR_YOU_CONTROL };
  const anyOfMine = (id: string, extra: object = {}) => ({
    id,
    what: { kind: 'object', filter: mine },
    ...extra,
  });

  test('an optional target that gives the discount has to be chosen', () => {
    const card = tutor({
      cost: [{ kind: 'mana', symbols: ['2', 'G'] }],
      costReducedIfTargets: bear,
      targets: [anyOfMine('t1', { min: 0, max: 1 })],
      effect: draw,
    });
    expect(activatable(table(card, 1, [VANILLA]))).toBe(false);
    const g = table(card, 1, [BEARS, VANILLA]);
    g.act(0).activate(TUTOR);
    expect(offered(g)).toEqual([[g.id(BEARS)]]);
    expect(answers(g, [])).toBe(false);
    expect(everyListedAnswerIsPayable(g)).toBe(1);
  });

  test('a discount for two creatures needs both of them, not one twice', () => {
    const card = tutor({
      cost: [{ kind: 'mana', symbols: ['2', 'G'] }],
      costReducedIfTargets: { generic: 2, count: 2, filter: mine },
      targets: [
        anyOfMine('t1'),
        { id: 't2', what: { kind: 'object', filter: { ...mine, controller: 'any' } } },
      ],
      effect: draw,
    });
    expect(activatable(table(card, 1, [BEARS]))).toBe(false);
    const g = table(card, 1, [BEARS, VANILLA]);
    g.act(0).activate(TUTOR);
    expect(
      answers(g, [
        ['t1', BEARS],
        ['t2', BEARS],
      ]),
    ).toBe(false);
    expect(
      answers(g, [
        ['t1', BEARS],
        ['t2', ANGEL],
      ]),
    ).toBe(false);
    expect(
      answers(g, [
        ['t1', BEARS],
        ['t2', VANILLA],
      ]),
    ).toBe(true);
    expect(everyListedAnswerIsPayable(g)).toBe(2);
  });

  test('only the modes that can be paid for are offered: "Abilities your opponents activate that target this creature cost {2} more"', () => {
    const KEEPER = 'SYNTHETIC Ability Keeper';
    const keeper = singleFaceCard({
      name: KEEPER,
      manaCost: ['2', 'U'],
      types: ['creature'],
      subtypes: ['Merfolk'],
      colors: ['U'],
      colorIdentity: ['U'],
      power: 2,
      toughness: 2,
      oracleText: 'SYNTHETIC',
      abilities: [
        {
          kind: 'static',
          static: {
            kind: 'abilityCostIncrease',
            activators: 'opponents',
            targeting: { subtypes: ['Merfolk'], controller: 'you' },
            amount: 2,
          },
        },
      ],
    } as Parameters<typeof singleFaceCard>[0]);
    const card = tutor({
      cost: [{ kind: 'mana', symbols: ['G'] }],
      chooseModes: { min: 1, max: 1 },
      modes: [
        {
          text: 'Choose target creature an opponent controls.',
          targets: [{ id: 'm1', what: { kind: 'object', filter: theirs } }],
          effect: draw,
        },
        { text: 'You draw a card.', effect: draw },
        { text: 'Choose target creature you control.', targets: [anyOfMine('m3')], effect: draw },
      ],
      effect: { kind: 'sequence', effects: [] },
    });
    const modes = (forests: number) => {
      const g = scenario()
        .seat(0)
        .define(card)
        .define(keeper)
        .battlefield(TUTOR, VANILLA, ...Array.from({ length: forests }, () => 'Forest'))
        .library(...LIBRARY)
        .seat(1)
        .battlefield(KEEPER)
        .library(...LIBRARY)
        .at('precombatMain')
        .build();
      g.act(0).activate(TUTOR);
      const d = g.state.pending;
      if (d?.kind !== 'chooseModes') throw new Error(`asked ${d?.kind}`);
      return d.sets;
    };
    expect(modes(1)).toEqual([[1], [2]]);
    expect(modes(3)).toEqual([[0], [1], [2]]);
  });

  test('the discount counts for the largest X', () => {
    const card = tutor({
      cost: [{ kind: 'mana', symbols: ['X', 'G'] }],
      costReducedIfTargets: bear,
      targets: [anyOfMine('t1')],
      effect: draw,
    });
    const g = table(card, 2, [BEARS, VANILLA]);
    g.act(0).activate(TUTOR);
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error(`asked ${d?.kind}`);
    // Two Forests pay {1}{G}: X up to 1 with any target, up to 3 with the Bear.
    expect(d.max).toBe(3);
    g.act(0).chooseX(3);
    expect(offered(g)).toEqual([[g.id(BEARS)]]);
    expect(everyListedAnswerIsPayable(g)).toBe(1);
  });
});

describe('"X target creatures" (CR 601.2b, 601.2c): the discount needs a target, so an X of 0 can cost more than a larger one', () => {
  const MANY = 'SYNTHETIC Many Stomp';
  const many = discounted(MANY, BEAR_YOU_CONTROL, {
    manaCost: ['X', '2', 'G'],
    spell: {
      x: true,
      targets: [{ id: 't1', what: { kind: 'object', filter: mine }, countX: true }],
      effect: draw,
    },
  });

  test('two Forests: X = 0 costs {2}{G}, X = 1 with the Bear {1}{G}, X = 2 with the Bear {2}{G}', () => {
    expect(castable(board(many, 2, [VANILLA], []))).toBe(false);
    const g = board(many, 2, [BEARS, VANILLA], []);
    expect(castable(g)).toBe(true);
    g.act(0).cast(MANY);
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error(`asked ${d?.kind}`);
    expect(d.values).toEqual([1]);
    g.act(0).chooseX(1);
    expect(offered(g)).toEqual([[g.id(BEARS)]]);
    expect(everyListedAnswerIsPayable(g)).toBe(1);
  });
});

describe('a cost reads each target on its own: what takes all of them is refused, not misread', () => {
  const card = discounted('SYNTHETIC Odd Stomp', BEAR_YOU_CONTROL, {
    spell: { targets: [{ id: 't1', what: { kind: 'object', filter: mine } }], effect: draw },
  });
  const withCondition = (condition: object) =>
    validateCard({
      ...card,
      faces: card.faces.map((face) => ({
        ...face,
        abilities: face.abilities.map((a) => ({ ...a, condition })),
      })),
    } as CardDefinition);
  const bear = { kind: 'spellTargets', filter: BEAR_YOU_CONTROL };
  const elf = { kind: 'spellTargets', filter: { ...mine, subtypes: ['Elf'] } };

  test('one test of the targets, or either of two', () => {
    expect(withCondition(bear)).toEqual([]);
    expect(withCondition({ kind: 'or', terms: [bear, elf] })).toEqual([]);
  });

  test('both of two, and "if it does not target"', () => {
    expect(withCondition({ kind: 'and', terms: [bear, elf] })).not.toEqual([]);
    expect(withCondition({ kind: 'not', term: bear })).not.toEqual([]);
  });
});

describe('creatures that are each taxed on their own: "Spells your opponents cast that target this creature cost {2} more"', () => {
  const WARDEN = 'SYNTHETIC Warden';
  const ANY = 'SYNTHETIC Any Number';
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
  const any = singleFaceCard({
    name: ANY,
    manaCost: ['G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'SYNTHETIC',
    spell: {
      targets: [{ id: 't1', anyNumber: true, what: { kind: 'object', filter: theirs } }],
      effect: draw,
    },
  } as Parameters<typeof singleFaceCard>[0]);
  const aimed = (wardens: number, others: number, forests: number) => {
    const g = scenario()
      .seat(0)
      .define(warden)
      .define(any)
      .hand(ANY)
      .battlefield(...Array.from({ length: forests }, () => 'Forest'))
      .library(...LIBRARY)
      .seat(1)
      .battlefield(
        ...Array.from({ length: wardens }, () => WARDEN),
        ...Array.from({ length: others }, () => VANILLA),
      )
      .library(...LIBRARY)
      .at('precombatMain')
      .build();
    g.act(0).cast(ANY);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
    return { g, d };
  };

  test.each([1, 2, 3, 4, 5, 7])(
    'with %i Forests, of all the sets of targets exactly those whose taxes can be paid are taken',
    (forests) => {
      const { g, d } = aimed(3, 2, forests);
      const taxed = new Set(
        g.view(0).battlefield.flatMap((o) => (o.name === WARDEN ? [o.id] : [])),
      );
      const all = g
        .view(0)
        .battlefield.filter((o) => o.name === WARDEN || o.name === VANILLA)
        .map((o) => o.id);
      expect(all).toHaveLength(5);
      const offered = new Set(
        d.specs[0]?.legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])),
      );
      for (let bits = 0; bits < 2 ** all.length; bits += 1) {
        const ids = all.filter((_, i) => (bits >> i) % 2 === 1);
        const payable = 1 + 2 * ids.filter((id) => taxed.has(id)).length <= forests;
        const targets = ids.map((id) => ({ kind: 'object' as const, id, specId: 't1' }));
        const answer = applyAction(g.state, 0, { kind: 'chooseTargets', targets });
        expect(answer.ok, `${ids.length} targets`).toBe(payable);
        if (payable) expect(ids.every((id) => offered.has(id))).toBe(true);
        if (answer.ok) expect(applyAction(answer.state, 0, { kind: 'payAuto' }).ok).toBe(true);
      }
    },
  );

  test('a board of sixteen is still told apart', () => {
    const { g } = aimed(16, 0, 6);
    const ids = g.view(0).battlefield.flatMap((o) => (o.name === WARDEN ? [o.id] : []));
    const take = (n: number) =>
      applyAction(g.state, 0, {
        kind: 'chooseTargets',
        targets: ids.slice(0, n).map((id) => ({ kind: 'object' as const, id, specId: 't1' })),
      }).ok;
    expect([0, 1, 2, 3, 16].map(take)).toEqual([true, true, true, false, false]);
  });
});
