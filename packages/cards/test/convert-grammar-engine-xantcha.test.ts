// Xantcha, Sleeper Agent: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is played through
// applyAction with three and four seats. "Xantcha enters under the control of an opponent of your choice. Xantcha attacks each combat if able and can't attack its owner or planeswalkers its
// owner controls. {3}: Xantcha's controller loses 2 life and you draw a card. Any player may activate this ability."
// Pins: CR 614.12 and 110.2 (it enters under the control of the chosen opponent, with no window to act), CR 508.1a and 506.3 (what may be attacked), CR 508.1d (a requirement counts only
// legal attacks), CR 602.2 and 602.2a (any player may activate; the activator controls the ability, so "you" is the activator), CR 108.3 (the owner), CR 800.4a (a player who leaves the game).
// The Scryfall rulings of the card decide the tests that name them.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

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

const XANTCHA = real('Xantcha, Sleeper Agent');
const NAME = XANTCHA.name;
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const FILLER = Array.from({ length: 14 }, () => 'Island');

type Seats = 2 | 3 | 4;
type Game = ScenarioGame;

/**
 * Seat 0 holds Xantcha and {1}{B}{R} of mana (Swamp, Mountain, Island, plus three Islands for its ability afterwards); every other seat has three Islands and a planeswalker `w<seat>`, and
 * seat 0 has one too (`w0`). It is seat 0's precombat main phase.
 */
function table(seats: Seats): Game {
  let b = scenario({ seats }).define(XANTCHA);
  for (let s = 0; s < seats; s += 1) b = b.seat(s).library(...FILLER);
  b = b
    .seat(0)
    .hand(NAME)
    .battlefield('Swamp')
    .battlefield('Mountain')
    .battlefield('Island', { count: 4 })
    .battlefield(WALKER, { label: 'w0' });
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s)
      .battlefield('Island', { count: 3 })
      .battlefield(WALKER, { label: `w${s}` });
  }
  return b.at('precombatMain', { active: 0, turn: seats + 1 }).build();
}

/** Seat 0 casts Xantcha; it enters under the control of `to`, the opponent seat 0 chooses. Returns its id. */
function enter(g: Game, to: number): string {
  g.act(0).cast({ name: NAME, zone: 'hand', seat: 0, nth: 0 }, { pay: true });
  g.passAll();
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption') throw new Error(`expected a choice, got ${d?.kind}`);
  expect(d.seat).toBe(0);
  g.act(0).chooseOption(`seat:${to}`);
  const id = g.find({ name: NAME, zone: 'battlefield' })[0]?.id;
  if (id === undefined) throw new Error('Xantcha did not enter');
  return id;
}

const controllerOfXantcha = (g: Game, id: string): number | undefined =>
  g.view(0).battlefield.find((o) => o.id === id)?.controller;

describe('the card is valid and reads whole', () => {
  test('validateCard finds nothing', () => {
    expect(validateCard(XANTCHA)).toEqual([]);
  });

  test('the abilities the real text becomes', () => {
    const abilities = XANTCHA.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'attacksEachCombat' },
    });
    expect(abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'cantAttackOwner' },
    });
    expect(abilities).toContainEqual(
      expect.objectContaining({
        kind: 'activated',
        activator: 'anyPlayer',
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'loseLife', player: { kind: 'controllerOf', of: { kind: 'this' } }, amount: 2 },
            { kind: 'draw', player: { kind: 'you' }, count: 1 },
          ],
        },
      }),
    );
  });
});

describe.each([3, 4] as const)('Xantcha, Sleeper Agent, %s seats', (seats) => {
  test('it enters under the control of the opponent the caster chose, and stays owned by the caster (ruling 2018-07-13)', () => {
    const g = table(seats);
    const id = enter(g, 2);
    expect(controllerOfXantcha(g, id)).toBe(2);
    expect(g.object(id).owner).toBe(0);
    g.expect.invariants();
  });

  test("on its controller's turn it must attack, and not its owner or the owner's planeswalker", () => {
    const g = table(seats);
    const id = enter(g, 1);
    // Seat 1's turn: it came under their control on seat 0's turn, so it can attack now.
    while (g.state.turn.activeSeat !== 1) g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('declareAttackers', { attack: false });
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers')
      throw new Error(`expected declareAttackers, got ${d?.kind}`);
    expect(d.mustAttack).toEqual([id]);
    expect(g.act(1).try.declareAttackers([{ attacker: id, target: { player: 0 } }]).ok).toBe(false);
    expect(g.act(1).try.declareAttackers([{ attacker: id, target: 'w0' }]).ok).toBe(false);
    expect(g.act(1).try.declareAttackers([]).ok).toBe(false);
    g.act(1).declareAttackers([{ attacker: id, target: { player: 2 } }]);
    g.expect.combat({ attackers: [id] });
  });

  test('any player may activate it: the controller loses the life and the activator draws (ruling 2018-07-13)', () => {
    const g = table(seats);
    const id = enter(g, 1);
    while (g.deciding !== 2) g.pass();
    const before = g.view(2).seats[2]?.handCount ?? -1;
    g.act(2).activate(id, { pay: true });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(2, 40);
    expect(g.view(2).seats[2]?.handCount).toBe(before + 1);
    g.expect.invariants();
  });

  test('its controller may activate it: they lose 2 life and draw a card (ruling 2018-07-13)', () => {
    const g = table(seats);
    const id = enter(g, 1);
    while (g.deciding !== 1) g.pass();
    const before = g.view(1).seats[1]?.handCount ?? -1;
    g.act(1).activate(id, { pay: true });
    g.passAll();
    g.expect.life(1, 38);
    expect(g.view(1).seats[1]?.handCount).toBe(before + 1);
  });

  test('its owner may activate it: the controller loses the life and the owner draws', () => {
    const g = table(seats);
    const id = enter(g, 1);
    while (g.deciding !== 0) g.pass();
    const before = g.view(0).seats[0]?.handCount ?? -1;
    g.act(0).activate(id, { pay: true });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(0, 40);
    expect(g.view(0).seats[0]?.handCount).toBe(before + 1);
  });

  test('its owner leaves the game: it leaves with them (ruling 2019-08-23, CR 800.4a)', () => {
    const g = table(seats);
    const id = enter(g, 1);
    while (g.deciding !== 0) g.pass();
    g.act(0).concede();
    expect(g.state.objects[id as keyof typeof g.state.objects]).toBeUndefined();
    g.expect.invariants();
  });

  test('its controller leaves the game: it is exiled (ruling 2019-08-23, CR 800.4a)', () => {
    const g = table(seats);
    enter(g, 1);
    while (g.deciding !== 1) g.pass();
    g.act(1).concede();
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.expect.invariants();
  });
});

describe('two seats', () => {
  test('the only opponent is its owner: it enters under their control and can attack no one (ruling 2018-07-13)', () => {
    const g = table(2);
    g.act(0).cast({ name: NAME, zone: 'hand', seat: 0, nth: 0 }, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'chooseOption') g.act(0).chooseOption('seat:1');
    const id = g.find({ name: NAME, zone: 'battlefield' })[0]?.id;
    if (id === undefined) throw new Error('Xantcha did not enter');
    expect(controllerOfXantcha(g, id)).toBe(1);
    while (g.state.turn.activeSeat !== 1) g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack(NAME, false);
    expect(g.act(1).try.declareAttackers([{ attacker: id, target: { player: 0 } }]).ok).toBe(false);
    g.expect.invariants();
  });
});
