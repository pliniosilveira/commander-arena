// The shapes of Collective Voyage, Veteran Explorer, Oath of Druids, Hushwing Gryff and Ludevic, Necro-Alchemist. Pins: CR 207.2c (join forces is an ability word), CR 608.2c
// (the total paid is the X of what follows), CR 101.4 (players in turn order), CR 701.23b (a search with a quality may find fewer), CR 115.1 and 608.2b (a target chosen by the
// player whose upkeep it is, legal again as the ability resolves), CR 603.2 and 603.6a (entering abilities), CR 604.1 (static abilities). All cards are SYNTHETIC
// (src/cards/fixtures/synthetic-stalwart-b.ts).
import { describe, expect, test } from 'vitest';
import { SYNTHETIC_STALWART_B_LIST } from '../src/cards/fixtures/synthetic-stalwart-b';
import { type ObjectId, syntheticCard, validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { derive } from '../src/rules/derive';
import { entryDoesNotTrigger } from '../src/rules/enter-silence';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const VOYAGE = 'SYNTHETIC Voyage';
const EXPLORER = 'SYNTHETIC Explorer';
const OATH = 'SYNTHETIC Oath';
const GRYFF = 'SYNTHETIC Gryff';
const WATCHER = 'SYNTHETIC Watcher';
const ANY_WATCHER = 'SYNTHETIC Permanent Watcher';
const BATCH = 'SYNTHETIC Batch Watcher';
const ARRIVER = 'SYNTHETIC Arriver';
const TAPPED = 'SYNTHETIC Tapped Arriver';
const LUDEVIC = 'SYNTHETIC Ludevic';
const BEARS = 'Grizzly Bears';
const LANDS = ['Island', 'Forest', 'Plains', 'Swamp', 'Mountain', 'Island'] as const;

const permanents = (g: ScenarioGame, seat: number) =>
  g.state.battlefield.flatMap((id) => {
    const o = g.state.objects[id];
    return o === undefined || o.owner !== seat
      ? []
      : [{ card: derive(g.state, o).name, tapped: o.tapped, controller: controllerOf(g.state, o) }];
  });
const count = (g: ScenarioGame, seat: number, card: string) =>
  permanents(g, seat).filter((p) => p.card === card).length;
const lands = (g: ScenarioGame, seat: number) =>
  permanents(g, seat).filter((p) => LANDS.includes(p.card as never)).length;

test.each(SYNTHETIC_STALWART_B_LIST.map((c) => c.name))('%s is valid', (name) => {
  expect(validateCard(syntheticCard(name))).toEqual([]);
});

describe('join forces search (Collective Voyage shape)', () => {
  function table() {
    return scenario({ seats: 3 })
      .seat(0)
      .hand(VOYAGE)
      .battlefield('Forest', 'Forest', 'Forest')
      .library(...LANDS)
      .seat(1)
      .battlefield('Island', 'Island')
      .library(...LANDS)
      .seat(2)
      .library(...LANDS)
      .build();
  }

  test('every player may find up to the total paid, tapped, and searching is not optional', () => {
    const g = table();
    g.act(0).cast(VOYAGE).pay();
    g.passAll();
    g.act(0).chooseX(1);
    g.act(0).payAuto();
    g.act(1).chooseX(1);
    g.act(1).payAuto();
    // Two mana: each of the three players searches for up to two, in turn order, and none is asked whether to search.
    for (const seat of [0, 1, 2] as const) {
      expect(g.state.pending).toMatchObject({ kind: 'chooseCards', seat, min: 0, max: 2 });
      g.act(seat).chooseCards('Plains', 'Swamp');
    }
    for (const seat of [0, 1, 2] as const) {
      expect(permanents(g, seat).filter((p) => p.card === 'Swamp')).toMatchObject([
        { card: 'Swamp', tapped: true },
      ]);
    }
    g.expect.stack([]);
  });

  test('a player may find fewer, and with nothing paid nobody is asked to choose', () => {
    const g = table();
    g.act(0).cast(VOYAGE).pay();
    g.passAll();
    g.act(0).chooseX(0);
    g.act(1).chooseX(0);
    g.expect.stack([]);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(lands(g, 2)).toBe(0);
  });
});

describe('each player may search (Veteran Explorer shape)', () => {
  test('each player chooses in turn order whether to search, for up to two, and one may decline', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(EXPLORER)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library(...LANDS)
      .seat(1)
      .library(...LANDS)
      .seat(2)
      .library(...LANDS)
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [EXPLORER], pay: true });
    g.passAll();
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', seat: 0 });
    g.act(0).accept();
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', seat: 0, min: 0, max: 2 });
    g.act(0).chooseCards('Plains', 'Swamp');
    g.act(1).decline();
    g.act(2).accept();
    g.act(2).chooseCards('Forest');
    expect(lands(g, 0)).toBe(3);
    expect(lands(g, 1)).toBe(0);
    expect(lands(g, 2)).toBe(1);
  });
});

