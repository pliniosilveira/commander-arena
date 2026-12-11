// "If damage would be dealt to this creature while it has a +1/+1 counter on it, prevent that damage, remove that many +1/+1 counters from it, then give each player a rad counter for
// each +1/+1 counter removed this way." (Bloatfly Swarm): the static `preventDamageToThis` with `removeCounter`, `removeThatMany` and `giveEachPlayerPerRemoved`, read while the
// permanent has a +1/+1 counter (its `condition`). Pins: CR 615.1 and 615.6 (the damage is prevented, never dealt), CR 122.1 and 122.1i (counters, rad counters), CR 615.12 (damage that can't be
// prevented: the additional effects still take place; the ruling of 2024-03-08), CR 614.1a (Winding Constrictor applies to the rad counters each player gets), CR 120.3 (a source that
// deals damage). Four seats; the cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const SWARM = 'SYNTHETIC Bloat Swarm';
const BOLT = 'Lightning Bolt';
const BLAST = 'SYNTHETIC Seven Blast';
const NO_PREVENT = 'SYNTHETIC Everlasting Gall';
const CONSTRICTOR = 'SYNTHETIC Rad Snake';
const LOCK = 'SYNTHETIC Stubborn Idol';

const swarm = singleFace({
  name: SWARM,
  manaCost: ['3', 'B'],
  types: ['creature'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 0,
  toughness: 0,
  oracleText: 'test',
  abilities: [
    {
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: 5 },
    },
    {
      kind: 'static',
      static: {
        kind: 'preventDamageToThis',
        subject: { kind: 'this' },
        scope: 'all',
        removeCounter: '+1/+1',
        removeThatMany: true,
        giveEachPlayerPerRemoved: 'rad',
      },
      condition: { kind: 'thisMatches', filter: { hasCounter: '+1/+1' } },
    } as Ability,
  ],
});

const blast = singleFace({
  name: BLAST,
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'test',
  spell: {
    targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
    effect: { kind: 'dealDamage', amount: 7, to: { kind: 'target', id: 't1' } },
  },
});

const noPrevent = singleFace({
  name: NO_PREVENT,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: "Damage can't be prevented.",
  abilities: [{ kind: 'static', static: { kind: 'damageCantBePrevented' } }],
});

const lock = singleFace({
  name: LOCK,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: "+1/+1 counters can't be removed from creatures.",
  abilities: [
    {
      kind: 'static',
      static: { kind: 'cantRemoveCounters', counter: '+1/+1', permanents: { types: ['creature'] } },
    },
  ],
});

const constrictor = singleFace({
  name: CONSTRICTOR,
  manaCost: ['B', 'G'],
  types: ['creature'],
  colors: ['B', 'G'],
  colorIdentity: ['B', 'G'],
  power: 2,
  toughness: 3,
  oracleText: 'test',
  abilities: [{ kind: 'replacement', replacement: { kind: 'playerCountersPlus', extra: 1 } }],
});

const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** Seat 0 has the swarm with `counters` +1/+1 counters and burn; seat 1 has `theirs`; four seats. */
const table = (counters: number, opts: { mine?: string[]; theirs?: string[] } = {}) =>
  scenario({ seats: 4 })
    .define(swarm)
    .define(blast)
    .define(noPrevent)
    .define(constrictor)
    .define(lock)
    .seat(0)
    .library(...LIBRARY)
    .hand(BOLT, BLAST)
    .battlefield('Mountain', 'Mountain')
    .battlefield(...(opts.mine ?? []))
    .battlefield(SWARM, { counters: { '+1/+1': counters } })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(...(opts.theirs ?? []))
    .seat(2)
    .library(...LIBRARY)
    .seat(3)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

const plus = (g: ReturnType<typeof table>) => g.object(SWARM).counters['+1/+1'] ?? 0;
const rads = (g: ReturnType<typeof table>) => [0, 1, 2, 3].map((s) => g.state.seats[s]?.rad ?? 0);

describe('the card is valid', () => {
  test('validates', () => {
    expect(validateCard(swarm)).toEqual([]);
  });
  test('a counter-less removal flag is refused', () => {
    const bad = singleFace({
      name: 'SYNTHETIC Bad Swarm',
      manaCost: ['B'],
      types: ['creature'],
      colors: ['B'],
      colorIdentity: ['B'],
      power: 1,
      toughness: 1,
      oracleText: 'test',
      abilities: [
        {
          kind: 'static',
          static: {
            kind: 'preventDamageToThis',
            subject: { kind: 'this' },
            scope: 'all',
            removeThatMany: true,
          },
        },
      ],
    });
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

describe('damage to the swarm while it has a +1/+1 counter', () => {
  test('3 damage is prevented, 3 counters come off and each of the four players gets 3 rad counters', () => {
    const g = table(5);
    g.act(0).cast(BOLT, { targets: [SWARM], pay: true });
    g.passAll();
    expect(plus(g)).toBe(2);
    g.expect.damage(SWARM, 0);
    g.expect.zone(SWARM, 'battlefield', { seat: 0 });
    expect(rads(g)).toEqual([3, 3, 3, 3]);
  });

  test('more damage than counters: every counter comes off, the damage is still all prevented, and rad matches the counters removed', () => {
    const g = table(5);
    g.act(0).cast(BLAST, { targets: [SWARM], pay: true });
    g.passAll();
    expect(plus(g)).toBe(0);
    g.expect.damage(SWARM, 0);
    expect(rads(g)).toEqual([5, 5, 5, 5]);
  });

  test('with no counter left the damage is dealt (the condition no longer holds) and the 0/0 dies', () => {
    const g = table(3);
    g.act(0).cast(BOLT, { targets: [SWARM], pay: true });
    g.passAll();
    expect(rads(g)).toEqual([3, 3, 3, 3]);
    g.expect.zone(SWARM, 'graveyard', { seat: 0 });
  });

  test("damage that can't be prevented: the counters still come off and the rad counters still come (ruling of 2024-03-08)", () => {
    const g = table(5, { mine: [NO_PREVENT] });
    g.act(0).cast(BOLT, { targets: [SWARM], pay: true });
    g.passAll();
    // The damage is dealt (3 on a 2/2 that is left), so the creature dies; the removal and the rad counters happened first.
    expect(rads(g)).toEqual([3, 3, 3, 3]);
    g.expect.zone(SWARM, 'graveyard', { seat: 0 });
  });

  test('a player with Winding Constrictor-style replacement gets one more for each removal; the others do not', () => {
    const g = table(5, { theirs: [CONSTRICTOR] });
    g.act(0).cast(BOLT, { targets: [SWARM], pay: true });
    g.passAll();
    expect(rads(g)).toEqual([3, 4, 3, 3]);
  });
});

describe("counters that can't be removed (CR 122.1)", () => {
  test('the damage is still prevented, but no counter comes off and no rad counter is given', () => {
    const g = table(5, { mine: [LOCK] });
    g.act(0).cast(BOLT, { targets: [SWARM], pay: true });
    g.passAll();
    expect(plus(g)).toBe(5);
    g.expect.damage(SWARM, 0);
    expect(rads(g)).toEqual([0, 0, 0, 0]);
  });
});
