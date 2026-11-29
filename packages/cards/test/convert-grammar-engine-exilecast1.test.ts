// Planar Portal deck, exile-and-cast group 1: Fiend of the Shadows, Hurl Through Hell, Dead Man's Chest and Apex of Power, read from their real Oracle text (the golden corpus) and run by the engine.
// Pins: CR 701.13 (exile), CR 402.3 (the hand of the player who exiles), CR 406.3 (exiled cards are face up and may be played while they remain exiled), CR 601.2 (casting from exile),
// CR 609.4b (mana of any color or any type), CR 611.2a and 611.2b (how long a permission lasts), CR 400.7 (a card that changes zone is a new object), CR 108.3 (the owner of a card), CR 608.2h
// (last-known information: the power of the creature that died), CR 106.1b (mana of one color).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const FIEND = real('Fiend of the Shadows');
const HURL = real('Hurl Through Hell');
const CHEST = real("Dead Man's Chest");
const APEX = real('Apex of Power');
const BEARS = 'Grizzly Bears'; // {1}{G}, 2/2
const BOLT = 'Lightning Bolt'; // {R}
const exiledOf = (name: string, seat: 0 | 1 | 2) => ({ name, zone: 'exile' as const, seat });
const FILLER = Array.from({ length: 12 }, () => 'Plains');
/** How many cards `seat` owns in exile. */
const exiledCount = (g: ScenarioGame, seat: 0 | 1) =>
  Object.values(g.state.objects).filter((o) => o.zone === 'exile' && o.owner === seat).length;

describe('every card is valid', () => {
  test.each([FIEND, HURL, CHEST, APEX] as readonly CardDefinition[])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Fiend of the Shadows', () => {
  /** Seat 0 attacks seat 1 (hand: Lightning Bolt and a Plains) with Fiend; the damage trigger is on the stack. */
  const hit = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(FIEND)
      .seat(0)
      .library(...FILLER)
      .battlefield(FIEND.name)
      .battlefield('Mountain', 'Island')
      .seat(1)
      .library(...FILLER)
      .hand(BOLT, 'Plains');
    const g = (
      seats === 3
        ? b
            .seat(2)
            .library(...FILLER)
            .hand('Forest')
        : b
    )
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      seats === 3 ? { attacker: FIEND.name, target: { player: 1 } } : { attacker: FIEND.name },
    ]);
    g.advanceTo('combatDamage');
    return g;
  };

  test('the damaged player chooses a card of their own hand and exiles it (CR 701.13, 402.3)', () => {
    const g = hit();
    g.passAll();
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards(BOLT);
    g.expect.zone(BOLT, 'exile', { seat: 1 });
    g.expect.zone('Plains', 'hand', { seat: 1 });
    g.expect.invariants();
  });

  test('you may cast the card for as long as it remains exiled, on a later turn too (CR 406.3, 611.2b)', () => {
    const g = hit();
    g.passAll();
    g.act(1).chooseCards(BOLT);
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 2 });
    g.expect.legal(0, { cast: exiledOf(BOLT, 1) });
    g.act(0).cast(exiledOf(BOLT, 1), { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 34);
  });

  test('the card is not played by its owner, who has no permission (CR 406.3)', () => {
    const g = hit();
    g.passAll();
    g.act(1).chooseCards(BOLT);
    g.expect.illegal(1, { cast: exiledOf(BOLT, 1) });
  });

  test('a land card exiled this way may be played as a land (CR 305.1)', () => {
    const g = hit();
    g.passAll();
    g.act(1).chooseCards('Plains');
    g.advanceTo('postcombatMain');
    g.expect.legal(0, { playLand: exiledOf('Plains', 1) });
  });

  test('with three seats only the damaged player exiles a card from their hand', () => {
    const g = hit(3);
    g.passAll();
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards(BOLT);
    g.expect.zone('Forest', 'hand', { seat: 2 });
    g.expect.legal(0, { cast: exiledOf(BOLT, 1) });
  });
});

