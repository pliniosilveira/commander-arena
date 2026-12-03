// Dungeons of Death deck (issue 184), dice group: Arcane Endeavor, Grave Endeavor, Clay Golem and Revivify read from their real Oracle text and run by the engine, at two and three seats.
// Pins (rule numbers the repository's comments already use; the CR text was not available in this session, so none was looked up): CR 706.1 and 706.2 (each die is one draw of the
// seeded generator; "the result" is the result after a modification), CR 706.3 (two dice, one result chosen as the spell resolves; the other result is read too), CR 602.2b (a die rolled
// as a cost is rolled as the ability is activated), CR 701.37 (monstrosity), CR 122.6 and 614.1c (a permanent that enters with counters), CR 700.4 (put into a graveyard from the
// battlefield this turn), CR 608.2g (cast without paying its mana cost), CR 608.2h (the amounts are read as the instruction runs).
import { type CardDefinition, nextInt } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const ARCANE = real('Arcane Endeavor');
const GRAVE = real('Grave Endeavor');
const GOLEM = real('Clay Golem');
const REVIVIFY = real('Revivify');
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

type Rolled = Extract<ScenarioGame['events'][number], { kind: 'dieRolled' }>;
const rolls = (g: ScenarioGame): Rolled[] =>
  g.events.filter((e): e is Rolled => e.kind === 'dieRolled');

/** The results of `count` dice of `sides` sides the generator gives as it stands, in the order they are rolled. */
function upcoming(g: ScenarioGame, sides: number, count: number): number[] {
  let rng = g.state.rng;
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const [value, next] = nextInt(rng, sides);
    out.push(value + 1);
    rng = next;
  }
  return out;
}

/** Answers the choice of the result with the option that starts with the words given. */
function choose(g: ScenarioGame, words: string): void {
  const pending = g.state.pending;
  if (pending?.kind !== 'chooseOption') throw new Error(`no result to choose: ${pending?.kind}`);
  const option = pending.options.find((o) => o.startsWith(words));
  if (option === undefined) throw new Error(`no option starts with ${words}`);
  g.act(0).chooseOption(option);
}

function base(cards: readonly CardDefinition[], seed: number, seats: 2 | 3 = 2) {
  let b = scenario({ seats }).seed(seed);
  for (const card of cards) b = b.define(card);
  return b;
}

describe('Arcane Endeavor', () => {
  const game = (seed: number) => {
    const b = base([ARCANE], seed);
    b.seat(0)
      .library(...Array.from({ length: 10 }, () => 'Island'))
      .hand(ARCANE.name, 'Lightning Bolt', 'Murder')
      .battlefield('Island', { count: 7 });
    // A creature for Murder to target, so that only its mana value decides whether it is offered.
    b.seat(1)
      .library(...Array.from({ length: 5 }, () => 'Plains'))
      .battlefield('Grizzly Bears')
      .life(20);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('draws as many cards as the result chosen, then offers the instants and sorceries of mana value at most the other result (CR 706.3, 608.2g)', () => {
    let murderOffered = false;
    let murderRefused = false;
    for (const seed of SEEDS) {
      for (const pick of ['Choose the higher result', 'Choose the lower result']) {
        const g = game(seed);
        const [a, b] = upcoming(g, 8, 2) as [number, number];
        g.act(0).cast(ARCANE.name, { pay: true });
        g.passAll();
        expect(rolls(g)).toMatchObject([
          { sides: 8, result: a },
          { sides: 8, result: b },
        ]);
        choose(g, pick);
        const chosen = pick.includes('higher') ? Math.max(a, b) : Math.min(a, b);
        const other = pick.includes('higher') ? Math.min(a, b) : Math.max(a, b);
        g.expect.zone('Island', 'hand', { seat: 0, count: chosen });
        const d = g.state.pending;
        if (d?.kind !== 'chooseCards') throw new Error(`expected the free cast, got ${d?.kind}`);
        expect(d.purpose).toBe('cast');
        // Lightning Bolt (mana value 1) is always within the limit; Murder (3) only when the other result is 3 or more; an Island is never a spell.
        const expected = [g.id('Lightning Bolt'), ...(other >= 3 ? [g.id('Murder')] : [])];
        expect([...d.legal].sort()).toEqual(expected.sort());
        if (other >= 3) murderOffered = true;
        else murderRefused = true;
      }
    }
    expect(murderOffered && murderRefused).toBe(true);
  });

  test('the spell chosen is cast without paying its mana cost (CR 608.2g)', () => {
    const g = game(1);
    g.act(0).cast(ARCANE.name, { pay: true });
    g.passAll();
    choose(g, 'Choose the higher result');
    g.act(0).chooseCards('Lightning Bolt');
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 17);
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
  });
});

