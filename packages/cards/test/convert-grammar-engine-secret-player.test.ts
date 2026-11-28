// Stalking Leonin: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction with
// three and four seats. "When this creature enters, secretly choose an opponent. Reveal the player you chose: Exile target creature that's attacking you if it's controlled by the chosen player.
// Activate only once."
// Pins: CR 701.20a (reveal: shown to all players), 602.2b (a cost is paid as the ability is activated), 608.2b (the target is checked again on resolution), 506.3 / 508.1b (attacking you),
// 400.7 (a new object after it leaves), 707.2 (a choice is not copied), 113.7a (an ability exists apart from its source). The Scryfall rulings of the card decide the tests that name them.
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  createRng,
  determinize,
  type GameEvent,
  getView,
  validateCard,
} from '@commander-arena/engine';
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

const LEONIN = real('Stalking Leonin');
const NAME = LEONIN.name;
const BEARS = 'Grizzly Bears';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const FILLER = Array.from({ length: 14 }, () => 'Island');
const BOUNCE = parsed('Test Bounce', 'Instant', "Return target creature to its owner's hand.", {
  manaCost: '{U}',
  colors: ['U'],
});
const STEAL = parsed('Test Steal', 'Instant', 'Gain control of target creature.', {
  manaCost: '{U}',
  colors: ['U'],
});

type Seats = 3 | 4;
type Game = ScenarioGame;

/**
 * Seat 0 holds `hand`, six Plains and two Islands; every other seat has a Grizzly Bears labelled `b<seat>` and two Islands. It is seat 0's precombat main phase. `seat1Hand` is what seat 1 holds,
 * `onBattlefield` more permanents of seat 0 (they did not enter by their own ability, so made no choice).
 */
function table(
  seats: Seats,
  hand: readonly string[] = [NAME],
  options: { seat1Hand?: readonly string[]; onBattlefield?: readonly string[] } = {},
): Game {
  let b = scenario({ seats }).define(LEONIN).define(BOUNCE).define(STEAL);
  for (let seat = 0; seat < seats; seat += 1) b = b.seat(seat).library(...FILLER);
  b = b
    .seat(0)
    .hand(...hand)
    .battlefield('Plains', { count: 6 })
    .battlefield('Island', { count: 2 })
    .battlefield(WALKER, { label: 'walker' });
  for (const name of options.onBattlefield ?? []) b = b.seat(0).battlefield(name);
  for (let seat = 1; seat < seats; seat += 1) {
    b = b.seat(seat).battlefield(BEARS, { label: `b${seat}` }).battlefield('Island', { count: 2 });
  }
  b = b.seat(1).hand(...(options.seat1Hand ?? []));
  return b.at('precombatMain', { active: 0, turn: seats + 1 }).build();
}

/** Seat 0 casts one Leonin from hand; its trigger asks which opponent, and `choice` answers. Returns the events from the cast on and the permanent's id. */
function enter(g: Game, choice: number): { events: readonly GameEvent[]; id: string } {
  const mark = g.mark();
  g.act(0).cast({ name: NAME, zone: 'hand', seat: 0, nth: 0 }, { pay: true });
  g.passAll();
  if (g.state.pending?.kind !== 'chooseOption') g.passAll();
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'playerChoice') throw new Error('not asked');
  expect(d.seat).toBe(0);
  g.act(0).chooseOption(`seat:${choice}`);
  const ids = g.find({ name: NAME, zone: 'battlefield', seat: 0 }).map((o) => o.id);
  const id = ids[ids.length - 1];
  if (id === undefined) throw new Error('no Leonin');
  return { events: g.eventsSince(mark), id };
}

const secretOf = (g: Game, viewer: number, id: string) =>
  g.view(viewer).battlefield.find((o) => o.id === id)?.secretChoice;

/** Seat `seat` attacks with the labelled creatures at the targets; every seat passes until `holder` (seat 0) holds priority in the declare attackers step. */
function attack(
  g: Game,
  seat: number,
  attackers: readonly { attacker: string; target: { player: number } | string }[],
  holder = 0,
): void {
  while (g.state.turn.activeSeat !== seat) g.advanceTo('precombatMain', { turn: 'next' });
  g.advanceTo('declareAttackers', { attack: false });
  g.act(seat).declareAttackers(attackers);
  while (g.deciding !== holder) g.pass();
}

/** Passes priority until `seat` holds it (the step does not end before every player has passed in a row, so seat 0 gets it in the declare attackers step). */
function give(g: Game, seat: number): void {
  while (g.deciding !== seat) g.pass();
}

const reveal = (g: Game, leonin: string, target: string) => {
  give(g, 0);
  return g.act(0).activate(leonin, { targets: [target], pay: true });
};