describe('the target chosen by the player whose upkeep it is (Oath of Druids shape)', () => {
  /** Seat 1's upkeep comes next: seat 1 has one creature, seat 2 has two, seat 0 (the controller) has none. */
  function table(seat1Creatures: number, seat2Creatures: number, seat0Creatures = 0) {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(OATH, ...Array<string>(seat0Creatures).fill(BEARS))
      .library('Island', 'Island', 'Island')
      .seat(1)
      .battlefield(...Array<string>(seat1Creatures).fill(BEARS))
      .library('Island', 'Forest', 'Serra Angel', 'Plains', 'Plains')
      .seat(2)
      .battlefield(...Array<string>(seat2Creatures).fill(BEARS))
      .library('Island', 'Island')
      .at('end')
      .build();
    g.passAll();
    return g;
  }

  test('the upkeep player chooses an opponent with more creatures, then may reveal to a creature, the rest to the graveyard', () => {
    const g = table(1, 2, 2);
    expect(g.state.pending).toMatchObject({ kind: 'targets', seat: 1, forController: 0 });
    g.act(1).chooseTargets({ player: 2 });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', seat: 1 });
    g.act(1).accept();
    expect(count(g, 1, 'Serra Angel')).toBe(1);
    expect(permanents(g, 1).find((p) => p.card === 'Serra Angel')?.controller).toBe(1);
    expect(g.state.seats[1]?.graveyard).toHaveLength(2);
    expect(g.state.seats[1]?.library).toHaveLength(2);
  });

  test('declining reveals nothing', () => {
    const g = table(1, 2, 2);
    g.act(1).chooseTargets({ player: 2 });
    g.passAll();
    g.act(1).decline();
    expect(g.state.seats[1]?.graveyard).toHaveLength(0);
    expect(g.state.seats[1]?.library).toHaveLength(5);
  });

  test('only an opponent with more creatures can be chosen, the controller of the permanent included', () => {
    const g = table(1, 1, 2);
    expect(g.state.pending?.kind).toBe('priority');
    g.passAll();
    g.act(1).decline();
    g.expect.stack([]);
  });

  test('with no opponent ahead the ability is removed from the stack', () => {
    const g = table(2, 2);
    g.expect.stack([]);
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('if the target is no longer ahead as it resolves, nothing is revealed', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(OATH, 'Mountain', BEARS)
      .hand('Lightning Bolt')
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Serra Angel', 'Plains')
      .seat(2)
      .battlefield(BEARS)
      .library('Island', 'Island')
      .at('end')
      .build();
    g.passAll();
    g.act(1).chooseTargets({ player: 2 });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast('Lightning Bolt', { targets: [{ name: BEARS, seat: 2 }], pay: true });
    g.passAll();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.seats[1]?.graveyard).toHaveLength(0);
    expect(count(g, 1, 'Serra Angel')).toBe(0);
  });
});

