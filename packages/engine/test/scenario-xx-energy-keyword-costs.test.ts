// Keyword costs paid with energy (issue 114, Salvation Colossus and Razorfield Ripper), at three and four seats.
// Pins: CR 702.84a (Unearth [cost]: the cost may be any cost, here eight energy counters), CR 702.151a (Reconfigure [cost]: two
// activated abilities with the same cost; "Pay {2} or {E}{E}{E}" lets the player pay either, chosen as the ability is activated,
// CR 601.2b and 602.2b), CR 107.14 (paying {E} removes an energy counter from the player), CR 118.3 (a player can't pay a cost
// without the resources: fewer energy counters than the cost means no activation). Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-alt-costs.ts, src/cards/fixtures/synthetic-attachments.ts).
import { describe, expect, test } from 'vitest';
import { applyAction, getLegalActions, syntheticCard, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';

const HULK = 'SYNTHETIC Energy Unearth Hulk'; // 6/6, unearth—pay eight {E}
const SPUR = 'SYNTHETIC Energy Reconfigure Spur'; // 2/2 Equipment creature, +1/+1, reconfigure—pay {2} or {E}{E}{E}
const BEARS = 'Grizzly Bears';
const VANILLA = 'SYNTHETIC Vanilla 3/3';

// Derived indices of the Spur: static, keyword, then attach and unattach for {2}, then attach and unattach for {E}{E}{E}.
const ATTACH_MANA = 2;
const UNATTACH_MANA = 3;
const ATTACH_ENERGY = 4;
const UNATTACH_ENERGY = 5;

const activations = (g: ScenarioGame, name: string, seat = 0): number[] =>
  getLegalActions(g.state, seat).flatMap((a) =>
    a.kind === 'activate' && a.object === g.id(name) ? [a.abilityIndex] : [],
  );

describe('Unearth paid with energy (CR 702.84a, 107.14, 118.3)', () => {
  const hulkGame = (seats: 3 | 4, energy: number) => {
    let b = scenario({ seats }).seat(0).graveyard(HULK).energy(energy);
    for (let s = 1; s < seats; s++) b = b.seat(s).battlefield(VANILLA);
    return b.build();
  };

  test('the card is valid and supported', () => {
    expect(validateCard(syntheticCard(HULK))).toEqual([]);
  });

  test('with eight energy the card in the graveyard can be unearthed; with seven it cannot', () => {
    expect(activations(hulkGame(3, 8), HULK)).toHaveLength(1);
    expect(activations(hulkGame(3, 7), HULK)).toEqual([]);
    expect(activations(hulkGame(4, 0), HULK)).toEqual([]);
    const g = hulkGame(4, 7);
    const index = derive(g.state, g.object(HULK)).abilities.findIndex(
      (a) => a.kind === 'activated',
    );
    expect(
      applyAction(g.state, 0, { kind: 'activate', object: g.id(HULK), abilityIndex: index }).ok,
    ).toBe(false);
  });

  test('activating it removes eight energy counters and no mana; resolving returns it with haste', () => {
    const g = hulkGame(4, 10);
    g.act(0).activate(HULK, { pay: true });
    g.expect.energy(0, 2);
    g.expect.zone(HULK, 'graveyard', { seat: 0 });
    g.expect.stack([`${HULK} (ability)`]);
    g.passAll();
    g.expect.zone(HULK, 'battlefield', { seat: 0 });
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack(HULK, true);
    g.expect.invariants();
  });

  test('at the beginning of the next end step it is exiled (CR 702.84a)', () => {
    const g = hulkGame(3, 8);
    g.act(0).activate(HULK, { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(HULK, 'exile', { seat: 0 });
    g.expect.energy(0, 0);
  });
});

describe('Reconfigure with a choice of mana or energy (CR 702.151a, 601.2b, 107.14)', () => {
  const spurGame = (seats: 3 | 4, energy: number, lands: number) => {
    let b = scenario({ seats }).seat(0).battlefield(SPUR, BEARS).energy(energy);
    if (lands > 0) b = b.battlefield('Plains', { count: lands });
    for (let s = 1; s < seats; s++) b = b.seat(s).battlefield(VANILLA);
    return b.build();
  };

  test('the card is valid; derive expands each way to pay into the attach and the unattach abilities', () => {
    expect(validateCard(syntheticCard(SPUR))).toEqual([]);
    const g = spurGame(3, 0, 0);
    const abilities = derive(g.state, g.object(SPUR)).abilities;
    expect(abilities.map((a) => a.kind)).toEqual([
      'static',
      'keyword',
      'activated',
      'activated',
      'activated',
      'activated',
    ]);
    const costs = abilities.map((a) => (a.kind === 'activated' ? a.cost : null));
    expect(costs[ATTACH_MANA]).toEqual([{ kind: 'mana', symbols: ['2'] }]);
    expect(costs[UNATTACH_MANA]).toEqual([{ kind: 'mana', symbols: ['2'] }]);
    expect(costs[ATTACH_ENERGY]).toEqual([{ kind: 'energy', count: 3 }]);
    expect(costs[UNATTACH_ENERGY]).toEqual([{ kind: 'energy', count: 3 }]);
    const attachMana = abilities[ATTACH_MANA];
    const attachEnergy = abilities[ATTACH_ENERGY];
    if (attachMana?.kind !== 'activated' || attachEnergy?.kind !== 'activated') {
      throw new Error('expected activated abilities');
    }
    expect({ ...attachEnergy, cost: null }).toEqual({ ...attachMana, cost: null });
    const unMana = abilities[UNATTACH_MANA];
    const unEnergy = abilities[UNATTACH_ENERGY];
    if (unMana?.kind !== 'activated' || unEnergy?.kind !== 'activated') {
      throw new Error('expected activated abilities');
    }
    expect({ ...unEnergy, cost: null }).toEqual({ ...unMana, cost: null });
  });

  test('which ways are offered follows what the player can pay (CR 118.3)', () => {
    expect(activations(spurGame(3, 0, 0), SPUR)).toEqual([]);
    expect(activations(spurGame(3, 2, 0), SPUR)).toEqual([]);
    expect(activations(spurGame(3, 3, 0), SPUR)).toEqual([ATTACH_ENERGY]);
    expect(activations(spurGame(4, 0, 2), SPUR)).toEqual([ATTACH_MANA]);
    expect(activations(spurGame(4, 3, 2), SPUR)).toEqual([ATTACH_MANA, ATTACH_ENERGY]);
  });

  test('attaching with energy removes three energy counters and taps no land', () => {
    const g = spurGame(4, 4, 2);
    g.act(0).activate(SPUR, { ability: ATTACH_ENERGY, targets: [BEARS], pay: true });
    g.expect.energy(0, 1);
    expect(g.find({ name: 'Plains', zone: 'battlefield' }).filter((o) => o.tapped)).toEqual([]);
    g.passAll();
    g.expect.attached(SPUR, BEARS);
    expect(derive(g.state, g.object(SPUR)).types).not.toContain('creature');
    g.expect.pt(BEARS, 3, 3);
    g.expect.invariants();
  });

  test('unattaching may be paid the other way: attached with mana, unattached with energy', () => {
    const g = spurGame(3, 3, 2);
    g.act(0).activate(SPUR, { ability: ATTACH_MANA, targets: [BEARS], pay: true });
    g.expect.energy(0, 3);
    g.passAll();
    g.expect.attached(SPUR, BEARS);
    // No mana left: only the energy ways (the attach one may target the equipped creature again, CR 701.3b).
    expect(activations(g, SPUR)).toEqual([ATTACH_ENERGY, UNATTACH_ENERGY]);
    g.act(0).activate(SPUR, { ability: UNATTACH_ENERGY, pay: true });
    g.expect.energy(0, 0);
    g.passAll();
    g.expect.attached(SPUR, null);
    expect(derive(g.state, g.object(SPUR)).types).toContain('creature');
    g.expect.pt(BEARS, 2, 2);
    g.expect.invariants();
  });

  test('the energy ways are sorcery speed like the others: not in an opponent’s turn', () => {
    let b = scenario({ seats: 3 }).seat(0).battlefield(SPUR, BEARS).energy(3);
    b = b.seat(1).battlefield(VANILLA).seat(2).battlefield(VANILLA);
    const g = b.at('precombatMain', { active: 1 }).build();
    g.pass(1);
    expect(activations(g, SPUR)).toEqual([]);
  });
});