/** The engine refuses the activation for `seat`, for this reason and not for another one (a seat that is not deciding is refused with another message). */
function refused(g: Game, seat: number, leonin: string, targets: readonly string[], why: string) {
  give(g, seat);
  const tried = g.act(seat).try.activate(leonin, { targets });
  expect(tried.ok).toBe(false);
  if (!tried.ok) expect(tried.error).toContain(why);
}

describe('the card is valid and reads whole', () => {
  test('validateCard finds nothing', () => {
    expect(validateCard(LEONIN)).toEqual([]);
  });
});

describe.each([3, 4] as const)('Stalking Leonin, %s seats', (seats) => {
  test('the choice: only the opponents are offered, and the log says a choice was made, not which (CR 102.2)', () => {
    const g = table(seats);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('not asked');
    expect(d.options).toEqual(Array.from({ length: seats - 1 }, (_, i) => `seat:${i + 1}`));
    g.act(0).chooseOption('seat:2');
    g.passAll();
    const events = g.eventsSince(0);
    expect(events.filter((e) => e.kind === 'secretlyChose')).toHaveLength(1);
    expect(events.filter((e) => e.kind === 'optionChosen' && e.purpose === 'playerChoice')).toEqual(
      [],
    );
    g.expect.invariants();
  });

  test('before the reveal only its controller sees whom it chose (the other seats have no such field)', () => {
    const g = table(seats);
    const { id, events } = enter(g, 2);
    expect(secretOf(g, 0, id)).toEqual({ player: 2, revealed: false });
    for (let seat = 1; seat < seats; seat += 1) {
      expect(secretOf(g, seat, id)).toBeUndefined();
      expect(JSON.stringify(getView(g.state, seat))).not.toContain('secretChoice');
    }
    // No event tells it either.
    expect(events.some((e) => e.kind === 'playerRevealed')).toBe(false);
    g.expect.invariants();
  });

  test('the reveal exiles the attacker of the chosen player, and everyone then sees the choice', () => {
    const g = table(seats);
    const { id } = enter(g, 1);
    attack(g, 1, [{ attacker: 'b1', target: { player: 0 } }]);
    const mark = g.mark();
    reveal(g, id, 'b1');
    // Paid: the choice is public as the ability waits on the stack.
    for (let seat = 0; seat < seats; seat += 1) {
      expect(secretOf(g, seat, id)).toEqual({ player: 1, revealed: true });
    }
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    expect(
      g.eventsSince(mark).filter((e) => e.kind === 'playerRevealed'),
    ).toEqual([{ kind: 'playerRevealed', seat: 0, object: id, player: 1 }]);
    g.expect.invariants();
  });

  test("an attacker of another opponent is a legal target but is not exiled: the controller is checked as the ability resolves (CR 608.2b)", () => {
    const g = table(seats);
    const { id } = enter(g, 1);
    attack(g, 2, [{ attacker: 'b2', target: { player: 0 } }]);
    reveal(g, id, 'b2');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.noObject(BEARS, { zone: 'exile' });
    // The choice was revealed all the same and the ability is used up.
    expect(secretOf(g, 2, id)).toEqual({ player: 1, revealed: true });
    refused(g, 0, id, ['b2'], 'already activated');
    g.expect.invariants();
  });

  test('a creature attacking a planeswalker you control is not attacking you: it is not a legal target (ruling 2017-08-25)', () => {
    const g = table(seats);
    const { id } = enter(g, 1);
    attack(g, 1, [{ attacker: 'b1', target: 'walker' }]);
    refused(g, 0, id, ['b1'], 'no legal targets');
    // Nothing was paid: the choice is still hidden from the others.
    expect(secretOf(g, 1, id)).toBeUndefined();
  });

  test('activate only once: after it resolves the ability cannot be activated again, even against another attacker', () => {
    const g = table(seats);
    const { id } = enter(g, 1);
    attack(g, 1, [{ attacker: 'b1', target: { player: 0 } }]);
    reveal(g, id, 'b1');
    g.passAll();
    refused(g, 0, id, ['b1'], 'already activated');
  });

  test('it can only be activated while a creature is attacking you', () => {
    const g = table(seats);
    const { id } = enter(g, 1);
    refused(g, 0, id, [], 'no legal targets');
  });

  test('the creature leaves and returns: a new object, with a new choice and a new use (ruling 2017-08-25)', () => {
    const g = table(seats, [NAME, BOUNCE.name]);
    const first = enter(g, 1);
    attack(g, 1, [{ attacker: 'b1', target: { player: 0 } }]);
    reveal(g, first.id, 'b1');
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    // Seat 0's next turn: the Leonin goes back to the hand and is cast again.
    while (g.state.turn.activeSeat !== 0) g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).cast(BOUNCE.name, { targets: [first.id], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'hand', { seat: 0 });
    const second = enter(g, 2);
    expect(second.id).not.toBe(first.id);
    // CR 400.7: the first object is gone with its choice, the new one holds the new choice and no use.
    expect(g.state.objects[first.id as keyof typeof g.state.objects]).toBeUndefined();
    expect(secretOf(g, 0, second.id)).toEqual({ player: 2, revealed: false });
    attack(g, 2, [{ attacker: 'b2', target: { player: 0 } }]);
    reveal(g, second.id, 'b2');
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    g.expect.invariants();
  });

  test('two Leonins keep their own choice: each one exiles only the attacker of the player it chose (ruling 2017-08-25)', () => {
    const g = table(seats, [NAME, NAME]);
    const a = enter(g, 1);
    const b = enter(g, 2);
    expect(secretOf(g, 0, a.id)?.player).toBe(1);
    expect(secretOf(g, 0, b.id)?.player).toBe(2);
    attack(g, 1, [{ attacker: 'b1', target: { player: 0 } }]);
    // The second Leonin chose seat 2: revealing it does nothing to a creature of seat 1.
    reveal(g, b.id, 'b1');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    // The first chose seat 1 and has not been used: it exiles the creature.
    expect(secretOf(g, 1, a.id)).toBeUndefined();
    reveal(g, a.id, 'b1');
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.invariants();
  });

  test('control taken: the new controller has no choice of their own, and the old one no longer controls it (ruling 2017-08-25)', () => {
    const g = table(seats, [NAME], { seat1Hand: [STEAL.name] });
    const { id } = enter(g, 1);
    g.pass();
    g.act(1).cast(STEAL.name, { targets: [id], pay: true });
    g.passAll();
    expect(g.view(0).battlefield.find((o) => o.id === id)?.controller).toBe(1);
    attack(g, 2, [{ attacker: 'b2', target: { player: 1 } }], 1);
    refused(g, 1, id, ['b2'], 'you did not choose a player for it');
    // The new controller learns nothing, and the choice is not theirs to reveal.
    expect(secretOf(g, 1, id)).toBeUndefined();
    expect(secretOf(g, 0, id)).toEqual({ player: 1, revealed: false }); // the one who chose still knows it
  });

  test('a Leonin that made no choice (it did not enter by its own ability) cannot pay the cost (ruling 2017-08-25)', () => {
    const g = table(seats, [], { onBattlefield: [NAME] });
    attack(g, 1, [{ attacker: 'b1', target: { player: 0 } }]);
    refused(g, 0, NAME, ['b1'], 'you did not choose a player for it');
  });

  test('what the sample of an agent holds: the choice of another seat is replaced, the chooser and a revealed choice are kept (CR 701.20a)', () => {
    const g = table(seats);
    const { id } = enter(g, 2);
    const opponents = Array.from({ length: seats - 1 }, (_, i) => i + 1);
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const sample = determinize(g.state, 1, createRng(seed));
      const choice = sample.objects[id as keyof typeof sample.objects]?.secretChoice;
      expect(choice?.by).toBe(0);
      expect(opponents).toContain(choice?.player);
      seen.add(choice?.player ?? -1);
      // The chooser's own sample keeps it.
      const own = determinize(g.state, 0, createRng(seed));
      expect(own.objects[id as keyof typeof own.objects]?.secretChoice?.player).toBe(2);
    }
    // The sample does not always hand the real choice over: every opponent comes up.
    expect([...seen].sort()).toEqual(opponents);
    // The state itself is not changed.
    expect(g.object(id).secretChoice?.player).toBe(2);
    // Revealed, it is public and every sample keeps it.
    attack(g, 2, [{ attacker: 'b2', target: { player: 0 } }]);
    reveal(g, id, 'b2');
    for (let seed = 1; seed <= 10; seed += 1) {
      const sample = determinize(g.state, 1, createRng(seed));
      expect(sample.objects[id as keyof typeof sample.objects]?.secretChoice?.player).toBe(2);
    }
  });
});

describe('the grammar reads the real Oracle text whole', () => {
  test('a secret choice of an opponent, a cost that reveals it, a check on resolution and a use only once', () => {
    const [enters, activated] = LEONIN.faces[0]?.abilities ?? [];
    expect(enters).toMatchObject({
      kind: 'triggered',
      effect: { kind: 'choosePlayer', among: 'opponent', secret: true },
    });
    expect(activated).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'revealChosenPlayer' }],
      exhaust: true,
      effect: {
        kind: 'conditional',
        condition: { kind: 'objectMatches', filter: { controller: 'chosenPlayer' } },
        effect: { kind: 'exile' },
      },
    });
    // "That's attacking you" is the player, not a planeswalker they control.
    expect(JSON.stringify(activated)).toContain('"attackingYou":true');
    expect(JSON.stringify(LEONIN)).not.toContain('orPlaneswalkers');
  });
});