describe("creatures entering don't cause abilities to trigger (Hushwing Gryff shape)", () => {
  const board = (...mine: readonly string[]) =>
    scenario({ seats: 3 })
      .seat(0)
      .battlefield(...mine, 'Plains', 'Plains', 'Plains', 'Plains', 'Forest', 'Forest')
      .hand(ARRIVER, TAPPED, BEARS, GRYFF, 'Forest', 'Plains')
      .library('Island', 'Island')
      .seat(1)
      .battlefield(WATCHER)
      .library('Island', 'Island')
      .seat(2)
      .battlefield(ANY_WATCHER)
      .library('Island', 'Island')
      .build();

  test('a creature entering triggers neither its own ability nor another player’s', () => {
    const g = board(GRYFF);
    g.act(0).cast(ARRIVER, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 40);
    g.expect.stack([]);
    expect(count(g, 0, ARRIVER)).toBe(1);
  });

  test('without it both trigger', () => {
    const g = board();
    g.act(0).cast(ARRIVER, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.life(0, 41);
    g.expect.life(1, 41);
  });

  test('replacement effects still apply: the creature enters tapped, and its trigger does not happen', () => {
    const g = board(GRYFF);
    g.act(0).cast(TAPPED, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    expect(permanents(g, 0).find((p) => p.card === TAPPED)?.tapped).toBe(true);
  });

  test('a noncreature entering still triggers', () => {
    const g = board(GRYFF, ANY_WATCHER);
    g.act(0).playLand('Plains');
    g.passAll();
    g.expect.life(0, 41);
    g.expect.life(1, 40);
  });

  test('a creature does not count for a batch trigger, and a noncreature still does', () => {
    const g = board(GRYFF, BATCH);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.life(0, 40);
    g.act(0).playLand('Plains');
    g.passAll();
    g.expect.life(0, 41);
  });

  const returning = (spell: string) =>
    scenario({ seats: 3 })
      .seat(0)
      .battlefield('Plains')
      .hand(spell)
      .graveyard(ARRIVER, GRYFF)
      .library('Island')
      .seat(1)
      .battlefield(WATCHER)
      .library('Island')
      .seat(2)
      .library('Island')
      .build();

  test('a creature that enters at the same time as it triggers nothing', () => {
    const g = returning('SYNTHETIC Return Both');
    g.act(0).cast('SYNTHETIC Return Both', { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.life(0, 40);
    g.expect.life(1, 40);
  });

  test('a creature that entered before it, in the same resolution, still triggers', () => {
    const g = returning('SYNTHETIC Return In Turn');
    g.act(0).cast('SYNTHETIC Return In Turn', { pay: true });
    g.passAll();
    g.passAll();
    g.expect.life(0, 41);
    g.expect.life(1, 41);
  });

  test('one that entered before the Gryff did, in one list of events, is not covered by it', () => {
    const g = scenario().seat(0).battlefield(ARRIVER, GRYFF).build();
    const entered = (to: ObjectId, simultaneous?: true) =>
      ({
        kind: 'zoneChanged',
        to,
        toZone: 'battlefield',
        fromZone: 'graveyard',
        simultaneous,
      }) as never;
    const [first, gryff] = [g.id(ARRIVER), g.id(GRYFF)];
    expect(entryDoesNotTrigger(g.state, first, [entered(first), entered(gryff)], 0)).toBe(false);
    expect(
      entryDoesNotTrigger(g.state, first, [entered(first, true), entered(gryff, true)], 0),
    ).toBe(true);
  });

  test('its own entering does not trigger anything', () => {
    const g = board();
    g.act(0).cast(GRYFF, { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.life(1, 40);
  });
});

describe('a draw for the player whose end step it is (Ludevic shape)', () => {
  const board = (step: 'precombatMain' = 'precombatMain') =>
    scenario({ seats: 3 })
      .seat(0)
      .battlefield(LUDEVIC, 'Mountain', 'Mountain')
      .hand('Lightning Bolt')
      .library('Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island')
      .seat(2)
      .library('Island', 'Island', 'Island')
      .at(step)
      .build();

  function toEnd(g: ScenarioGame) {
    while (g.state.turn.step !== 'end') {
      if (g.state.pending?.kind === 'declareAttackers') g.act(0).noAttackers();
      else g.act(g.deciding).pass();
    }
    g.passAll();
  }

  test('another player lost life: the player whose end step it is may draw', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 2 }], pay: true });
    g.passAll();
    toEnd(g);
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', seat: 0 });
    g.act(0).accept();
    g.expect.handSize(0, 1);
  });

  test('only the controller lost life: nobody is asked', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    toEnd(g);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.handSize(0, 0);
  });

  test('nobody lost life: the ability triggers and nothing happens', () => {
    const g = board();
    toEnd(g);
    expect(g.state.pending?.kind).toBe('priority');
  });
});
