// Arm for Battle deck (issue 193), group G2: "Choose any target, then choose another target for each time this spell was kicked." (Comet Storm): the target slot `countKicks`, one target
// plus one for each time the Multikicker cost was paid. Pins: CR 702.33c (a kicker cost paid any number of times, the kicks counted), CR 601.2b (the kicks are announced with X, before
// the targets: no player can respond between them), CR 601.2c (the targets are chosen as the spell is cast, one for each kick plus one), CR 115.3 (a target is chosen once for one
// instance of the word "target"), CR 608.2b (a spell with a target still legal affects it and only it), CR 707.10 (a copy has the kicks and the number of targets of the spell), CR 733
// (cancelling rewinds the cast). Rulings of Comet Storm (2010-03-01): the number of targets is one more than the kicks; as long as any target is legal the others are dealt the damage.
// The tests run at a table of three seats, so the targets are spread across opponents, never read for one. Cards are SYNTHETIC (src/cards/fixtures/synthetic-kick-targets.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import {
  applyAction,
  getLegalActions,
  isFeatureSupported,
  syntheticCard,
  validateCard,
} from '../src/index';
import { scenario, type TargetRef } from '../src/testing/index';
import { chooseXDecision, targetsDecision } from './pending-helpers';

const STORM = 'SYNTHETIC Kicked Storm'; // {X}{R}{R} instant, Multikicker {1}: X damage to each of one target and one more for each kick
const VOLLEY = 'SYNTHETIC Kicked Volley'; // {R} sorcery, Multikicker {1}: 2 damage to each of one target and one more for each kick
const SNARE = 'SYNTHETIC Kicked Snare'; // {R} sorcery, Multikicker {1}: 2 damage to each of one target creature and one more for each kick
const TWIN = 'SYNTHETIC Twin Spell'; // {U}{U}: copy target instant or sorcery spell, new targets may be chosen
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const ELVES = 'Llanowar Elves'; // 1/1
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

/** Seat 0 with `lands` Mountains and the storm; seats 1 and 2 with creatures. */
function table(lands: number, hand: readonly string[] = [STORM]) {
  return scenario({ seats: 3 })
    .seat(0)
    .library(...LIBRARY)
    .hand(...hand)
    .battlefield('Mountain', { count: lands })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(SPIDER, { label: 'a1' })
    .battlefield(ELVES, { label: 'a2' })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'b1' })
    .at('precombatMain', { active: 0 })
    .build();
}

describe('the card shapes are valid and the engine lists the slot', () => {
  test.each([STORM, VOLLEY, SNARE])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  test('the feature is supported', () => {
    expect(isFeatureSupported('selector:countKicks')).toBe(true);
  });

  test('refused where the engine does not run it', () => {
    const card = syntheticCard(STORM);
    const face = card.faces[0];
    const spell = face?.spell;
    if (face === undefined || spell === null || spell === undefined) throw new Error('no spell');
    const slot = (extra: Record<string, unknown>) => [{ ...(spell.targets?.[0] ?? {}), ...extra }];
    const withSpell = (patch: Record<string, unknown>) =>
      ({ ...card, faces: [{ ...face, spell: { ...spell, ...patch } }] }) as never;
    // The count is the kicks alone: no count of its own beside it.
    for (const extra of [
      { min: 0 },
      { min: 2 },
      { max: 2 },
      { anyNumber: true },
      { countX: true },
      { ifKicked: true },
      { unlessKicked: true },
      { onePerOpponent: true },
    ]) {
      expect(
        validateCard(withSpell({ targets: slot(extra) })).length,
        JSON.stringify(extra),
      ).toBeGreaterThan(0);
    }
    // countKicks must be true.
    expect(
      validateCard(withSpell({ targets: slot({ countKicks: false }) })).length,
    ).toBeGreaterThan(0);
    // A card that cannot be kicked more than once (no Multikicker) has no kicks to count.
    const noKicker = { ...card, faces: [{ ...face, abilities: [] }] } as never;
    expect(validateCard(noKicker).length).toBeGreaterThan(0);
    const single = {
      ...card,
      faces: [
        {
          ...face,
          abilities: [
            {
              kind: 'keyword',
              keyword: { kind: 'kicker', cost: [{ kind: 'mana', symbols: ['1'] }] },
            },
          ],
        },
      ],
    } as never;
    expect(validateCard(single).length).toBeGreaterThan(0);
    // An ability has no kicks to count: only the text of the spell itself reads them.
    const trigger = {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: spell.targets,
      effect: spell.effect,
    };
    expect(
      validateCard({
        ...card,
        faces: [{ ...face, spell: null, abilities: [MULTI, trigger] }],
      } as never).length,
    ).toBeGreaterThan(0);
  });
});

const MULTI = {
  kind: 'keyword',
  keyword: { kind: 'multikicker', cost: [{ kind: 'mana', symbols: ['1'] }] },
} as const;

