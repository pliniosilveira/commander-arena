// Emissary of Grudges: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is played through
// applyAction with three and four seats. "As this creature enters, secretly choose an opponent. Reveal the player you chose: Choose new targets for target spell or ability if it's
// controlled by the chosen player and if it targets you or a permanent you control. Activate only once."
// Pins: CR 115.7 and 115.7d (new targets, any may be left, all must be legal), 115.1 (the target is any spell or ability; "targets you or a permanent you control" is read on resolution),
// 608.2b (the check is made as the ability resolves), 701.20a (reveal), 602.2b (the cost is paid as the ability is activated), 400.7 (a new object after it leaves), 113.7a. The Scryfall
// rulings of the card decide the tests that name them.
import { readFileSync } from 'node:fs';
import { type CardDefinition, type GameEvent, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const EMISSARY = real('Emissary of Grudges');
const NAME = EMISSARY.name;
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Island');
const PAIR = parsed(
  'Test Pair',
  'Instant',
  '~ deals 1 damage to target player and 1 damage to target creature.',
  { manaCost: '{R}', colors: ['R'] },
);
const PINGER = parsed('Test Pinger', 'Creature — Wizard', '{T}: ~ deals 1 damage to any target.', {
  manaCost: '{R}',
  colors: ['R'],
  power: '1',
  toughness: '1',
});
const BOUNCE = parsed('Test Bounce', 'Instant', "Return target creature to its owner's hand.", {
  manaCost: '{U}',
  colors: ['U'],
});

type Seats = 3 | 4;
type Game = ScenarioGame;

/**
 * Seat 0 holds `hand` and twelve Mountains. Every other seat holds `Lightning Bolt` and `Test Pair`, a Mountain and a Grizzly Bears labelled `b<seat>`; seat 0 also has one labelled `mine`. Seat 1
 * also has a Test Pinger labelled `pinger`. It is seat 0's precombat main phase. `onBattlefield` puts more permanents of seat 0 there (they made no choice).
 */
function table(
  seats: Seats,
  hand: readonly string[] = [NAME],
  options: { onBattlefield?: readonly string[] } = {},
): Game {
  let b = scenario({ seats }).define(EMISSARY).define(PAIR).define(PINGER).define(BOUNCE);
  for (let seat = 0; seat < seats; seat += 1) b = b.seat(seat).library(...FILLER);
  b = b
    .seat(0)
    .hand(...hand)
    .battlefield('Mountain', { count: 12 })
    .battlefield('Island')
    .battlefield(BEARS, { label: 'mine' });
  for (const name of options.onBattlefield ?? []) b = b.seat(0).battlefield(name);
  for (let seat = 1; seat < seats; seat += 1) {
    b = b
      .seat(seat)
      .hand(BOLT, PAIR.name)
      .battlefield('Mountain', { count: 2 })
      .battlefield(BEARS, { label: `b${seat}` });
  }
  b = b.seat(1).battlefield(PINGER.name, { label: 'pinger' });
  return b.at('precombatMain', { active: 0, turn: seats + 1 }).build();
}

/** Seat 0 casts the Emissary; the entering choice asks which opponent, and `choice` answers. Returns the permanent's id. */
function enter(g: Game, choice: number): string {
  g.act(0).cast({ name: NAME, zone: 'hand', seat: 0, nth: 0 }, { pay: true });
  g.passAll();
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'secretOpponent') throw new Error('not asked');
  expect(d.options).toEqual(Array.from({ length: seatsOf(g) - 1 }, (_, i) => `seat:${i + 1}`));
  expect(d.seat).toBe(0);
  g.act(0).chooseOption(`seat:${choice}`);
  const ids = g.find({ name: NAME, zone: 'battlefield', seat: 0 }).map((o) => o.id);
  const id = ids[ids.length - 1];
  if (id === undefined) throw new Error('no Emissary');
  return id;
}

const seatsOf = (g: Game): number => g.state.seats.length;

