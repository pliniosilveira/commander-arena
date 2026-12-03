// Explorers of the Deep deck (issue 136), group B, counters and amounts: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar with no override, is defined in an
// engine scenario and is played through applyAction, with 2, 3 and 4 seats where an opponent is named.
// Pins (numbers as the code and docs already cite them; the CR text was not available here, so they are unchecked against it): CR 122.1 (counters).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const ELVES = 'Llanowar Elves';

describe('Wave Goodbye', () => {
  const wave = real('Wave Goodbye');
  test('the card is valid and filters on "no +1/+1 counter"', () => {
    expect(validateCard(wave)).toEqual([]);
    expect(JSON.stringify(wave.faces[0])).toContain('"noCounter":"+1/+1"');
  });

  for (const seats of [2, 3, 4] as const) {
    test(`it returns every creature without a +1/+1 counter, whoever controls it (${seats} seats)`, () => {
      const b = scenario({ seats }).define(wave);
      b.seat(0)
        .hand(wave.name)
        .battlefield('Island', 'Island', 'Island', 'Island')
        .battlefield(BEARS, { label: 'mine' })
        .battlefield(ELVES, { counters: { '+1/+1': 1 }, label: 'grown' })
        .battlefield(ANGEL, { counters: { stun: 1 }, label: 'stunned' });
      b.seat(0).library(...FILLER);
      for (let s = 1; s < seats; s++) {
        b.seat(s as 1 | 2 | 3)
          .battlefield(BEARS, { label: `theirs${s}` })
          .battlefield(ELVES, { counters: { '+1/+1': 2 }, label: `grown${s}` })
          .library(...FILLER);
      }
      const g = b.build();
      g.act(0).cast(wave.name, { pay: true });
      g.passAll();
      // The creatures with no +1/+1 counter went back to their owners' hands: the Bears of every seat, and the Angel (a stun counter is no +1/+1 counter).
      g.expect.handSize(0, 2);
      for (let s = 1; s < seats; s++) g.expect.handSize(s, 1);
      // The Elves with a +1/+1 counter stay: no hand holds one (the sizes above are exact).
      g.expect.invariants();
    });
  }
});

describe('Sage of Fables: "{2}, Remove a +1/+1 counter from a creature you control: Draw a card." (CR 118.3, 122.1, 602.2)', () => {
  const sage = real('Sage of Fables');
  const board = (sageCounters: number, bearsCounters: number) =>
    scenario()
      .define(sage)
      .seat(0)
      .library(...FILLER)
      .battlefield(sage.name, sageCounters === 0 ? {} : { counters: { '+1/+1': sageCounters } })
      .battlefield(BEARS, bearsCounters === 0 ? {} : { counters: { '+1/+1': bearsCounters } })
      .battlefield('Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(sage)).toEqual([]);
  });

  test('a counter on another creature pays it: the player chooses the creature, and a card is drawn', () => {
    const g = board(1, 1);
    g.act(0).activate(sage.name, { pay: true });
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected a choice');
    expect([d.purpose, d.forCost, d.min, d.max]).toEqual(['removeCountersCost', true, 1, 1]);
    g.act(0).choosePermanents(BEARS);
    g.expect.counters(BEARS, {});
    g.expect.counters(sage.name, { '+1/+1': 1 });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('with one creature that has a counter nothing is asked, and only one counter comes off', () => {
    const g = board(0, 2);
    g.act(0).activate(sage.name, { pay: true });
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('with no +1/+1 counter on a creature you control the ability is not offered', () => {
    const g = board(0, 0);
    expect(g.act(0).try.activate(sage.name).ok).toBe(false);
  });
});

describe('Branching Evolution: twice that many +1/+1 counters on a creature you control (CR 614.1a, 122.6, 614.5, 616.1)', () => {
  const evolution = real('Branching Evolution');
  const SCALES = 'SYNTHETIC Counter Booster';
  const GROW = 'SYNTHETIC Grow Twice';
  const HATCH = 'SYNTHETIC Hatchling';
  const booster = parsed(
    SCALES,
    'Enchantment',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.',
  );
  const grow = parsed(GROW, 'Instant', 'Put two +1/+1 counters on target creature.', {
    manaCost: '{G}',
  });
  const hatch = parsed(HATCH, 'Creature — Beast', '~ enters with three +1/+1 counters on it.', {
    manaCost: '{G}',
    power: '0',
    toughness: '0',
  });

  const table = (seats: 2 | 3 | 4, mine: readonly string[]) => {
    const b = scenario({ seats }).define(evolution).define(booster).define(grow).define(hatch);
    b.seat(0)
      .hand(GROW, HATCH)
      .battlefield('Forest', 'Forest', ...mine)
      .battlefield(BEARS, { label: 'mine' })
      .library(...FILLER);
    for (let s = 1; s < seats; s++) {
      b.seat(s as 1 | 2 | 3)
        .battlefield(ELVES, { label: `theirs${s}` })
        .library(...FILLER);
    }
    return b.build();
  };

  test('the card is valid and says what the engine runs', () => {
    expect(validateCard(evolution)).toEqual([]);
    expect(evolution.faces[0]?.abilities).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'countersDouble',
          what: { types: ['creature'], controller: 'you' },
          counter: '+1/+1',
        },
      },
    ]);
  });

  for (const seats of [2, 3, 4] as const) {
    test(`two counters put on a creature you control become four; a creature an opponent controls gets two (${seats} seats)`, () => {
      const g = table(seats, [evolution.name]);
      g.act(0).cast(GROW, { targets: ['mine'], pay: true });
      g.passAll();
      g.expect.counters('mine', { '+1/+1': 4 });
      g.expect.invariants();
    });
  }

  test("a creature of another player gets only what the spell puts, even when the doubler's controller casts it", () => {
    const g = table(3, [evolution.name]);
    g.act(0).cast(GROW, { targets: ['theirs1'], pay: true });
    g.passAll();
    g.expect.counters('theirs1', { '+1/+1': 2 });
  });

  test('a creature that enters with counters enters with twice as many', () => {
    const g = table(2, [evolution.name]);
    g.act(0).cast(HATCH, { pay: true });
    g.passAll();
    g.expect.counters(HATCH, { '+1/+1': 6 });
  });

  test('two of them make four times as many (CR 614.5: each applies once)', () => {
    const g = table(2, [evolution.name, evolution.name]);
    g.act(0).cast(GROW, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 8 });
  });

  test('with an effect that adds one, the addition is applied before the doubling: (2 + 1) x 2', () => {
    const g = table(2, [evolution.name, SCALES]);
    g.act(0).cast(GROW, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 6 });
  });

  test('without it nothing changes', () => {
    const g = table(2, []);
    g.act(0).cast(GROW, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 2 });
  });
});

