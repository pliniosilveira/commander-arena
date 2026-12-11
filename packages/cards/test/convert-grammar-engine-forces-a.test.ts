// Forces of the Imperium deck, group A: the REAL Oracle text of Grey Knight Paragon, Exterminatus, Defenders of Humanity and Launch the Fleet (the corpus's golden.jsonl) goes through the
// grammar with no override and is played through applyAction. Pins: CR 614.1a (an "instead" replaces the event it names: a Demon is exiled, not destroyed, so indestructible does not
// save it), CR 701.8 (Destroy), CR 702.12 (Indestructible), CR 613.1f and 611.2c (Exterminatus: the opponents' nonland permanents lose indestructible as the effect resolves, then the
// destroy sees them without it), CR 602.5b (Defenders: both restrictions are checked as the ability is activated), CR 107.3 (X), CR 702.145 (Strive), CR 508.4 (tapped and attacking).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const paragon = real('Grey Knight Paragon');
const exterminatus = real('Exterminatus');
const defenders = real('Defenders of Humanity');
const fleet = real('Launch the Fleet');
const DEMON = 'SYNTHETIC Sacrifice Demon';
const INDESTRUCTIBLE = 'SYNTHETIC Indestructible 2/2';
const LIBRARY = Array.from({ length: 14 }, () => 'Plains');

