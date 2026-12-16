// Vastwood Hydra (the REAL card of the golden corpus, read through the grammar only): "This creature enters with X +1/+1 counters on it." and "When this creature dies, you may
// distribute a number of +1/+1 counters equal to the number of +1/+1 counters on this creature among any number of creatures you control." The ability does not target
// (the wording has no "target"), so the controller chooses the division as it resolves. Pins CR 608.2d (an effect that divides among any number of untargeted objects: the
// player chooses the amount and the division, each chosen object receiving at least one), CR 608.2h and 113.7a (the number is the Hydra's counters as it last existed on the
// battlefield), CR 603.5 ("you may"), CR 122.6 (counters put on an object, a replacement effect applies to each object's share) and CR 603.10a (a dies trigger looks back in
// time), on two, three and four seats.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function importedWith(name: string, text?: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const [face] = card.faces;
  if (face === undefined) throw new Error(`${name} has no face`);
  return importCard(
    fromGoldenCard(text === undefined ? card : { ...card, faces: [{ ...face, oracleText: text }] }),
    undefined,
    NO_OVERRIDES,
  );
}

function real(name: string): CardDefinition {
  const imported = importedWith(name);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const HYDRA = real('Vastwood Hydra');
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const SHIELD = parsed(
  'SYNTHETIC Counter Shield',
  'Enchantment',
  'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.',
  { manaCost: '{1}{G}' },
);
const KILL = parsed('SYNTHETIC Kill', 'Instant', 'Destroy target creature.', { manaCost: '{B}' });
const FILLER = Array.from({ length: 10 }, () => 'Forest');

/** Seat 0 has the Hydra with `counters` +1/+1 counters, two bears and a Swamp for the removal spell; every other seat has a bear. */
const table = (seats: 2 | 3 | 4, counters: number, extra: readonly CardDefinition[] = []) => {
  let b = scenario({ seats })
    .define(HYDRA)
    .define(BEAR)
    .define(KILL)
    .define(SHIELD)
    .seat(0)
    .battlefield(HYDRA.name, { label: 'hydra', counters: { '+1/+1': counters } })
    .battlefield(BEAR.name, { label: 'a' })
    .battlefield(BEAR.name, { label: 'b' })
    .battlefield('Swamp')
    .hand(KILL.name)
    .library(...FILLER);
  for (const card of extra) b = b.battlefield(card.name);
  b = b
    .seat(1)
    .battlefield(BEAR.name, { label: 'theirs' })
    .library(...FILLER);
  if (seats >= 3)
    b = b
      .seat(2)
      .battlefield(BEAR.name, { label: 'third' })
      .library(...FILLER);
  if (seats === 4) b = b.seat(3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
};

describe('Vastwood Hydra: the card reads and the trigger has the engine shape', () => {
  test('the whole card is supported and the death trigger distributes among the creatures its controller controls', () => {
    expect(validateCard(HYDRA)).toEqual([]);
    const dies = HYDRA.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(dies).toEqual({
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      optional: true,
      effect: {
        kind: 'distributeCountersAmong',
        counter: '+1/+1',
        count: { kind: 'countersOn', of: { kind: 'this' }, counter: '+1/+1' },
        among: {
          kind: 'each',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
        },
      },
    });
    // No target: the division is chosen as the ability resolves (CR 608.2d), not announced as it is put on the stack (CR 601.2d).
    expect(dies).not.toHaveProperty('targets');
  });
});

describe('Vastwood Hydra: dying with counters (CR 608.2d, 608.2h)', () => {
  test.each([2, 3, 4] as const)(
    '%i seats: three counters go as 2 and 1 on two creatures, one chosen at a time, the Hydra’s own seat only',
    (seats) => {
      const g = table(seats, 3);
      g.act(0).cast(KILL.name, { targets: ['hydra'], pay: true });
      g.passAll();
      g.expect.zone(HYDRA.name, 'graveyard', { seat: 0 });
      g.expect.pending('confirmOptional', 0);
      g.act(0).accept();
      // Only creatures the controller controls are offered: the Hydra is in the graveyard, the opponents' bears are not theirs to get counters.
      const asked = g.state.pending;
      expect(asked?.kind).toBe('choosePermanent');
      if (asked?.kind !== 'choosePermanent') return;
      expect(asked.purpose).toBe('distributeCounters');
      expect(asked.min).toBe(1);
      expect(asked.max).toBe(1);
      expect(asked.legal).toHaveLength(2);
      g.act(0).choosePermanents('a');
      g.act(0).choosePermanents('a');
      g.act(0).choosePermanents('b');
      g.expect.counters('a', { '+1/+1': 2 });
      g.expect.counters('b', { '+1/+1': 1 });
      g.expect.counters('theirs', {});
      g.expect.invariants();
    },
  );

  test('all the counters may go on one creature; a creature given none stays as it is', () => {
    const g = table(2, 2);
    g.act(0).cast(KILL.name, { targets: ['hydra'], pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents('b');
    g.act(0).choosePermanents('b');
    g.expect.counters('a', {});
    g.expect.counters('b', { '+1/+1': 2 });
    g.expect.pending('priority', 0);
  });

  test('"you may": declining puts no counter on anything', () => {
    const g = table(2, 3);
    g.act(0).cast(KILL.name, { targets: ['hydra'], pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.counters('a', {});
    g.expect.counters('b', {});
    g.expect.pending('priority', 0);
  });

  test('the number is the counters it had as it last existed: -1/-1 counters that killed it do not lower it (CR 113.7a, 608.2h)', () => {
    // Two +1/+1 and three -1/-1 counters: toughness -1, so it dies as a state-based action, and two counters are still distributed.
    const g = scenario()
      .define(HYDRA)
      .define(BEAR)
      .seat(0)
      .battlefield(HYDRA.name, { label: 'hydra', counters: { '+1/+1': 2, '-1/-1': 3 } })
      .battlefield(BEAR.name, { label: 'a' })
      .battlefield(BEAR.name, { label: 'b' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.passAll();
    g.expect.zone(HYDRA.name, 'graveyard', { seat: 0 });
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).choosePermanents('a');
    g.act(0).choosePermanents('b');
    g.expect.counters('a', { '+1/+1': 1 });
    g.expect.counters('b', { '+1/+1': 1 });
  });

  test('with one creature to receive them, nothing is asked: they all go on it', () => {
    const g = scenario()
      .define(HYDRA)
      .define(BEAR)
      .define(KILL)
      .seat(0)
      .battlefield(HYDRA.name, { label: 'hydra', counters: { '+1/+1': 4 } })
      .battlefield(BEAR.name, { label: 'a' })
      .battlefield('Swamp')
      .hand(KILL.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(KILL.name, { targets: ['hydra'], pay: true });
    g.passAll();
    g.act(0).accept();
    g.expect.counters('a', { '+1/+1': 4 });
    g.expect.pending('priority', 0);
  });

  test('no creature left to receive them, or no counters: nothing happens', () => {
    const none = scenario()
      .define(HYDRA)
      .define(KILL)
      .seat(0)
      .battlefield(HYDRA.name, { label: 'hydra', counters: { '+1/+1': 2 } })
      .battlefield('Swamp')
      .hand(KILL.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    none.act(0).cast(KILL.name, { targets: ['hydra'], pay: true });
    none.passAll();
    none.expect.zone(HYDRA.name, 'graveyard', { seat: 0 });
    none.act(0).accept();
    none.expect.pending('priority', 0);

    const empty = table(2, 0);
    empty.act(0).cast(KILL.name, { targets: ['hydra'], pay: true });
    empty.passAll();
    empty.expect.zone(HYDRA.name, 'graveyard', { seat: 0 });
    empty.act(0).accept();
    empty.expect.counters('a', {});
    empty.expect.pending('priority', 0);
  });

  test('a creature of an opponent that gets the Hydra gets nothing: the creatures are the ones its controller controls now (CR 608.2d, 109.4)', () => {
    // The Hydra is controlled by seat 1; the counters go on seat 1's creatures, never seat 0's.
    const g = scenario({ seats: 3 })
      .define(HYDRA)
      .define(BEAR)
      .define(KILL)
      .seat(0)
      .battlefield(BEAR.name, { label: 'mine' })
      .battlefield('Swamp')
      .hand(KILL.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(HYDRA.name, { label: 'hydra', counters: { '+1/+1': 2 } })
      .battlefield(BEAR.name, { label: 'theirs' })
      .battlefield(BEAR.name, { label: 'theirs2' })
      .library(...FILLER)
      .seat(2)
      .battlefield(BEAR.name, { label: 'third' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(KILL.name, { targets: ['hydra'], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    const asked = g.state.pending;
    expect(asked?.kind === 'choosePermanent' ? asked.seat : -1).toBe(1);
    g.act(1).choosePermanents('theirs');
    g.act(1).choosePermanents('theirs2');
    g.expect.counters('theirs', { '+1/+1': 1 });
    g.expect.counters('theirs2', { '+1/+1': 1 });
    g.expect.counters('mine', {});
    g.expect.counters('third', {});
  });

  test('a replacement effect of counters applies to each creature’s share, once, not to each counter (CR 614.1a, 122.6)', () => {
    // "that many plus one": a share of 2 on one creature becomes 3, and a share of 1 on another becomes 2: 5 in all, not 3 plus one for each counter.
    const g = table(2, 3, [SHIELD]);
    g.act(0).cast(KILL.name, { targets: ['hydra'], pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents('a');
    g.act(0).choosePermanents('a');
    g.act(0).choosePermanents('b');
    g.expect.counters('a', { '+1/+1': 3 });
    g.expect.counters('b', { '+1/+1': 2 });
  });
});

describe('the wording of the rule', () => {
  test('a fixed number is read too, and "target" or an X is not', () => {
    const fixed = importedWith(
      'Vastwood Hydra',
      'When this creature dies, distribute three +1/+1 counters among any number of creatures you control.',
    );
    expect(fixed.support.status).toBe('supported');
    const targeted = importedWith(
      'Vastwood Hydra',
      'When this creature dies, you may distribute a number of +1/+1 counters equal to the number of +1/+1 counters on this creature among any number of target creatures you control.',
    );
    expect(targeted.support.status).toBe('unsupported');
  });

  test('with no controller said, any creature may get them: the group has no controller (CR 608.2d)', () => {
    const anyone = importedWith(
      'Vastwood Hydra',
      'When this creature dies, distribute three +1/+1 counters among any number of creatures.',
    );
    expect(anyone.support.status).toBe('supported');
    const dies = anyone.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(dies).toMatchObject({
      effect: {
        kind: 'distributeCountersAmong',
        count: 3,
        among: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    });
    expect(JSON.stringify(dies)).not.toContain('controller');
  });
});
