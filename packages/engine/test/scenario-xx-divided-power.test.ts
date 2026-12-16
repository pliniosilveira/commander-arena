// Damage divided as an ability is put on the stack, with the total read from the power of the creature itself, and the creatures it hit dealing damage back.
// Wording of the real card (a creature with devour): "When this creature enters, it deals X damage divided as you choose among up to X target creatures, where X is its power.
// Each of those creatures deals damage equal to its power to this creature." (`TargetSpec.divide.total` of `powerOf` `this`, `dealDamageFromEach` of a `target` slot to `this`).
// Pins: CR 601.2d and 603.3d (the division is announced as the triggered ability is put on the stack, each target gets at least 1, "up to X" allows none), CR 608.2h and 113.7a
// (the power is read from the creature as it is then, devour counters included), CR 608.2b (a target that became illegal is not affected and deals nothing), CR 120.3 and
// 120.8 (damage by each source, none from a source with power 0), CR 704.5g (lethal damage is checked after the resolution, so a creature dealt lethal damage still deals its own).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-divide-abilities.ts). Every scenario has three seats, and the targets belong to more than one opponent.
import { describe, expect, test } from 'vitest';
import type { ChosenTarget } from '../src/index';
import { syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';
import { targetsDecision } from './pending-helpers';

const BITER = 'SYNTHETIC Divided Biter'; // {5}{G}{G} 3/3, devour 3
const V11 = 'SYNTHETIC Vanilla 1/1';
const V22 = 'SYNTHETIC Vanilla 2/2';
const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const WALL = 'Wall of Stone'; // 0/8
const ANGEL = 'Serra Angel'; // 4/4
const FORESTS = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'] as const;
const LIBRARY = Array.from({ length: 10 }, () => 'Forest');

const answer = (g: ScenarioGame, picks: readonly (readonly [string, number | undefined])[]) =>
  g.act(0).try.action({
    kind: 'chooseTargets',
    targets: picks.map(
      ([label, share]): ChosenTarget => ({
        kind: 'object',
        id: g.id(label),
        specId: 't1',
        ...(share === undefined ? {} : { share }),
      }),
    ),
  });

/** Three seats: the Biter in hand with seven lands, creatures of both opponents on the battlefield. */
const table = (mine: readonly string[] = []) =>
  scenario({ seats: 3 })
    .seat(0)
    .library(...LIBRARY)
    .hand(BITER, 'Unsummon')
    .battlefield(...FORESTS, 'Island')
    .battlefield(...mine)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(V11, { label: 'one' })
    .battlefield(BEARS, { label: 'bears' })
    .battlefield(ANGEL, { label: 'angel' })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(WALL, { label: 'wall' })
    .battlefield(SPIDER, { label: 'spider' })
    .battlefield(V22, { label: 'two' })
    .at('precombatMain', { active: 0 });

/** Casts the Biter and lets it resolve; with no creature of the caster to sacrifice there is no devour question, and the enters trigger asks for its targets. */
const entered = (mine: readonly string[] = []) => {
  const g = table(mine).build();
  g.act(0).cast(BITER, { pay: true });
  g.passAll();
  return g;
};

describe('the card is valid', () => {
  test(BITER, () => {
    expect(validateCard(syntheticCard(BITER))).toEqual([]);
  });

  const withTrigger = (change: (ability: Record<string, unknown>) => Record<string, unknown>) => {
    const card = syntheticCard(BITER);
    const face = card.faces[0];
    const ability = face?.abilities[1];
    if (face === undefined || ability?.kind !== 'triggered') throw new Error('no trigger');
    const abilities = [face.abilities[0], change(ability as never)];
    return { ...card, faces: [{ ...face, abilities }] } as never;
  };
  const spec = (ability: Record<string, unknown>) =>
    (ability.targets as Record<string, unknown>[])[0] as Record<string, unknown>;

  test('a division reads the power of the creature itself, and no other object', () => {
    const total = (of: unknown) =>
      validateCard(
        withTrigger((a) => ({
          ...a,
          targets: [{ ...spec(a), divide: { total: { kind: 'powerOf', of } } }],
        })),
      );
    expect(total({ kind: 'this' })).toEqual([]);
    // CR 601.2d: the division is announced with the targets, so it cannot read a target that is being chosen, nor an earlier instruction's object.
    expect(total({ kind: 'target', id: 't1' }).length).toBeGreaterThan(0);
    expect(total({ kind: 'moved' }).length).toBeGreaterThan(0);
  });

  test('the damage back names a slot of the ability that is chosen, and an amount of power', () => {
    const back = (effect: unknown) =>
      validateCard(
        withTrigger((a) => ({
          ...a,
          effect: {
            kind: 'sequence',
            effects: [((a.effect as { effects: unknown[] }).effects as unknown[])[0], effect],
          },
        })),
      );
    const from = (sources: unknown, amount: unknown = 'power') => ({
      kind: 'dealDamageFromEach',
      sources,
      to: { kind: 'this' },
      amount,
    });
    expect(back(from({ kind: 'target', id: 't1' }))).toEqual([]);
    expect(back(from({ kind: 'target', id: 't9' })).length).toBeGreaterThan(0);
    expect(back(from({ kind: 'target', id: 't1' }, 0)).length).toBeGreaterThan(0);
    expect(back(from({ kind: 'this' })).length).toBeGreaterThan(0);
  });
});

describe('the total is the power of the creature as the ability is put on the stack (CR 603.3d, 608.2h)', () => {
  test('the decision names a total of the power, 3, offers any creature of any opponent, and takes none at least', () => {
    const g = entered();
    const decision = targetsDecision(g).specs[0];
    expect(decision?.divide).toBe(3);
    expect(decision?.min).toBe(0);
    expect(decision?.max).toBe(3); // each target needs at least 1
    const legal = (decision?.legal ?? []).map((t) => (t.kind === 'object' ? t.id : -1)).sort();
    const everyCreature = ['one', 'bears', 'angel', 'wall', 'spider', 'two'].map((l) => g.id(l));
    // The Biter is a creature that entered, so it is a legal target too (nothing in the text leaves it out).
    expect(legal).toEqual(expect.arrayContaining([...everyCreature].sort()));
    expect(legal).toHaveLength(everyCreature.length + 1);
  });

  test('devour counters count: one creature sacrificed gives power 6, so a total of 6 and as many as 6 targets', () => {
    const g = table([V22]).build();
    g.act(0).cast(BITER, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(V22);
    const decision = targetsDecision(g).specs[0];
    expect(decision?.divide).toBe(6);
    expect(decision?.max).toBe(6);
  });
});

describe('the division and the damage back, with two opponents', () => {
  test('each target gets its share, then each creature that is still there deals damage equal to its power to the Biter', () => {
    const g = entered();
    // 2 to the 1/1 of opponent 1 and 1 to the 0/8 Wall of opponent 2.
    expect(
      answer(g, [
        ['one', 2],
        ['wall', 1],
      ]).ok,
    ).toBe(true);
    g.passAll();
    g.expect.zone(V11, 'graveyard', { seat: 1 });
    g.expect.damage('wall', 1);
    // The 1/1 dealt 1 damage back, the Wall (power 0) dealt none (CR 120.8).
    g.expect.damage(BITER, 1);
    g.expect.invariants();
  });

  test('a creature dealt lethal damage still deals its damage back before it dies (CR 704.5g is checked after the resolution)', () => {
    const g = entered();
    expect(answer(g, [['bears', 3]]).ok).toBe(true);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.damage(BITER, 2);
    g.expect.zone(BITER, 'battlefield', { seat: 0 });
  });

  test('creatures of both opponents deal damage back, each as much as its own power, and the Biter dies when it is too much', () => {
    const g = entered();
    expect(
      answer(g, [
        ['bears', 1],
        ['spider', 1],
        ['two', 1],
      ]).ok,
    ).toBe(true);
    g.passAll();
    // 2 + 2 + 2 = 6 damage to a 3/3: it dies, after all three dealt theirs; the targets, each given 1, live.
    g.expect.zone(BITER, 'graveyard', { seat: 0 });
    g.expect.damage('bears', 1);
    g.expect.damage('spider', 1);
    g.expect.damage('two', 1);
  });

  test('no target at all: nothing is dealt and nothing comes back', () => {
    const g = entered();
    expect(answer(g, []).ok).toBe(true);
    g.passAll();
    g.expect.damage(BITER, 0);
    g.expect.stack([]);
  });

  test('the division gives out exactly the total, at least 1 to each target', () => {
    const g = entered();
    expect(
      answer(g, [
        ['one', 2],
        ['bears', 2],
      ]).ok,
    ).toBe(false);
    expect(
      answer(g, [
        ['one', 3],
        ['bears', 0],
      ]).ok,
    ).toBe(false);
    expect(answer(g, [['one', undefined]]).ok).toBe(false);
    g.expect.pending('targets', 0);
  });
});

describe('what the ability does after it is on the stack (CR 608.2b, 608.2h)', () => {
  test('the shares are locked in: the Biter bounced in response still deals them, and nothing comes back to it', () => {
    const g = entered();
    expect(
      answer(g, [
        ['bears', 2],
        ['spider', 1],
      ]).ok,
    ).toBe(true);
    g.act(0).cast('Unsummon', { targets: [BITER], pay: true });
    g.passAll();
    g.expect.zone(BITER, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.damage('spider', 1);
  });

  test('a target that became illegal is not dealt its share and deals nothing back', () => {
    const g = entered();
    expect(
      answer(g, [
        ['bears', 2],
        ['spider', 1],
      ]).ok,
    ).toBe(true);
    g.act(0).cast('Unsummon', { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 1 });
    g.expect.damage('spider', 1);
    // Only the Spider (power 2) dealt damage to the Biter.
    g.expect.damage(BITER, 2);
  });
});