/** Passes priority until `seat` holds it. */
function give(g: Game, seat: number): void {
  while (g.deciding !== seat) g.pass();
}

/** `seat` casts `spell` at `targets` while seat 0 holds priority; every seat then passes until seat 0 has it again with the spell still on the stack. */
function castAtMe(
  g: Game,
  seat: number,
  spell: string,
  targets: readonly (string | { player: number })[],
): void {
  give(g, seat);
  g.act(seat).cast(spell, { targets, pay: true });
  give(g, 0);
}

const secretOf = (g: Game, viewer: number, id: string) =>
  g.view(viewer).battlefield.find((o) => o.id === id)?.secretChoice;

const reveal = (g: Game, id: string, spell: string) => {
  give(g, 0);
  return g.act(0).activate(id, { targets: [g.id({ name: spell, zone: 'stack' })], pay: true });
};

/** The engine refuses the activation for `seat`, for this reason and not for another one. */
function refused(g: Game, seat: number, id: string, why: string) {
  give(g, seat);
  const tried = g.act(seat).try.activate(id);
  expect(tried.ok).toBe(false);
  if (!tried.ok) expect(tried.error).toContain(why);
}

/** The decision for new targets that the ability asks seat 0, for the spell with this name. */
function retargeting(g: Game, spell: string) {
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  expect(d.seat).toBe(0);
  expect(d.subject).toBe(g.id({ name: spell, zone: 'stack' }));
  return d;
}

describe('the card is valid and reads whole', () => {
  test('validateCard finds nothing', () => {
    expect(validateCard(EMISSARY)).toEqual([]);
  });
});

