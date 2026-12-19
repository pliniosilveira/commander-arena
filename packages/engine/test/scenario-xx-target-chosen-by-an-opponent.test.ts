// "Destroy target creature you don't control and target creature of an opponent's choice you don't control." (the shape of Volcanic Offering): `TargetSpec.chosenByAnOpponent`.
// Pins: CR 601.2c (the targets are chosen as the spell is cast), CR 109.4 and the Scryfall ruling of 2014-11-07 (the caster chooses the opponent as the spell is cast, and that
// opponent chooses the target), CR 115.1 (the filter is the caster's: "you don't control"). Played at 2 and 3 seats. The card is SYNTHETIC
// (src/cards/fixtures/synthetic-same-controller.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const OFFERING = 'SYNTHETIC Grim Offering';
const V22 = 'SYNTHETIC Vanilla 2/2';
const V33 = 'SYNTHETIC Vanilla 3/3';
const V55 = 'SYNTHETIC Vanilla 5/5';

const game = (seats: 2 | 3) => {
  const b = scenario({ seats });
  b.seat(0).hand(OFFERING).battlefield('Swamp', 'Swamp').battlefield(V55, { label: 'mine' });
  b.seat(1).battlefield(V22, { label: 'a' }).battlefield(V33, { label: 'b' });
  if (seats === 3) b.seat(2).battlefield(V55, { label: 'c' });
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
};

describe('a target an opponent chooses', () => {
  test('the card is valid; the slot is refused on an ability or with more than one target', () => {
    const card = syntheticCard(OFFERING);
    expect(validateCard(card)).toEqual([]);
    const spell = card.faces[0]?.spell as unknown as { targets: object[] };
    const withSlot = (slot: Record<string, unknown>) =>
      ({
        ...card,
        faces: [
          {
            ...card.faces[0],
            spell: { ...spell, targets: [spell.targets[0], { ...spell.targets[1], ...slot }] },
          },
        ],
      }) as never;
    expect(validateCard(withSlot({ max: 2 })).length).toBeGreaterThan(0);
    expect(validateCard(withSlot({ what: { kind: 'anyTarget' } })).length).toBeGreaterThan(0);
  });

  test('two seats: the caster chooses one target, the opponent the other, among what the caster does not control', () => {
    const g = game(2);
    g.act(0).cast(OFFERING, { targets: ['a'] });
    const pending = g.state.pending;
    if (pending?.kind !== 'targets') throw new Error(`expected targets, got ${pending?.kind}`);
    expect(pending.seat).toBe(1);
    expect(pending.forActivator).toBe(0);
    expect(pending.specs.map((s) => s.specId)).toEqual(['t2']);
    // The caster's own creature is not offered; the opponent's two are.
    expect(pending.specs[0]?.legal.map((t) => (t.kind === 'object' ? t.id : null)).sort()).toEqual(
      [g.id('a'), g.id('b')].sort(),
    );
    g.act(1).chooseTargets('b');
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(V22, 'graveyard', { seat: 1 });
    g.expect.zone(V33, 'graveyard', { seat: 1 });
    g.expect.zone(V55, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('three seats: the caster names the opponent who chooses, and that opponent may pick any creature the caster does not control', () => {
    const g = game(3);
    g.act(0).cast(OFFERING, { targets: ['a'] });
    const asked = g.state.pending;
    expect(asked?.kind === 'chooseOption' ? asked.options : []).toEqual(['seat:1', 'seat:2']);
    g.act(0).chooseOption('seat:2');
    const pending = g.state.pending;
    if (pending?.kind !== 'targets') throw new Error(`expected targets, got ${pending?.kind}`);
    expect(pending.seat).toBe(2);
    expect(pending.specs[0]?.legal).toHaveLength(3);
    g.act(2).chooseTargets('b');
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(V22, 'graveyard', { seat: 1 });
    g.expect.zone(V33, 'graveyard', { seat: 1 });
    g.expect.zone(V55, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });
});