describe('the order of the cast: the kicks, then X, then one target and one more for each kick (CR 601.2b, 601.2c)', () => {
  test('unkicked: one target, like any single-target spell', () => {
    const g = table(6);
    g.act(0).cast(STORM);
    expect(chooseXDecision(g)).toMatchObject({ purpose: 'multikicker', min: 0 });
    g.act(0).chooseX(0);
    expect(chooseXDecision(g)).toMatchObject({ purpose: 'spell' });
    g.act(0).chooseX(3);
    const t = targetsDecision(g);
    expect(t.specs).toHaveLength(1);
    expect(t.specs[0]).toMatchObject({ specId: 't1', min: 1, max: 1 });
    // Any target: the players and the creatures of every seat.
    expect(t.specs[0]?.legal).toHaveLength(3 + 3);
    g.act(0).chooseTargets({ player: 2 });
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('twice kicked: three targets, no more and no fewer, and the cost holds the kicks and X', () => {
    const g = table(8);
    g.act(0).cast(STORM);
    g.act(0).chooseX(2);
    g.act(0).chooseX(2);
    const t = targetsDecision(g);
    expect(t.specs[0]).toMatchObject({ specId: 't1', min: 3, max: 3 });
    // Fewer, more, and the same target twice are refused (CR 115.3).
    const wrong: TargetRef[][] = [
      [{ player: 1 }, { player: 2 }],
      [
        { player: 1 },
        { player: 2 },
        { name: BEARS, zone: 'battlefield' },
        { name: SPIDER, zone: 'battlefield' },
      ],
    ];
    for (const answer of wrong) {
      expect(() => g.act(0).chooseTargets(...answer)).toThrow();
    }
    expect(() => g.act(0).chooseTargets({ player: 1 }, { player: 1 }, { player: 2 })).toThrow();
    g.act(0).chooseTargets({ player: 1 }, { player: 2 }, BEARS);
    g.expect.pending('payMana', 0);
    // {X}{R}{R} with X = 2, and {1} twice for the kicks.
    expect(g.state.casting?.totalCost).toEqual(['2', 'R', 'R', '1', '1']);
    g.act(0).payAuto();
    expect(g.object({ name: STORM, zone: 'stack' }).stack).toMatchObject({ kicks: 2, x: 2 });
    g.passAll();
    // Two damage to each of three different targets, across both opponents (ruling 2010-03-01).
    g.expect.life(1, 38);
    g.expect.life(2, 38);
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('the rulings example: 4 damage to each of three targets is X = 4, two kicks, {6}{R}{R}', () => {
    const g = table(8);
    g.act(0).cast(STORM, { kicks: 2, x: 4, targets: ['a1', 'b1', { player: 2 }], pay: true });
    g.expect.stack([STORM]);
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.life(2, 36);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('no X in the cost: the kicks alone decide the targets', () => {
    const g = table(3, [VOLLEY]);
    g.act(0).cast(VOLLEY);
    expect(chooseXDecision(g)).toMatchObject({ purpose: 'multikicker', min: 0, max: 2 });
    g.act(0).chooseX(2);
    expect(targetsDecision(g).specs[0]).toMatchObject({ min: 3, max: 3 });
    g.act(0).chooseTargets({ player: 1 }, ELVES, SPIDER);
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(1, 38);
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('the action list offers only counts of targets the spell has (the answer of the engine, not a count that the table cannot fill)', () => {
    const g = table(8);
    g.act(0).cast(STORM, { kicks: 1, x: 1 });
    const answers = getLegalActions(g.state, 0).filter((a) => a.kind === 'chooseTargets');
    // Every answer of the decision has two targets.
    expect(answers.length).toBeGreaterThan(0);
    for (const a of answers) {
      if (a.kind === 'chooseTargets') expect(a.targets).toHaveLength(2);
    }
  });
});

describe('the kicks offered are limited by the targets there are (CR 601.2b, 601.2c)', () => {
  test('two players and nothing else: at most one kick, however much mana there is', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .hand(STORM)
      .battlefield('Mountain', { count: 9 })
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.act(0).cast(STORM);
    // Targets: the two players. One kick needs two targets; a second would need a third.
    expect(chooseXDecision(g)).toMatchObject({ purpose: 'multikicker', min: 0, max: 1 });
    expect(applyAction(g.state, 0, { kind: 'chooseX', value: 2 }).ok).toBe(false);
  });

  test('every creature and player is a target: three seats and three creatures, five kicks at most', () => {
    const g = table(12);
    g.act(0).cast(STORM);
    // Three players and three creatures: six legal targets, five kicks.
    expect(chooseXDecision(g)).toMatchObject({ purpose: 'multikicker', max: 5 });
  });

  test('a player who has lost is no target: the kicks are counted from the targets that exist', () => {
    const g = table(12);
    g.act(0).cast(STORM);
    const before = chooseXDecision(g).max;
    const fewer = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand(STORM)
      .battlefield('Mountain', { count: 12 })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .build();
    fewer.act(0).cast(STORM);
    // Three players, no creature: two kicks at most.
    expect(chooseXDecision(fewer).max).toBe(2);
    expect(before).toBe(5);
  });

  test('the mana limits the kicks as well: the rest of the cost is paid first', () => {
    const g = table(5); // {R}{R} and X = 0 leave three {1}
    g.act(0).cast(STORM);
    expect(chooseXDecision(g).max).toBe(3);
  });

  test('X is announced after the kicks and with them paid for: the mana left is all X can be', () => {
    const g = table(6);
    g.act(0).cast(STORM);
    g.act(0).chooseX(3);
    expect(chooseXDecision(g)).toMatchObject({ purpose: 'spell', min: 0, max: 1 });
  });
});

describe('a slot of creatures (CR 601.2c, 601.2b)', () => {
  const snare = (creatures: readonly string[]) =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand(SNARE)
      .battlefield('Mountain', { count: 6 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...creatures)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('with no creature there is no target for the first slot: it cannot be cast', () => {
    const g = snare([]);
    g.expect.illegal(0, { cast: SNARE });
  });

  test('one creature: it is cast, and no kick is offered (a second creature would be needed)', () => {
    const g = snare([SPIDER]);
    g.expect.legal(0, { cast: SNARE });
    g.act(0).cast(SNARE);
    expect(g.state.pending?.kind).toBe('targets');
    expect(targetsDecision(g).specs[0]).toMatchObject({ min: 1, max: 1 });
  });

  test('three creatures of two opponents: two kicks at most, three different creatures chosen', () => {
    const g = snare([SPIDER, ELVES, BEARS]);
    g.act(0).cast(SNARE);
    expect(chooseXDecision(g)).toMatchObject({ purpose: 'multikicker', min: 0, max: 2 });
    g.act(0).chooseX(2);
    g.act(0).chooseTargets(SPIDER, ELVES, BEARS);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
  });
});

describe('what the spell does when it resolves (CR 608.2b, ruling 2010-03-01)', () => {
  /** Seat 1 holds a Bolt and a Mountain to answer with. */
  const answering = () =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand(STORM)
      .battlefield('Mountain', { count: 8 })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .battlefield(ELVES, { label: 'a2' })
      .battlefield(SPIDER, { label: 'a1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b1' })
      .at('precombatMain', { active: 0 })
      .build();

  test('a target that is no longer legal is skipped and the others are dealt the damage', () => {
    const g = answering();
    g.act(0).cast(STORM, { kicks: 2, x: 2, targets: ['a2', 'b1', { player: 1 }], pay: true });
    g.pass(0);
    g.act(1).cast(BOLT, { targets: ['a2'], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    // The player is hit by the storm for 2 and by nothing else.
    g.expect.life(1, 38);
    g.expect.noEvent({ kind: 'fizzled' });
    g.expect.invariants();
  });

  test('with every target gone the spell does nothing (it fizzles)', () => {
    const g = answering();
    g.act(0).cast(STORM, { kicks: 0, x: 2, targets: ['a2'], pay: true });
    g.pass(0);
    g.act(1).cast(BOLT, { targets: ['a2'], pay: true });
    g.passAll();
    g.expect.zone(STORM, 'graveyard', { seat: 0 });
    g.expect.life(1, 40);
    g.expect.life(2, 40);
    g.expect.invariants();
  });
});

describe('a copy of the spell (CR 707.10)', () => {
  test('the copy has the kicks of the spell and the same number of targets, and no cost is paid for it', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand(STORM, TWIN)
      .battlefield('Mountain', { count: 6 })
      .battlefield('Island', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'a1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b1' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(STORM, { kicks: 1, x: 1, targets: ['a1', 'b1'], pay: true });
    g.act(0).cast(TWIN, { targets: [{ name: STORM, zone: 'stack' }], pay: true });
    g.passAll(); // Twin Spell resolves: the copy is on the stack and its controller may choose new targets
    const copy = targetsDecision(g);
    expect(copy.forCopy).toBe(true);
    // Two targets, as the spell has, and the kicks are not announced again.
    expect(copy.specs[0]).toMatchObject({ min: 2, max: 2 });
    g.act(0).chooseTargets({ player: 1 }, { player: 2 });
    g.passAll();
    // The copy: 1 damage to each player; the spell: 1 damage to the Spider and the Bears.
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });
});

describe('taking the cast back (CR 733)', () => {
  test('cancelling at the targets gives the kicks, X and the mana back', () => {
    const g = table(8);
    const before = g.positionHash();
    g.act(0).cast(STORM, { kicks: 2, x: 1 });
    expect(targetsDecision(g).specs[0]).toMatchObject({ min: 3, max: 3 });
    g.act(0).cancel();
    g.expect.position(before);
  });
});