describe.each([3, 4] as const)('Emissary of Grudges, %s seats', (seats) => {
  test('a spell of the chosen player aimed at you can be given new targets (CR 115.7d), and the choice is shown by the reveal', () => {
    const g = table(seats);
    const id = enter(g, 1);
    expect(secretOf(g, 0, id)).toEqual({ player: 1, revealed: false });
    castAtMe(g, 1, BOLT, [{ player: 0 }]);
    const mark = g.mark();
    reveal(g, id, BOLT);
    for (let seat = 0; seat < seats; seat += 1) {
      expect(secretOf(g, seat, id)).toEqual({ player: 1, revealed: true });
    }
    g.passAll();
    retargeting(g, BOLT);
    g.act(0).chooseTargets({ player: 2 });
    expect(g.eventsSince(mark).some((e: GameEvent) => e.kind === 'playerRevealed')).toBe(true);
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(2, 37);
    g.expect.invariants();
  });

  test('a spell aimed at a permanent you control counts too, and the new targets may be the same ones (CR 115.7d)', () => {
    const g = table(seats);
    const id = enter(g, 1);
    castAtMe(g, 1, BOLT, ['mine']);
    reveal(g, id, BOLT);
    g.passAll();
    retargeting(g, BOLT);
    g.act(0).chooseTargets('b1');
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a spell of another opponent is not given new targets: the controller is read as the ability resolves', () => {
    const g = table(seats);
    const id = enter(g, 1);
    castAtMe(g, 2, BOLT, [{ player: 0 }]);
    reveal(g, id, BOLT);
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('targets');
    g.expect.life(0, 37);
    // The choice was revealed all the same and the ability is used up.
    expect(secretOf(g, 2, id)).toEqual({ player: 1, revealed: true });
    refused(g, 0, id, 'already activated');
    g.expect.invariants();
  });

  test('a spell of the chosen player that does not aim at you or your permanents is a legal target but is left alone', () => {
    const g = table(seats);
    const id = enter(g, 1);
    castAtMe(g, 1, BOLT, [{ player: 2 }]);
    reveal(g, id, BOLT);
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('targets');
    g.expect.life(2, 37);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('with several targets only one of which is yours, all of them can be changed (ruling 2018-07-13)', () => {
    const g = table(seats);
    const id = enter(g, 1);
    // One target is a player that is not you and one is your creature.
    castAtMe(g, 1, PAIR.name, [{ player: 2 }, 'mine']);
    reveal(g, id, PAIR.name);
    g.passAll();
    const d = retargeting(g, PAIR.name);
    expect(d.specs).toHaveLength(2);
    g.act(0).chooseTargets({ player: 1 }, 'b2');
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 40);
    g.expect.life(0, 40);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('an ability of the chosen player counts as well as a spell (CR 115.1)', () => {
    const g = table(seats);
    const id = enter(g, 1);
    give(g, 1);
    g.act(1).activate('pinger', { targets: [{ player: 0 }], pay: true });
    give(g, 0);
    give(g, 0);
    const ability = g.state.stack[g.state.stack.length - 1];
    if (ability === undefined) throw new Error('nothing on the stack');
    g.act(0).activate(id, { targets: [ability], pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('targets');
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 39);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('activate only once: after it resolves it cannot be activated again', () => {
    const g = table(seats);
    const id = enter(g, 1);
    castAtMe(g, 1, BOLT, [{ player: 0 }]);
    reveal(g, id, BOLT);
    g.passAll();
    g.act(0).chooseTargets({ player: 0 });
    refused(g, 0, id, 'already activated');
  });

  test('it can only be activated while a spell or ability is on the stack to aim at', () => {
    const g = table(seats);
    const id = enter(g, 1);
    refused(g, 0, id, 'no legal targets');
  });

  test('the Emissary leaves and returns: a new object, a new choice and a new use (ruling 2018-07-13)', () => {
    const g = table(seats, [NAME, BOUNCE.name]);
    const first = enter(g, 1);
    castAtMe(g, 1, BOLT, [{ player: 0 }]);
    reveal(g, first, BOLT);
    g.passAll();
    g.act(0).chooseTargets({ player: 0 });
    g.passAll();
    g.expect.life(0, 37);
    g.act(0).cast(BOUNCE.name, { targets: [first], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'hand', { seat: 0 });
    const second = enter(g, 2);
    expect(second).not.toBe(first);
    expect(secretOf(g, 0, second)).toEqual({ player: 2, revealed: false });
    castAtMe(g, 2, BOLT, [{ player: 0 }]);
    reveal(g, second, BOLT);
    g.passAll();
    retargeting(g, BOLT);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.invariants();
  });

  test('two Emissaries keep their own choice: each one retargets only the spells of the player it chose (ruling 2018-07-13)', () => {
    const g = table(seats, [NAME, NAME]);
    const a = enter(g, 1);
    const b = enter(g, 2);
    expect(secretOf(g, 0, a)?.player).toBe(1);
    expect(secretOf(g, 0, b)?.player).toBe(2);
    castAtMe(g, 1, BOLT, [{ player: 0 }]);
    // The second chose seat 2: revealing it does nothing to a spell of seat 1.
    reveal(g, b, BOLT);
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('targets');
    g.expect.life(0, 37);
    g.expect.invariants();
  });

  test('an Emissary that made no choice (it did not enter by its own text) cannot pay the cost (ruling 2018-07-13)', () => {
    const g = table(seats, [], { onBattlefield: [NAME] });
    castAtMe(g, 1, BOLT, [{ player: 0 }]);
    refused(g, 0, NAME, 'you did not choose a player for it');
  });
});

describe('the grammar reads the real Oracle text whole', () => {
  test('a secret choice, a cost that reveals it, a check made on resolution and a use only once', () => {
    const activated = EMISSARY.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(activated).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'revealChosenPlayer' }],
      exhaust: true,
      targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'stack' } } }],
      effect: {
        kind: 'conditional',
        condition: {
          kind: 'objectMatches',
          of: { kind: 'target', id: 't1' },
          filter: {
            controller: 'chosenPlayer',
            anyOf: [
              { targetsPlayer: 'you' },
              { targetsObject: { zone: 'battlefield', controller: 'you' } },
            ],
          },
        },
        effect: { kind: 'chooseNewTargets', spell: { kind: 'target', id: 't1' } },
      },
    });
  });
});
