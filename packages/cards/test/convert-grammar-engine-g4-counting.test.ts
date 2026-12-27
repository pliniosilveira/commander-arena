// Aurelia, the Law Above; The Council of Four; Knuckles the Echidna; Proft's Eidetic Memory: the real cards of the golden corpus, imported through the grammar and
// played through applyAction (CR 508.1, 603.2, 603.4, 121.1, 601.2i). Rulings (Scryfall): Aurelia's two abilities count the attack as declared; Proft's looks at the
// cards drawn this turn even from before it was on the battlefield, triggers only with two or more, and works out X once as it resolves. No rulings for the others.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { realCard } from './g4-helpers';

const AURELIA = realCard('Aurelia, the Law Above');
const COUNCIL = realCard('The Council of Four');
const KNUCKLES = realCard('Knuckles the Echidna');
const PROFT = realCard("Proft's Eidetic Memory");

const DRAW_ONE = parsed('SYNTHETIC G4 Draw One', 'Instant', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const TRINKET = parsed('SYNTHETIC G4 Trinket', 'Artifact', '{T}: Draw a card.', {
  manaCost: '{1}',
});
const FILLER = Array.from({ length: 30 }, () => 'Island');
const LANDS = ['Island', 'Island', 'Island', 'Island', 'Island'];
const BEARS = ['Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears'];

describe('Aurelia, the Law Above', () => {
  const board = (attackers: number) => {
    const b = scenario({ seats: 3 })
      .define(AURELIA)
      .seat(0)
      .library(...FILLER)
      .battlefield(AURELIA.name)
      .seat(1)
      .library(...FILLER)
      .battlefield(...BEARS.slice(0, attackers))
      .seat(2)
      .library(...FILLER);
    return b.at('precombatMain', { active: 1 }).build();
  };
  const attack = (g: ScenarioGame, n: number) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers(
      BEARS.slice(0, n).map((_, i) => ({
        attacker: `Grizzly Bears[${i}]`,
        target: { player: 2 },
      })),
    );
    g.passAll();
  };

  test('another player attacking with three draws one; two draws nothing', () => {
    const two = board(2);
    attack(two, 2);
    two.expect.handSize(0, 0);
    const three = board(3);
    attack(three, 3);
    three.expect.handSize(0, 1);
    three.expect.life(1, 40);
  });

  test('five attackers: draw, 3 damage to each opponent of the controller, gain 3', () => {
    const g = board(5);
    attack(g, 5);
    // Both triggers are its controller's: they order them (CR 603.3b).
    const order = g.state.pending;
    if (order?.kind === 'orderTriggers') {
      g.act(0).choose({ kind: 'orderTriggers', order: order.triggers.map((_, i) => i) });
    }
    g.passAll();
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.life(0, 43);
    g.expect.life(1, 37);
    g.expect.life(2, 37);
    g.expect.invariants();
  });
});

describe('The Council of Four', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(COUNCIL)
      .define(DRAW_ONE)
      .seat(0)
      .library(...FILLER)
      .hand(DRAW_ONE.name, DRAW_ONE.name)
      .battlefield(COUNCIL.name)
      .battlefield(...LANDS)
      .seat(1)
      .library(...FILLER)
      .hand(DRAW_ONE.name, DRAW_ONE.name)
      .battlefield(...LANDS)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();

  test('a player’s second card and second spell of their own turn: you draw and get a Knight', () => {
    const g = board();
    g.act(1).cast(`${DRAW_ONE.name}[0]`, { pay: true });
    g.passAll();
    g.expect.noObject('Knight');
    // The turn's draw step was skipped by starting in the main phase, so this is the first card of the turn; the second is the next spell's.
    g.act(1).cast(`${DRAW_ONE.name}[0]`, { pay: true });
    g.passAll();
    g.expect.zone('Knight', 'battlefield', { seat: 0 });
    g.expect.pt('Knight', 2, 2);
    g.expect.handSize(0, 3);
    g.expect.invariants();
  });

  test('a second spell cast in another player’s turn is not "during their turn"', () => {
    const g = board();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(`${DRAW_ONE.name}[0]`, { pay: true });
    g.passAll();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(`${DRAW_ONE.name}[0]`, { pay: true });
    g.passAll();
    g.expect.noObject('Knight');
    g.expect.handSize(0, 2);
  });
});

describe('Knuckles the Echidna', () => {
  const board = (artifacts: number) =>
    scenario({ seats: 3 })
      .define(KNUCKLES)
      .define(TRINKET)
      .seat(0)
      .library(...FILLER)
      .battlefield(KNUCKLES.name)
      .battlefield(...Array.from({ length: artifacts }, () => TRINKET.name))
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('end', { active: 2 })
      .build();

  test('thirty artifacts at your upkeep wins; twenty-nine does not', () => {
    const win = board(30);
    win.advanceTo('upkeep', { turn: 'next' });
    win.passAll();
    expect(win.state.result).toMatchObject({ winner: 0 });
    const not = board(29);
    not.advanceTo('upkeep', { turn: 'next' });
    not.passAll();
    expect(not.state.result ?? null).toBeNull();
  });

  test('its combat damage trigger makes a Treasure', () => {
    const g = board(0);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: KNUCKLES.name, target: { player: 1 } }]);
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 0 });
  });
});

describe("Proft's Eidetic Memory", () => {
  const board = (spells: number) => {
    const g = scenario({ seats: 2 })
      .define(PROFT)
      .define(DRAW_ONE)
      .seat(0)
      .library(...FILLER)
      .hand(...Array.from({ length: 4 }, () => DRAW_ONE.name))
      .battlefield(PROFT.name, 'Grizzly Bears')
      .battlefield(...LANDS)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    for (let i = 0; i < spells; i += 1) {
      g.act(0).cast(`${DRAW_ONE.name}[0]`, { pay: true });
      g.passAll();
    }
    return g;
  };
  const combat = (g: ScenarioGame) => {
    g.pass(0);
    g.pass(1);
  };

  test('one card drawn: no trigger', () => {
    const g = board(1);
    combat(g);
    expect(g.state.stack).toEqual([]);
    g.expect.pt('Grizzly Bears', 2, 2);
  });

  test('three cards drawn: two counters on a creature you control', () => {
    const g = board(3);
    combat(g);
    g.passAll();
    g.expect.pt('Grizzly Bears', 4, 4);
    g.expect.invariants();
  });
});
