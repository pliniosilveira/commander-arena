// Gisa and Geralf deck, Hordewing Skaab, read from its real Oracle text and run by the engine.
// "Whenever one or more Zombies you control deal combat damage to one or more of your opponents, you may draw cards equal to the number of opponents dealt damage this way. If you do,
// discard that many cards."
// Pins: CR 603.2c (one trigger for the whole damage event), CR 510.2 (combat damage is dealt at once in a step). The Scryfall rulings (discard as many as the opponents dealt damage even if
// the draw was changed; one trigger for each combat damage step) were given in the task, not fetched here. The CR text was not available: only rules the code already cites are used.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const SKAAB = real('Hordewing Skaab');
const ZOMBIE = parsed('SYNTHETIC Test Zombie', 'Creature — Zombie', '', {
  manaCost: '{1}{B}',
  power: '2',
  toughness: '2',
  colors: ['B'],
});
const BEARS = 'Grizzly Bears';

describe('the parsed trigger', () => {
  test('once for the event, of the Zombies the controller controls, to the opponents', () => {
    expect(SKAAB.faces[0]?.abilities[2]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'combatDamageBatch', what: { subtypes: ['Zombie'] }, to: 'opponents' },
    });
  });
});

const handSize = (g: ScenarioGame, seat: 0 | 1 | 2 = 0) => g.state.seats[seat]?.hand.length ?? 0;
const graveyardSize = (g: ScenarioGame, seat: 0 | 1 | 2 = 0) =>
  g.state.seats[seat]?.graveyard.length ?? 0;

/** Resolves the trigger: accepts the "you may" and discards the cards the engine asks for, the first ones of the hand. */
function resolveAccepting(g: ScenarioGame) {
  g.passAll();
  expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', seat: 0 });
  g.act(0).accept();
}

describe('Hordewing Skaab', () => {
  test('one opponent damaged: draw one, then discard one (CR 603.2c)', () => {
    const g = scenario()
      .define(SKAAB)
      .seat(0)
      .battlefield(SKAAB.name)
      .library('Island', { count: 5 })
      .hand(BEARS, { label: 'bears' })
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.playCombat({ attack: [SKAAB.name], until: 'combatDamage' });
    g.expect.stack([`${SKAAB.name} (ability)`]);
    resolveAccepting(g);
    expect(handSize(g)).toBe(2);
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', seat: 0 });
    g.act(0).chooseCards('bears');
    expect(handSize(g)).toBe(1);
    expect(graveyardSize(g)).toBe(1);
    g.expect.invariants();
  });

  test('declined: nothing is drawn or discarded', () => {
    const g = scenario()
      .define(SKAAB)
      .seat(0)
      .battlefield(SKAAB.name)
      .library('Island', { count: 5 })
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.playCombat({ attack: [SKAAB.name], until: 'combatDamage' });
    g.passAll();
    g.act(0).decline();
    expect(handSize(g)).toBe(0);
    expect(graveyardSize(g)).toBe(0);
  });

  test('two Zombies damaging two different opponents: one trigger, draw two and discard two, with 3 seats', () => {
    const g = scenario({ seats: 3 })
      .define(SKAAB)
      .define(ZOMBIE)
      .seat(0)
      .battlefield(SKAAB.name)
      .battlefield(ZOMBIE.name)
      .library('Island', { count: 5 })
      .hand(BEARS, { label: 'bears' })
      .hand('Island', { label: 'extra' })
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    g.playCombat({
      attack: [
        { attacker: SKAAB.name, target: { player: 1 } },
        { attacker: ZOMBIE.name, target: { player: 2 } },
      ],
      until: 'combatDamage',
    });
    g.expect.stack([`${SKAAB.name} (ability)`]);
    resolveAccepting(g);
    expect(handSize(g)).toBe(4);
    g.act(0).chooseCards('bears', 'extra');
    expect(handSize(g)).toBe(2);
    expect(graveyardSize(g)).toBe(2);
    g.expect.invariants();
  });

  test('two Zombies damaging the same opponent count that opponent once', () => {
    const g = scenario({ seats: 3 })
      .define(SKAAB)
      .define(ZOMBIE)
      .seat(0)
      .battlefield(SKAAB.name)
      .battlefield(ZOMBIE.name)
      .library('Island', { count: 5 })
      .hand(BEARS, { label: 'bears' })
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    g.playCombat({
      attack: [
        { attacker: SKAAB.name, target: { player: 1 } },
        { attacker: ZOMBIE.name, target: { player: 1 } },
      ],
      until: 'combatDamage',
    });
    resolveAccepting(g);
    expect(handSize(g)).toBe(2);
    g.act(0).chooseCards('bears');
    expect(handSize(g)).toBe(1);
  });

  test('a creature that is no Zombie triggers nothing', () => {
    const g = scenario()
      .define(SKAAB)
      .seat(0)
      .battlefield(SKAAB.name)
      .battlefield(BEARS)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.playCombat({ attack: [BEARS], until: 'combatDamage' });
    g.expect.stack([]);
  });

  test('a Zombie that damages a player is read only for the opponents: the controller is never one (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .define(SKAAB)
      .seat(0)
      .battlefield(SKAAB.name)
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    g.playCombat({
      attack: [{ attacker: SKAAB.name, target: { player: 2 } }],
      until: 'combatDamage',
    });
    g.expect.stack([`${SKAAB.name} (ability)`]);
  });
});
