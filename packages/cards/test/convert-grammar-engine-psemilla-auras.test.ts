// Psemilla deck (issue 1165), the Auras group: Iona's Blessing, Nyxborn Unicorn, Dog Umbra and Curse of Exhaustion. The REAL Oracle text of each goes through the grammar as a card
// with no override and is played through applyAction. Pins: CR 509.1a (an additional creature blocked), CR 702.20b (vigilance), CR 702.103b (bestow), CR 702.134a (mentor), CR 611.3a
// and 702.89a (Dog Umbra's two conditions and umbra armor), CR 303.4m and 101.2 (the enchanted player's cast limit).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1
const BOLT = 'Lightning Bolt';
const MURDER = 'Murder';
const LIBRARY = ['Island', 'Island', 'Island'] as const;

describe("Iona's Blessing: +2/+2, vigilance and an additional creature blocked", () => {
  const blessing = real("Iona's Blessing");

  test('the card is valid', () => {
    expect(validateCard(blessing)).toEqual([]);
  });

  test('the enchanted creature, a 4/4, blocks two attackers', () => {
    const g = scenario({ seats: 3 })
      .define(blessing)
      .seat(0)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'guard' })
      .battlefield(blessing.name, { attachedTo: 'guard' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt('guard', 4, 4);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'a', target: { player: 1 } },
      { attacker: 'b', target: { player: 1 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([
      { blocker: 'guard', attacker: 'a' },
      { blocker: 'guard', attacker: 'b' },
    ]);
    expect(g.state.combat?.attackers.every((a) => a.blocked)).toBe(true);
    g.expect.invariants();
  });

  test('vigilance: attacking does not tap it', () => {
    const g = scenario()
      .define(blessing)
      .seat(0)
      .battlefield(BEARS)
      .battlefield(blessing.name, { attachedTo: BEARS })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(BEARS);
    g.expect.tapped(BEARS, false);
  });
});

describe('Nyxborn Unicorn: bestowed, the enchanted creature gets +2/+2 and has mentor', () => {
  const unicorn = real('Nyxborn Unicorn');

  test('the card is valid', () => {
    expect(validateCard(unicorn)).toEqual([]);
  });

  test('bestowed on the Bears: a 4/4 that mentors the attacking Elves', () => {
    const g = scenario()
      .define(unicorn)
      .seat(0)
      .battlefield(BEARS, ELVES, 'Plains', 'Plains', 'Plains', 'Plains')
      .hand(unicorn.name)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.act(0).cast(unicorn.name, { alternative: 'bestow', targets: [BEARS], pay: true });
    g.passAll();
    g.expect.attached(unicorn.name, BEARS);
    g.expect.pt(BEARS, 4, 4);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([BEARS, ELVES]);
    g.expect.stack([`${BEARS} (ability)`]);
    g.passAll();
    g.expect.counters(ELVES, { '+1/+1': 1 });
    g.expect.invariants();
  });
});

describe("Dog Umbra: can't attack or block under another player, otherwise umbra armor", () => {
  const umbra = real('Dog Umbra');

  test('the card is valid', () => {
    expect(validateCard(umbra)).toEqual([]);
  });

  test("flashed onto another player's creature (three seats): it can't attack, their other creature can", () => {
    const g = scenario({ seats: 3 })
      .define(umbra)
      .seat(0)
      .battlefield('Plains', 'Plains')
      .hand(umbra.name)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, ELVES)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.pass(1);
    g.pass(2);
    g.act(0).cast(umbra.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.attached(umbra.name, BEARS);
    g.advanceTo('declareAttackers');
    expect(g.state.pending?.kind).toBe('declareAttackers');
    expect(g.act(1).try.declareAttackers([{ attacker: BEARS, target: { player: 2 } }]).ok).toBe(
      false,
    );
    expect(g.act(1).try.declareAttackers([{ attacker: ELVES, target: { player: 2 } }]).ok).toBe(
      true,
    );
  });

  test("on its controller's own creature: umbra armor saves it from Murder, the Aura is destroyed", () => {
    const g = scenario()
      .define(umbra)
      .seat(0)
      .battlefield(BEARS)
      .battlefield(umbra.name, { attachedTo: BEARS })
      .library(...LIBRARY)
      .seat(1)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .hand(MURDER)
      .library(...LIBRARY)
      .build();
    g.act(0).pass();
    g.act(1).cast(MURDER, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(umbra.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe("Curse of Exhaustion: enchanted player can't cast more than one spell each turn", () => {
  const curse = real('Curse of Exhaustion');

  test('the card is valid', () => {
    expect(validateCard(curse)).toEqual([]);
  });

  test('the enchanted opponent casts one spell a turn; the other opponent is free', () => {
    const g = scenario({ seats: 3 })
      .define(curse)
      .seat(0)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains')
      .hand(curse.name)
      .library(...LIBRARY)
      .seat(1)
      .battlefield('Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .library(...LIBRARY)
      .seat(2)
      .battlefield('Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .library(...LIBRARY)
      .build();
    g.act(0).cast(curse.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.pass(0);
    g.act(1).cast(`${BOLT}[0]`, { targets: [{ player: 0 }], pay: true });
    g.expect.illegal(1, { cast: `${BOLT}[0]` });
    g.pass(1);
    g.act(2).cast({ name: BOLT, seat: 2, nth: 0 }, { targets: [{ player: 0 }], pay: true });
    g.expect.legal(2, { cast: { name: BOLT, seat: 2, nth: 0 } });
    g.expect.invariants();
  });
});
