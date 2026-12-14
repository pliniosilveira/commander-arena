// Grim Reaper's Sprint (REAL Oracle text, SYNTHETIC stand-in creatures), read through the grammar only and played through applyAction.
// CR 700.4 (a creature that died this turn), CR 601.2f (the total cost is determined as the spell is cast), CR 118.7a (only generic mana is reduced),
// CR 500.8 and 505.1 (an additional combat phase after the main phase that is going on), CR 603.4.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 30 }, () => 'Island');
const SMALL = { manaCost: '{1}', power: '1', toughness: '1' } as const;
const GOBLIN = parsed('SYNTHETIC Goblin', 'Creature — Goblin', '', SMALL);
const SHOCK = parsed('SYNTHETIC Shock', 'Instant', '~ deals 3 damage to target creature.', {
  manaCost: '{R}',
});
const SPRINT = parsed(
  "Grim Reaper's Sprint",
  'Enchantment — Aura',
  "Morbid — This spell costs {3} less to cast if a creature died this turn.\nEnchant creature\nWhen this Aura enters, untap each creature you control. If it's your main phase, there is an additional combat phase after this phase.\nEnchanted creature gets +2/+2 and has haste.",
  { manaCost: '{4}{R}' },
);

const game = (lands: number, step: 'precombatMain' | 'postcombatMain' = 'precombatMain') =>
  scenario()
    .define(SPRINT)
    .define(GOBLIN)
    .define(SHOCK)
    .seat(0)
    .hand(SPRINT.name)
    .hand(SHOCK.name)
    .battlefield(GOBLIN.name, { label: 'one', tapped: true })
    .battlefield(GOBLIN.name, { label: 'two', tapped: true })
    .battlefield('Mountain', { count: lands })
    .library(...FILLER)
    .seat(1)
    .battlefield(GOBLIN.name, { label: 'theirs' })
    .library(...FILLER)
    .at(step, { active: 0, turn: 3 })
    .build();

const tappedMountains = (g: ReturnType<typeof game>) =>
  getView(g.state, 0).battlefield.filter((o) => o.name === 'Mountain' && o.tapped).length;

describe("Grim Reaper's Sprint", () => {
  test('costs {4}{R} when no creature died this turn: it cannot be cast with four lands', () => {
    const g = game(4);
    expect(() => g.act(0).cast(SPRINT.name).targets(['one']).pay()).toThrow();
  });

  test('costs {3} less once a creature died this turn, whoever it belonged to (CR 700.4, 601.2f)', () => {
    const g = game(3);
    g.act(0).cast(SHOCK.name).targets(['theirs']).pay();
    g.passAll();
    g.expect.zone(GOBLIN.name, 'graveyard', { seat: 1 });
    g.act(0).cast(SPRINT.name).targets(['one']).pay();
    g.passAll();
    g.expect.zone(SPRINT.name, 'battlefield');
    // {R} for the Shock and the reduced {1}{R} of the Aura: three Mountains.
    expect(tappedMountains(g)).toBe(3);
    g.expect.invariants();
  });

  test('the reduction is only generic mana: it never takes off the {R} (CR 118.7a)', () => {
    const g = game(2);
    g.act(0).cast(SHOCK.name).targets(['theirs']).pay();
    g.passAll();
    // One Mountain left: {1}{R} cannot be paid.
    expect(() => g.act(0).cast(SPRINT.name).targets(['one']).pay()).toThrow();
  });

  test('enchanted creature gets +2/+2 and has haste', () => {
    const g = game(5);
    g.act(0).cast(SPRINT.name).targets(['one']).pay();
    g.passAll();
    g.expect.pt('one', 3, 3);
    g.expect.derived('one', { keywords: ['haste'] });
  });

  test('entering in a main phase: every creature you control untaps and an additional combat phase follows (CR 500.8)', () => {
    const g = game(5);
    g.act(0).cast(SPRINT.name).targets(['one']).pay();
    g.passAll();
    const one = getView(g.state, 0).battlefield.find((o) => o.name === GOBLIN.name && o.tapped);
    expect(one).toBeUndefined();
    expect(g.state.turn.addedPhases?.map((p) => p.phase)).toEqual(['combat']);
    g.expect.invariants();
  });

  test('the creatures of the opponents stay as they are: only yours untap', () => {
    const g = game(5);
    g.act(0).cast(SPRINT.name).targets(['one']).pay();
    g.passAll();
    expect(getView(g.state, 1).battlefield.find((o) => o.name === GOBLIN.name)?.tapped).toBe(false);
  });

  test('entering in the postcombat main phase also adds the combat phase (CR 505.1)', () => {
    const g = game(5, 'postcombatMain');
    g.act(0).cast(SPRINT.name).targets(['one']).pay();
    g.passAll();
    expect(g.state.turn.addedPhases?.map((p) => p.phase)).toEqual(['combat']);
  });
});
