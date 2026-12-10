// Group 3 of the Cabaretti Cacophony deck (issue 172): the real text of False Floor ("Creatures enter tapped. {2}, {T}, Exile this artifact: Exile all untapped creatures. Activate only
// as a sorcery.") and of Indulge // Excess ("Whenever a creature you control attacks this turn, create a 1/1 ... Citizen creature token that's tapped and attacking." and the aftermath
// "Create a Treasure token for each creature you controlled that dealt combat damage to a player this turn."), played through the engine, for 2, 3 and 4 seats.
// Pins: CR 614.1c and 614.12 (a replacement effect of every creature that enters), CR 603.7 and 508.1 (a delayed ability for the turn about each attacker), CR 508.4 (a token put onto
// the battlefield attacking was never declared, so it triggers nothing), CR 514.2 (the ability ends with the turn), CR 510.2 and 113.7a (the creatures that dealt combat damage, as they were).
import { type ScenarioBuilder, type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const FLOOR = real('False Floor');
const INDULGE = real('Indulge // Excess');
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function table(seats: 2 | 3 | 4): ScenarioBuilder {
  const b = scenario({ seats }).define(FLOOR).define(INDULGE);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  return b;
}

const lands = (b: ScenarioBuilder) =>
  b
    .seat(0)
    .battlefield('Forest', { count: 3 })
    .battlefield('Plains', { count: 3 })
    .battlefield('Mountain', { count: 3 });

const citizens = (g: ScenarioGame) => g.find({ name: 'Citizen', zone: 'battlefield' });
const inZone = (g: ScenarioGame, name: string, zone: 'exile' | 'battlefield', seat?: number) =>
  g.find({ name, zone, ...(seat === undefined ? {} : { seat }) }).length;
const treasures = (g: ScenarioGame, seat: number) =>
  g.find({ name: 'Treasure', zone: 'battlefield', seat });

describe('False Floor: creatures enter tapped (CR 614.1c, 614.12)', () => {
  const floorGame = (seats: 2 | 3 | 4) => {
    const b = table(seats);
    b.seat(0).battlefield(FLOOR.name, { label: 'floor' }).hand(BEARS).battlefield('Forest', {
      count: 2,
    });
    for (let seat = 1; seat < seats; seat += 1) b.seat(seat).hand('Typhoid Rats');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test.each([2, 3, 4] as const)('%i seats: a creature of its controller enters tapped', (seats) => {
    const g = floorGame(seats);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.tapped(BEARS);
  });

  test('a creature of another player enters tapped too, and a noncreature permanent does not', () => {
    const g = scenario()
      .define(FLOOR)
      .seat(0)
      .battlefield(FLOOR.name)
      .seat(1)
      .hand('Typhoid Rats', 'Sol Ring')
      .battlefield('Swamp', { count: 3 })
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast('Typhoid Rats', { pay: true });
    g.passAll();
    g.expect.tapped('Typhoid Rats');
    g.act(1).cast('Sol Ring', { pay: true });
    g.passAll();
    g.expect.tapped('Sol Ring', false);
  });

  test('the activated ability exiles every untapped creature, whoever controls it, and only the tapped ones stay', () => {
    const b = table(3);
    b.seat(0)
      .battlefield(FLOOR.name, { label: 'floor' })
      .battlefield('Forest', { count: 2 })
      .battlefield(BEARS, { label: 'mine' })
      .battlefield(BEARS, { label: 'mineTapped', tapped: true });
    b.seat(1).battlefield(BEARS, { label: 'theirs' });
    b.seat(2).battlefield(BEARS, { label: 'otherTapped', tapped: true });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).activate(FLOOR.name, { pay: true });
    g.passAll();
    expect(inZone(g, FLOOR.name, 'exile')).toBe(1);
    // The two untapped Bears of seats 0 and 1 are exiled; the tapped ones of seats 0 and 2 stay.
    expect(inZone(g, BEARS, 'exile')).toBe(2);
    expect(inZone(g, BEARS, 'battlefield', 0)).toBe(1);
    expect(inZone(g, BEARS, 'battlefield', 1)).toBe(0);
    expect(inZone(g, BEARS, 'battlefield', 2)).toBe(1);
  });

  test('it is a sorcery-speed ability: not at the opponent’s turn', () => {
    const b = table(2);
    b.seat(0).battlefield(FLOOR.name).battlefield('Forest', { count: 2 });
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    g.expect.illegal(0, { activate: FLOOR.name });
  });
});

describe('Indulge: each creature that attacks this turn makes a tapped and attacking Citizen (CR 603.7, 508.1, 508.4)', () => {
  const indulgeGame = (seats: 2 | 3 | 4) => {
    const b = table(seats);
    lands(b);
    b.seat(0).hand(INDULGE.name).battlefield(BEARS, { label: 'a' }).battlefield(BEARS, {
      label: 'b',
    });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('2 seats: two attackers make two Citizens, tapped and attacking, which do not trigger it again', () => {
    const g = indulgeGame(2);
    g.act(0).cast(INDULGE.name, { face: 0, pay: true });
    g.passAll();
    expect(citizens(g)).toHaveLength(0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'a', target: { player: 1 } },
      { attacker: 'b', target: { player: 1 } },
    ]);
    // The triggers resolve (with a Citizen's attack target left to nobody: one defender).
    for (let i = 0; i < 6 && citizens(g).length < 2; i += 1) {
      const pending = g.state.pending;
      if (pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
      else g.passAll();
    }
    const made = citizens(g);
    expect(made).toHaveLength(2);
    for (const { id, tapped } of made) {
      expect(tapped).toBe(true);
      expect(g.state.combat?.attackers.some((x) => x.object === id)).toBe(true);
    }
    // They were never declared as attackers: nothing more was made.
    g.passAll();
    expect(citizens(g)).toHaveLength(2);
  });

  test('4 seats: the Citizen attacks the player the attacker attacks (one defender)', () => {
    const b = table(4);
    lands(b);
    b.seat(0).hand(INDULGE.name).battlefield(BEARS, { label: 'a' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(INDULGE.name, { face: 0, pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'a', target: { player: 2 } }]);
    for (let i = 0; i < 6 && citizens(g).length < 1; i += 1) g.passAll();
    const [citizen] = citizens(g);
    expect(citizen).toBeDefined();
    const target = g.state.combat?.attackers.find((x) => x.object === citizen?.id)?.target;
    expect(target).toEqual({ kind: 'player', seat: 2 });
  });
});

describe('Excess: a Treasure for each creature you controlled that dealt combat damage to a player this turn (CR 510.2, 113.7a)', () => {
  /** Indulge, then two attackers (and two Citizens) unblocked, then Excess from the graveyard in the second main phase. */
  function excessGame(seats: 2 | 3 | 4) {
    const b = table(seats);
    lands(b);
    b.seat(0)
      .hand(INDULGE.name)
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('2 seats: the two attackers and the two Citizens that dealt damage make four Treasures (2 + 2 + 1 + 1 damage)', () => {
    const g = excessGame(2);
    g.act(0).cast(INDULGE.name, { face: 0, pay: true });
    g.passAll();
    const life = g.state.seats[1]?.life ?? 0;
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'a', target: { player: 1 } },
      { attacker: 'b', target: { player: 1 } },
    ]);
    for (let i = 0; i < 8 && g.state.turn.step !== 'combatDamage'; i += 1) {
      const pending = g.state.pending;
      if (pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
      else if (pending?.kind === 'declareBlockers') g.act(pending.seat).declareBlockers([]);
      else g.passAll();
    }
    g.advanceTo('postcombatMain');
    expect(g.state.seats[1]?.life).toBe(life - 6);
    g.act(0).cast(INDULGE.name, { face: 1, pay: true });
    g.passAll();
    expect(treasures(g, 0)).toHaveLength(4);
  });

  test('3 seats: a creature that was blocked, or whose damage was dealt to a creature, does not count', () => {
    const b = table(3);
    lands(b);
    b.seat(0)
      .graveyard(INDULGE.name)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' });
    b.seat(2).battlefield(BEARS, { label: 'wall' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'a', target: { player: 1 } },
      { attacker: 'b', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(2).declareBlockers([{ blocker: 'wall', attacker: 'b' }]);
    g.advanceTo('postcombatMain');
    g.act(0).cast(INDULGE.name, { face: 1, pay: true });
    g.passAll();
    expect(treasures(g, 0)).toHaveLength(1);
  });

  test('with no creature that dealt combat damage, nothing is made', () => {
    const b = table(2);
    lands(b);
    b.seat(0).graveyard(INDULGE.name).battlefield(BEARS);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(INDULGE.name, { face: 1, pay: true });
    g.passAll();
    expect(treasures(g, 0)).toHaveLength(0);
  });
});