describe('Grave Endeavor', () => {
  const game = (seed: number, seats: 2 | 3 = 2) => {
    const b = base([GRAVE], seed, seats);
    b.seat(0)
      .library(...Array.from({ length: 5 }, () => 'Swamp'))
      .hand(GRAVE.name)
      .battlefield('Swamp', { count: 7 })
      .graveyard('Grizzly Bears')
      .life(20);
    b.seat(1)
      .library(...Array.from({ length: 5 }, () => 'Plains'))
      .life(20);
    if (seats === 3) {
      b.seat(2)
        .library(...Array.from({ length: 5 }, () => 'Plains'))
        .life(20);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  const resolve = (g: ScenarioGame, pick: string) => {
    g.act(0).cast(GRAVE.name, { pay: true });
    g.passAll();
    choose(g, pick);
    // The creature card is chosen as the spell resolves (CR 608.2d), when the engine asks.
    if (g.state.pending?.kind === 'choosePermanent') {
      g.act(0).choosePermanents({ name: 'Grizzly Bears', zone: 'graveyard', seat: 0 });
    } else if (g.state.pending?.kind === 'chooseCards') {
      g.act(0).chooseCards('Grizzly Bears');
    }
  };

  test('the creature enters with as many +1/+1 counters as the result chosen; each opponent loses the other result and you gain it (CR 122.6, 706.3)', () => {
    for (const seed of SEEDS) {
      for (const pick of ['Choose the higher result', 'Choose the lower result']) {
        const g = game(seed);
        const [a, b] = upcoming(g, 10, 2) as [number, number];
        resolve(g, pick);
        const chosen = pick.includes('higher') ? Math.max(a, b) : Math.min(a, b);
        const other = pick.includes('higher') ? Math.min(a, b) : Math.max(a, b);
        g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
        g.expect.pt('Grizzly Bears', 2 + chosen, 2 + chosen);
        g.expect.life(1, 20 - other);
        g.expect.life(0, 20 + other);
      }
    }
  });

  test('the counters are put on as the creature enters, not by an instruction after it (CR 122.6, 614.1c)', () => {
    const move = GRAVE.faces[0]?.spell?.effect;
    expect(move).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'rollDie', sides: 10, count: 2 },
        {
          kind: 'moveToZone',
          to: 'battlefield',
          withCountersAmount: { counter: '+1/+1', amount: { kind: 'dieResult' } },
        },
        { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: { kind: 'otherDieResult' } },
        { kind: 'gainLife', player: { kind: 'you' }, amount: { kind: 'otherDieResult' } },
      ],
    });
    const g = game(3);
    resolve(g, 'Choose the higher result');
    g.expect.invariants();
  });

  test('at three seats both opponents lose the other result and you gain it once (CR 102.2)', () => {
    const g = game(5, 3);
    const [a, b] = upcoming(g, 10, 2) as [number, number];
    resolve(g, 'Choose the higher result');
    const other = Math.min(a, b);
    g.expect.life(1, 20 - other);
    g.expect.life(2, 20 - other);
    g.expect.life(0, 20 + other);
  });
});