describe('Ruinous Intrusion: X is the mana value of the permanent exiled this way (CR 202.3, 608.2c, 608.2h)', () => {
  const intrusion = real('Ruinous Intrusion');
  const RELIC = 'SYNTHETIC Three Relic'; // artifact, mana value 3
  const SHRINE = 'SYNTHETIC Five Shrine'; // enchantment, mana value 5
  const relic = parsed(RELIC, 'Artifact', '{T}: Add {C}.', { manaCost: '{3}' });
  const shrine = parsed(SHRINE, 'Enchantment', 'Flying', { manaCost: '{3}{W}{W}' });

  const table = (seats: 2 | 3 | 4) => {
    const b = scenario({ seats }).define(intrusion).define(relic).define(shrine);
    b.seat(0)
      .hand(intrusion.name)
      .battlefield('Forest', 'Plains', 'Plains', 'Plains')
      .battlefield(BEARS, { label: 'mine' })
      .battlefield(RELIC)
      .library(...FILLER);
    for (let s = 1; s < seats; s++) {
      b.seat(s as 1 | 2 | 3)
        .battlefield(SHRINE)
        .battlefield(ELVES)
        .library(...FILLER);
    }
    return b.build();
  };

  test('the card is valid and counts the target it exiles', () => {
    expect(validateCard(intrusion)).toEqual([]);
    expect(JSON.stringify(intrusion.faces[0])).toContain(
      '"count":{"kind":"manaValueOf","of":{"kind":"target","id":"t1"}}',
    );
  });

  for (const seats of [2, 3, 4] as const) {
    test(`it exiles an artifact of its controller and puts that many counters on its creature (${seats} seats)`, () => {
      const g = table(seats);
      g.act(0).cast(intrusion.name, { targets: [RELIC, 'mine'], pay: true });
      g.passAll();
      g.expect.zone(RELIC, 'exile');
      g.expect.counters('mine', { '+1/+1': 3 });
      g.expect.invariants();
    });

    test(`an enchantment an opponent controls: its mana value, read as it last was (${seats} seats)`, () => {
      const g = table(seats);
      g.act(0).cast(intrusion.name, {
        targets: [{ name: SHRINE, seat: seats - 1 }, 'mine'],
        pay: true,
      });
      g.passAll();
      g.expect.zone(SHRINE, 'exile', { seat: seats - 1 });
      g.expect.counters('mine', { '+1/+1': 5 });
    });
  }
});