describe('Hurl Through Hell', () => {
  /** Seat 0 casts Hurl on the Bears of seat 1 and has two Plains left. */
  const hurled = () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(HURL.name)
      .library(...FILLER)
      .battlefield('Swamp', 'Mountain', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .define(HURL)
      .build();
    g.act(0).cast(HURL.name, { targets: [{ name: BEARS }], pay: true });
    g.passAll();
    return g;
  };

  test('exiles the creature; you may cast it paying with mana of any color (CR 609.4b)', () => {
    const g = hurled();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    // {1}{G} with two Plains: green from white mana.
    g.act(0).cast(exiledOf(BEARS, 1), { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the permission lasts until the end of your next turn and no longer (CR 611.2a)', () => {
    const g = hurled();
    g.expect.legal(0, { cast: exiledOf(BEARS, 1) });
    // Seat 0's next turn with three seats is three turns later.
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.legal(0, { cast: exiledOf(BEARS, 1) });
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    g.expect.illegal(0, { cast: exiledOf(BEARS, 1) });
  });

  test('only the caster has the permission', () => {
    const g = hurled();
    g.expect.illegal(1, { cast: exiledOf(BEARS, 1) });
    g.expect.illegal(2, { cast: exiledOf(BEARS, 1) });
  });
});

describe("Dead Man's Chest", () => {
  /** Seat 0 enchants the Bears of seat 1 (power 2) and kills it with Lightning Bolt; the Chest trigger is on the stack. Seat 1's library: Lightning Bolt, Plains, then lands. */
  const dead = () => {
    const g = scenario()
      .define(CHEST)
      .seat(0)
      .hand(BOLT)
      .library(...FILLER)
      .battlefield(CHEST.name, { attachedTo: BEARS })
      .battlefield('Mountain', 'Island', 'Island')
      .seat(1)
      .library(BOLT, 'Plains', ...FILLER)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ name: BEARS }], pay: true });
    g.passAll();
    return g;
  };

  test("exiles as many cards from the top of its owner's library as its power was (CR 108.3, 608.2h)", () => {
    const g = dead();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(exiledCount(g, 1)).toBe(2);
    expect(g.state.seats[1]?.library.length).toBe(FILLER.length);
    expect(g.state.seats[0]?.library.length).toBe(FILLER.length);
    g.expect.invariants();
  });

  test('you may cast a spell from among them for as long as they remain exiled, with mana of any type (CR 609.4b)', () => {
    const g = dead();
    g.expect.legal(0, { cast: exiledOf(BOLT, 1) });
    // {R} with an Island: any mana pays for any symbol.
    g.act(0).cast(exiledOf(BOLT, 1), { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    // A card that is cast is a new object and has left exile (CR 400.7): only the Plains is left of the two.
    expect(exiledCount(g, 1)).toBe(1);
  });

  test('a land card among them is not a spell and cannot be played', () => {
    const g = dead();
    g.expect.illegal(0, { playLand: exiledOf('Plains', 1) });
  });

  test('the permission goes on after the turn ends (CR 611.2b)', () => {
    const g = dead();
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 2 });
    g.expect.legal(0, { cast: exiledOf(BOLT, 1) });
  });
});

describe('Apex of Power', () => {
  /** Seat 0 has ten Mountains and Apex in hand; the top seven cards of its library are a Lightning Bolt, a Plains and five Bears. */
  const board = () =>
    scenario()
      .define(APEX)
      .seat(0)
      .hand(APEX.name)
      .library(BOLT, 'Plains', BEARS, BEARS, BEARS, BEARS, BEARS, ...FILLER)
      .battlefield('Mountain', { count: 10 })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('exiles the top seven cards of your library and adds ten mana of one color when cast from your hand (CR 106.1b)', () => {
    const g = board();
    g.act(0).cast(APEX.name, { pay: true });
    g.passAll();
    // The ten mana are all of the one color the player chooses.
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('{G}');
    g.expect.pool(0, { G: 10 });
    expect(exiledCount(g, 0)).toBe(7);
    expect(g.state.seats[0]?.library.length).toBe(FILLER.length);
    g.expect.invariants();
  });

  test('until end of turn you may cast spells from among them, and a land is not played', () => {
    const g = board();
    g.act(0).cast(APEX.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('{R}');
    g.expect.legal(0, { cast: exiledOf(BOLT, 0) });
    g.expect.illegal(0, { playLand: exiledOf('Plains', 0) });
    g.act(0).cast(exiledOf(BOLT, 0), { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
  });

  test('the permission ends with the turn', () => {
    const g = board();
    g.act(0).cast(APEX.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('{R}');
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 2 });
    g.expect.illegal(0, { cast: exiledOf(BOLT, 0) });
  });
});