describe('Clay Golem', () => {
  const game = (seed: number) => {
    const b = base([GOLEM], seed);
    b.seat(0)
      .library(...Array.from({ length: 5 }, () => 'Plains'))
      .battlefield(GOLEM.name)
      .battlefield('Plains', { count: 12 });
    b.seat(1)
      .library(...Array.from({ length: 5 }, () => 'Plains'))
      .battlefield('Grizzly Bears', { label: 'theirs' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('the d8 is rolled as the ability is activated, before it resolves, and the monstrosity is that result (CR 602.2b, 706.2, 701.37)', () => {
    for (const seed of SEEDS) {
      const g = game(seed);
      const [roll] = upcoming(g, 8, 1) as [number];
      g.act(0).activate(GOLEM.name, { pay: true });
      // The roll is part of the cost: it happened before any player could respond.
      expect(rolls(g)).toMatchObject([{ seat: 0, sides: 8, result: roll }]);
      g.passAll();
      g.expect.pt(GOLEM.name, 4 + roll, 4 + roll);
      // Berserk: "When this creature becomes monstrous, destroy target permanent."
      g.act(0).chooseTargets('theirs');
      g.passAll();
      g.expect.noObject('theirs', { zone: 'battlefield' });
    }
  });

  test('activated again once monstrous, it still rolls the die but puts no counters on it (Scryfall ruling, CR 701.37b)', () => {
    const g = game(2);
    const [first, second] = upcoming(g, 8, 2) as [number, number];
    g.act(0).activate(GOLEM.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('theirs');
    g.passAll();
    g.act(0).activate(GOLEM.name, { pay: true });
    expect(rolls(g).map((r) => r.result)).toEqual([first, second]);
    g.passAll();
    g.expect.pt(GOLEM.name, 4 + first, 4 + first);
  });
});

describe('Revivify', () => {
  const game = (seed: number) => {
    const b = base([REVIVIFY], seed);
    b.seat(0)
      .library(...Array.from({ length: 5 }, () => 'Plains'))
      .hand(REVIVIFY.name, 'Murder', 'Murder')
      .battlefield('Plains', { count: 3 })
      .battlefield('Swamp', { count: 6 })
      .battlefield('Grizzly Bears', { label: 'mine' })
      .graveyard('Raging Goblin');
    b.seat(1)
      .library(...Array.from({ length: 5 }, () => 'Plains'))
      .battlefield('Giant Spider', { label: 'theirs' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  /** Kills one creature of each seat this turn, then casts Revivify; returns the natural result of the d20. */
  const play = (g: ScenarioGame): number => {
    g.act(0).cast('Murder[0]', { targets: ['mine'], pay: true });
    g.passAll();
    g.act(0).cast('Murder', { targets: ['theirs'], pay: true });
    g.passAll();
    const [roll] = upcoming(g, 20, 1) as [number];
    g.act(0).cast(REVIVIFY.name, { pay: true });
    g.passAll();
    return roll;
  };

  test('the result is the d20 plus the creature cards of your graveyard that died this turn; 1–14 returns them to your hand, 15+ to the battlefield (CR 706.2, 700.4)', () => {
    let toHand = false;
    let toBattlefield = false;
    for (const seed of Array.from({ length: 30 }, (_, i) => i + 1)) {
      const g = game(seed);
      const roll = play(g);
      // One creature card of seat 0's graveyard died this turn (the Bears); the Goblin was there before, the Spider is in another graveyard.
      expect(rolls(g)).toMatchObject([{ sides: 20, result: roll, modifier: 1 }]);
      if (roll + 1 <= 14) {
        g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
        toHand = true;
      } else {
        g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
        toBattlefield = true;
      }
      g.expect.zone('Raging Goblin', 'graveyard', { seat: 0 });
      g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    }
    expect(toHand && toBattlefield).toBe(true);
  });
});
