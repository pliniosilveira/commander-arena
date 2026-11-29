// Neheb, the Eternal and Shrine of the Forsaken Gods (issue 127), read by the grammar and run by the engine. Every card here is SYNTHETIC: its only text is a real line of the
// card (the name replaced by ~), run through `applyAction` with the scenario DSL.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIB = Array.from({ length: 12 }, () => 'Mountain');

describe('"At the beginning of each of your postcombat main phases, add {R} for each 1 life your opponents have lost this turn." (CR 119.3, 106.4, 500.1)', () => {
  const neheb = parsed(
    'SYNTHETIC Parsed Eternal Minotaur',
    'Legendary Creature — Zombie Minotaur Warrior',
    'At the beginning of each of your postcombat main phases, add {R} for each 1 life your opponents have lost this turn.',
    { manaCost: '{3}{R}{R}', power: '4', toughness: '6', colors: ['R'] },
  );
  const drain = parsed('SYNTHETIC Parsed Drain', 'Sorcery', 'Each opponent loses 2 life.', {
    manaCost: '{B}',
    colors: ['B'],
  });
  const build = (seats: 2 | 3) => {
    const b = scenario({ seats }).define(neheb).define(drain);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...LIB);
    b.seat(0).battlefield(neheb.name, { label: 'n' }).battlefield('Swamp').hand(drain.name);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('lowers to a postcombat main phase trigger adding mana once for each life lost by opponents', () => {
    expect(neheb.faces[0]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'main2', whose: 'you' },
        effect: {
          kind: 'addMana',
          mana: { kind: 'fixed', mana: ['R'], times: { kind: 'opponentsLifeLostThisTurn' } },
        },
      },
    ]);
  });

  test('adds one {R} for each life one opponent lost this turn', () => {
    const g = build(2);
    g.act(0).cast(drain.name, { pay: true });
    g.passAll();
    g.advanceTo('postcombatMain');
    g.passAll();
    g.expect.pool(0, { R: 2 });
    g.expect.invariants();
  });

  test('sums the life lost by every opponent, not one of them (CR 102.2)', () => {
    const g = build(3);
    g.act(0).cast(drain.name, { pay: true });
    g.passAll();
    g.advanceTo('postcombatMain');
    g.passAll();
    g.expect.pool(0, { R: 4 });
    g.expect.invariants();
  });

  test('adds nothing when no opponent lost life', () => {
    const g = build(2);
    g.advanceTo('postcombatMain');
    g.passAll();
    g.expect.pool(0, {});
    g.expect.invariants();
  });
});

describe('"{T}: Add {C}{C}. Spend this mana only to cast colorless spells. Activate only if you control seven or more lands." (CR 106.6, 105.2c, 602.5b)', () => {
  const shrine = parsed(
    'SYNTHETIC Parsed Shrine',
    'Land',
    '{T}: Add {C}.\n{T}: Add {C}{C}. Spend this mana only to cast colorless spells. Activate only if you control seven or more lands.',
  );
  const rock = parsed('SYNTHETIC Parsed Rock', 'Artifact', '', { manaCost: '{C}{C}' });
  const bolt = parsed('SYNTHETIC Parsed Bolt', 'Instant', '~ deals 1 damage to any target.', {
    manaCost: '{1}{G}',
    colors: ['G'],
  });
  const build = (lands: number) => {
    const b = scenario().define(shrine).define(rock).define(bolt);
    b.seat(0)
      .library(...LIB)
      .hand(rock.name, bolt.name)
      .battlefield(shrine.name, { label: 's' });
    for (let i = 1; i < lands; i += 1) b.battlefield('Forest');
    b.seat(1).library(...LIB);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('lowers to a restricted mana ability with the land condition', () => {
    expect(shrine.faces[0]?.abilities).toMatchObject([
      { kind: 'mana', production: { kind: 'fixed', mana: ['C'] } },
      {
        kind: 'mana',
        production: { kind: 'fixed', mana: ['C', 'C'] },
        spendOnly: { colorless: true },
        activateOnlyIf: { kind: 'controlsAtLeast' },
      },
    ]);
  });

  test('with seven lands the two colorless mana pay for a colorless spell', () => {
    const g = build(7);
    g.act(0).tapForMana('s', { ability: 1 });
    g.expect.pool(0, { C: 2 });
    g.act(0).cast(rock.name, { pay: true });
    g.passAll();
    g.expect.zone(rock.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with six lands the ability cannot be activated (CR 602.5b)', () => {
    const g = build(6);
    const r = g.act(0).try.tapForMana('s', { ability: 1 });
    expect(r.ok).toBe(false);
  });

  test('the restricted mana is not spent on a colored spell: the lands pay for it and the mana stays', () => {
    const g = build(7);
    g.act(0).tapForMana('s', { ability: 1 });
    g.act(0).cast(bolt.name, { pay: true, targets: [{ player: 1 }] });
    g.expect.pool(0, { C: 2 });
    g.expect.invariants();
  });
});