describe('Grey Knight Paragon: destroy target attacking creature, a Demon is exiled instead (CR 614.1a)', () => {
  function attacked(attacker: string) {
    const g = scenario({ seats: 3 })
      .define(paragon)
      .seat(0)
      .library(...LIBRARY)
      .hand(paragon.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(attacker)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: `${attacker}[0]`, target: { player: 0 } }]);
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(paragon.name, { pay: true });
    g.passAll();
    g.passAll();
    return g;
  }

  test('a non-Demon attacker is destroyed', () => {
    const g = attacked('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });

  test('a Demon attacker is exiled, not destroyed', () => {
    const g = attacked(DEMON);
    g.expect.zone(DEMON, 'exile', { seat: 1 });
  });

  test('an indestructible non-Demon survives the destroy', () => {
    const g = attacked(INDESTRUCTIBLE);
    g.expect.zone(INDESTRUCTIBLE, 'battlefield', { seat: 1 });
  });

  test('a creature that is not attacking is not a legal target', () => {
    const g = scenario({ seats: 2 })
      .define(paragon)
      .seat(0)
      .library(...LIBRARY)
      .hand(paragon.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(paragon.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
  });
});

describe('Exterminatus: the opponents lose indestructible, then every nonland permanent is destroyed', () => {
  function table(seats: number) {
    let s = scenario({ seats })
      .define(exterminatus)
      .seat(0)
      .library(...LIBRARY)
      .hand(exterminatus.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Swamp')
      .battlefield(INDESTRUCTIBLE, 'Grizzly Bears');
    for (let i = 1; i < seats; i++) {
      s = s
        .seat(i)
        .library(...LIBRARY)
        .battlefield(INDESTRUCTIBLE, 'Grizzly Bears', 'Forest');
    }
    return s.at('precombatMain', { active: 0, turn: 1 }).build();
  }

  test.each([2, 3, 4])('a table of %i seats', (seats) => {
    const g = table(seats);
    g.act(0).cast(exterminatus.name, { pay: true });
    g.passAll();
    for (let i = 1; i < seats; i++) {
      g.expect.zone(INDESTRUCTIBLE, 'graveyard', { seat: i });
      g.expect.zone('Grizzly Bears', 'graveyard', { seat: i });
      g.expect.zone('Forest', 'battlefield', { seat: i });
    }
    // Its controller's own permanents are destroyed too, but an indestructible one of theirs survives.
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone(INDESTRUCTIBLE, 'battlefield', { seat: 0 });
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
  });
});

describe('Defenders of Humanity: the exile ability needs no creature and your own turn (CR 602.5b)', () => {
  function table(options: {
    readonly active: number;
    readonly bears: boolean;
    readonly x?: number;
  }) {
    return scenario({ seats: 3 })
      .define(defenders)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(defenders.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield(...(options.bears ? ['Grizzly Bears'] : []))
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: options.active, turn: options.active + 1 })
      .build();
  }
  const warriors = (g: ReturnType<typeof table>) =>
    g.find({ name: 'Astartes Warrior', zone: 'battlefield', seat: 0 }).length;

  test('with no creatures, on your turn, it exiles the enchantment and makes X Warriors', () => {
    const g = table({ active: 0, bears: false });
    g.act(0).activate(defenders.name).x(3).pay();
    g.passAll();
    g.expect.zone(defenders.name, 'exile', { seat: 0 });
    expect(warriors(g)).toBe(3);
  });

  test('with a creature it cannot be activated', () => {
    const g = table({ active: 0, bears: true });
    expect(g.act(0).try.activate(defenders.name).ok).toBe(false);
    g.expect.zone(defenders.name, 'battlefield', { seat: 0 });
  });

  test("on an opponent's turn it cannot be activated", () => {
    const g = table({ active: 1, bears: false });
    expect(g.act(0).try.activate(defenders.name).ok).toBe(false);
    g.expect.zone(defenders.name, 'battlefield', { seat: 0 });
  });
});

describe('Launch the Fleet: strive, and any number of creatures gain the attack trigger (CR 702.145, 611.2a)', () => {
  function table(lands: number, bears: number) {
    return scenario({ seats: 3 })
      .define(fleet)
      .seat(0)
      .library(...LIBRARY)
      .hand(fleet.name)
      .battlefield(...Array.from({ length: lands }, () => 'Plains'))
      .battlefield(...Array.from({ length: bears }, () => 'Grizzly Bears'))
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  }
  const soldiers = (g: ReturnType<typeof table>) =>
    g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 });

  test('each target beyond the first costs {1} more: three targets need three mana, {W} and {1} twice', () => {
    const three = ['Grizzly Bears[0]', 'Grizzly Bears[1]', 'Grizzly Bears[2]'];
    // Two Plains pay {W}{1}: the third target is not on offer (the engine caps the targets by what the caster can afford).
    const short = table(2, 3);
    expect(() => short.act(0).cast(fleet.name).targets(three)).toThrow(/room for 2/);
    const enough = table(3, 3);
    enough.act(0).cast(fleet.name).targets(three).pay();
    enough.passAll();
    enough.expect.zone(fleet.name, 'graveyard', { seat: 0 });
  });

  test('every chosen creature makes a tapped, attacking 1/1 Soldier when it attacks, and an unchosen one does not', () => {
    const g = table(2, 3);
    g.act(0).cast(fleet.name).targets(['Grizzly Bears[0]', 'Grizzly Bears[1]']).pay();
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'Grizzly Bears[0]', target: { player: 1 } },
      { attacker: 'Grizzly Bears[1]', target: { player: 1 } },
      { attacker: 'Grizzly Bears[2]', target: { player: 1 } },
    ]);
    // Two triggers of one controller wait to be put on the stack: their order is the controller's (CR 603.3b).
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    // At a table of three each token's controller says which opponent it attacks (CR 508.4): the first token, then the second.
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('player:2');
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('player:1');
    g.passAll();
    const made = soldiers(g);
    expect(made).toHaveLength(2);
    g.expect.pt('Soldier[0]', 1, 1);
    g.expect.tapped('Soldier[0]', true);
  });

  test('the grant ends with the turn', () => {
    const g = table(1, 1);
    g.act(0).cast(fleet.name).targets(['Grizzly Bears[0]']).pay();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 4 });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'Grizzly Bears[0]', target: { player: 1 } }]);
    g.passAll();
    expect(soldiers(g)).toHaveLength(0);
  });
});
