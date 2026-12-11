// Forces of the Imperium deck, group P: amounts that count opponents. The REAL Oracle text of Birth of the Imperium and Company Commander (the corpus's golden.jsonl) goes through the
// grammar as cards with no override, is defined in engine scenarios with two, three and four seats, and is played through applyAction. Pins: CR 102.2 (an opponent is any other player),
// CR 111.1 and 111.4 (tokens created by an effect), CR 608.2c (the instruction reads the game as it resolves: "fewer creatures than you" is checked per opponent, so an opponent who
// controls as many or more does not count), CR 701.21 (each opponent sacrifices a creature of their own choice), CR 714 (Saga chapters), CR 702.2 (deathtouch).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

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

const birth = real('Birth of the Imperium');
const commander = real('Company Commander');
const BIRTH = birth.name;
const COMMANDER = commander.name;
const LIBRARY = Array.from({ length: 14 }, () => 'Plains');

describe('the cards are valid and supported', () => {
  test.each([birth, commander])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

/** A table of `seats` seats; seat 0 has the Saga with `lore` counters, `own` Bears, and seat n (n >= 1) has `others[n - 1]` Bears. */
const bears = (n: number) => Array.from({ length: n }, () => 'Grizzly Bears');
function table(own: number, others: readonly number[], lore: number) {
  let s = scenario({ seats: others.length + 1 })
    .define(birth)
    .define(commander)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(BIRTH, { counters: { lore } })
    .battlefield(...bears(own));
  others.forEach((n, i) => {
    s = s
      .seat(i + 1)
      .library(...LIBRARY)
      .battlefield(...bears(n));
  });
  return s.at('precombatMain', { active: 0, turn: 1 }).build();
}
type Game = ReturnType<typeof table>;

const countOf = (g: Game, seat: number, name: string) =>
  g.find({ name, zone: 'battlefield', seat }).length;
const handOf = (g: Game, seat: number) => g.state.seats[seat]?.hand.length ?? 0;

/** Seat 0's next turn with the Saga at its main phase: the lore counter is added there (CR 714.3b) and the chapter is put on the stack. */
function toNextTurn(g: Game, seats: number) {
  g.advanceTo('precombatMain', { turn: 1 + seats });
  g.expect.step('precombatMain', { active: 0, turn: 1 + seats });
}

describe('chapter I: a token for each opponent you have (CR 102.2, 111.1)', () => {
  test.each([2, 3, 4])('a table of %i seats gives seats - 1 Warriors with vigilance', (seats) => {
    const g = scenario({ seats })
      .define(birth)
      .seat(0)
      .library(...LIBRARY)
      .hand(BIRTH)
      .battlefield('Plains', 'Plains', 'Island', 'Swamp', 'Swamp');
    let s = g;
    for (let i = 1; i < seats; i++) s = s.seat(i).library(...LIBRARY);
    const game = s.at('precombatMain', { active: 0, turn: 1 }).build();
    game.act(0).cast(BIRTH, { pay: true });
    game.passAll();
    game.passAll();
    expect(countOf(game, 0, 'Astartes Warrior')).toBe(seats - 1);
    const v = game.view(0).battlefield.filter((o) => o.name === 'Astartes Warrior');
    expect(v.every((o) => o.power === 2 && o.toughness === 2)).toBe(true);
    expect(JSON.stringify(v)).toContain('igilance');
  });
});

describe('chapter II: each opponent sacrifices a creature of their choice (CR 701.21, 102.2)', () => {
  test('every opponent sacrifices one of their own, and the controller sacrifices none', () => {
    const g = table(2, [1, 1, 1], 1);
    toNextTurn(g, 4);
    g.passAll();
    for (const seat of [1, 2, 3]) {
      expect(countOf(g, seat, 'Grizzly Bears')).toBe(0);
    }
    expect(countOf(g, 0, 'Grizzly Bears')).toBe(2);
  });

  test('an opponent with two creatures chooses which one, and opponents without any do nothing', () => {
    const g = table(0, [2, 0, 1], 1);
    toNextTurn(g, 4);
    g.passAll();
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents('Grizzly Bears[0]');
    expect(countOf(g, 1, 'Grizzly Bears')).toBe(1);
    expect(countOf(g, 2, 'Grizzly Bears')).toBe(0);
    expect(countOf(g, 3, 'Grizzly Bears')).toBe(0);
  });
});

describe('chapter III: two cards for each opponent who controls fewer creatures than you (CR 608.2c, 102.2)', () => {
  // The turn draw is one card; the chapter adds two for each qualifying opponent.
  const drawn = (own: number, others: readonly number[]) => {
    const g = table(own, others, 2);
    const before = handOf(g, 0);
    toNextTurn(g, others.length + 1);
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBeDefined();
    return handOf(g, 0) - before - 1;
  };

  test('each opponent is compared on their own: only those with fewer count', () => {
    expect(drawn(2, [1, 2, 3])).toBe(2);
    expect(drawn(2, [0, 1, 0])).toBe(6);
    expect(drawn(2, [2, 3, 5])).toBe(0);
  });

  test('two seats: one opponent', () => {
    expect(drawn(1, [0])).toBe(2);
    expect(drawn(1, [1])).toBe(0);
  });

  test('the Saga is sacrificed after chapter III', () => {
    const g = table(1, [0, 0], 2);
    toNextTurn(g, 3);
    g.passAll();
    g.expect.zone(BIRTH, 'graveyard', { seat: 0 });
  });
});

describe('Company Commander (CR 102.2, 702.2)', () => {
  const withCommander = (seats: number) => {
    let s = scenario({ seats })
      .define(commander)
      .seat(0)
      .library(...LIBRARY)
      .hand(COMMANDER)
      .battlefield('Plains', 'Plains', 'Swamp', 'Swamp');
    for (let i = 1; i < seats; i++) s = s.seat(i).library(...LIBRARY);
    return s.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test.each([2, 3, 4])('a table of %i seats: one Soldier for each opponent', (seats) => {
    const g = withCommander(seats);
    g.act(0).cast(COMMANDER, { pay: true });
    g.passAll();
    g.passAll();
    expect(countOf(g, 0, 'Soldier')).toBe(seats - 1);
  });

  test('when it attacks, creatures you control gain deathtouch until end of turn, and not other players creatures', () => {
    const g = scenario({ seats: 3 })
      .define(commander)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(COMMANDER, 'Grizzly Bears')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: `${COMMANDER}[0]`, target: { player: 2 } }]);
    g.passAll();
    const has = (seat: number) =>
      g.view(0).battlefield.filter((o) => o.name === 'Grizzly Bears' && o.controller === seat);
    expect(JSON.stringify(has(0))).toContain('eathtouch');
    expect(JSON.stringify(has(1))).not.toContain('eathtouch');
    expect(JSON.stringify(g.view(0).battlefield.find((o) => o.name === COMMANDER))).toContain(
      'eathtouch',
    );
  });
});
