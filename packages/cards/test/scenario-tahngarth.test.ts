// Primal Genesis deck (issue 205), group G7: Tahngarth, First Mate read from its real Oracle text and run by the engine at four seats (and two). Pins: CR 508.4 (the controller of the
// effect chooses what a permanent that an effect says is attacking attacks; it was never declared), 500.5a and 611.2a (the control ends as the combat phase ends), 506.4 (a permanent whose
// controller changes leaves combat; an attacked planeswalker or an attacker that left names nothing), 302.6 (it is tapped and stays so), 508.6 ("that opponent"), 509.1 and 702.110 (menace
// on a creature that can't be blocked by more than one), 903.10a (commander damage is dealt by the commander whoever controls it). The rulings are the Scryfall rulings of 2019-08-23.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const TAHNGARTH = real('Tahngarth, First Mate');
const NAME = TAHNGARTH.name;
const BEARS = 'Grizzly Bears';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const AURA = 'SYNTHETIC Grounding Aura'; // enchanted creature can't attack
const FILLER = Array.from({ length: 12 }, () => 'Plains');

/**
 * Seat 0 owns a tapped Tahngarth (a commander when `commander`); seat 1 is the active player with two Bears; seat 2 has a planeswalker and a Bears; seat 3 a planeswalker. Life is 40
 * with four seats.
 */
function board(
  options: {
    readonly seats?: 2 | 3 | 4;
    readonly tapped?: boolean;
    readonly commander?: boolean;
  } = {},
): ScenarioGame {
  const seats = options.seats ?? 4;
  const b = scenario({ seats }).define(TAHNGARTH);
  for (let s = 0; s < seats; s += 1) b.seat(s).library(...FILLER);
  b.seat(0).battlefield(NAME, {
    label: 'tah',
    tapped: options.tapped ?? true,
    ...(options.commander === true ? { commander: true } : {}),
  });
  b.seat(1).battlefield(BEARS, { label: 'b1' }).battlefield(BEARS, { label: 'b2' });
  if (seats > 2) b.seat(2).battlefield(WALKER, { label: 'w2' }).battlefield(BEARS, { label: 'c2' });
  if (seats > 3) b.seat(3).battlefield(WALKER, { label: 'w3' });
  return b.at('precombatMain', { active: 1, turn: 3 }).build();
}

const attack = (g: ScenarioGame, attacks: readonly { attacker: string; target: unknown }[]) => {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(1).declareAttackers(attacks as never);
};

/** The trigger resolves and seat 0, its controller, takes the offer. */
const accept = (g: ScenarioGame) => {
  g.passAll();
  g.act(0).accept();
};

/** Who controls Tahngarth right now, as the view says it (the layer 2 effect read). */
const controllerOfTah = (g: ScenarioGame): number => {
  const found = g.view(0).battlefield.find((o) => o.name === NAME);
  if (found === undefined) throw new Error('Tahngarth is not on the battlefield');
  return found.controller;
};

const optionsOf = (g: ScenarioGame): readonly string[] => {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'attackTarget') {
    throw new Error(`expected the choice of what to attack, got ${d?.kind}`);
  }
  return d.options;
};

describe('Tahngarth, First Mate lowers to the engine abilities', () => {
  test('the offer, the hand-over until end of combat and the attack among the attacked', () => {
    expect(TAHNGARTH.faces[0]?.abilities).toMatchObject([
      { kind: 'static', static: { restriction: 'cantBeBlockedByMoreThanOne' } },
      {
        kind: 'triggered',
        trigger: { kind: 'attackBatch', who: 'opponent', atLeast: 1 },
        interveningIf: { kind: 'thisMatches', filter: { tapped: true } },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'may',
              effect: {
                kind: 'gainControl',
                objects: { kind: 'this' },
                player: { kind: 'triggerPlayer' },
                duration: 'untilEndOfCombat',
              },
            },
            {
              kind: 'conditional',
              condition: { kind: 'didPrevious' },
              effect: { kind: 'enterAttacking', objects: { kind: 'this' }, amongAttacked: true },
            },
          ],
        },
      },
    ]);
  });
});

describe('an opponent attacks with Tahngarth tapped (four seats)', () => {
  test('accept, choose seat 2: it attacks seat 2 for the opponent, and goes back to seat 0, still tapped, after combat (rulings 2 and 5)', () => {
    const g = board();
    attack(g, [
      { attacker: 'b1', target: { player: 2 } },
      { attacker: 'b2', target: { player: 3 } },
    ]);
    accept(g);
    expect(g.state.pending).toMatchObject({ kind: 'chooseOption', seat: 0 });
    expect([...optionsOf(g)].sort()).toEqual(['player:2', 'player:3']);
    g.act(0).chooseOption('player:2');
    g.expect.combat({
      targets: [
        { attacker: 'b1', target: { player: 2 } },
        { attacker: 'b2', target: { player: 3 } },
        { attacker: 'tah', target: { player: 2 } },
      ],
    });
    g.expect.tapped('tah', true);
    g.advanceTo('combatDamage');
    g.expect.life(2, 40 - 2 - 5); // the Bears and Tahngarth (5 power)
    g.advanceTo('postcombatMain');
    g.expect.combat(null);
    expect(controllerOfTah(g)).toBe(0);
    g.expect.tapped('tah', true);
    g.expect.invariants();
  });

  test('declining the offer changes nothing', () => {
    const g = board();
    attack(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.passAll();
    g.act(0).decline();
    g.expect.combat({ attackers: ['b1'] });
    g.advanceTo('postcombatMain');
    g.expect.tapped('tah', true);
  });

  test('untapped, it does not trigger', () => {
    const g = board({ tapped: false });
    attack(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.expect.stack([]);
  });

  test('ruling 3: a player whose planeswalker alone is attacked can not be chosen; the planeswalker can', () => {
    const g = board();
    attack(g, [
      { attacker: 'b1', target: 'w2' },
      { attacker: 'b2', target: { player: 3 } },
    ]);
    accept(g);
    const offered = optionsOf(g);
    expect(offered).toHaveLength(2);
    expect(offered).toContain('player:3');
    expect(offered).toContain(`permanent:${g.object('w2').id}`);
    expect(offered).not.toContain('player:2');
    g.act(0).chooseOption(`permanent:${g.object('w2').id}`);
    g.expect.combat({
      targets: [
        { attacker: 'b1', target: 'w2' },
        { attacker: 'tah', target: 'w2' },
      ],
    });
    g.advanceTo('combatDamage');
    g.expect.noObject(WALKER, { zone: 'battlefield', seat: 2 }); // 2 and 5 damage to a loyalty 4 planeswalker
  });

  test('ruling 4: attackers of a player that left combat before the ability resolved make that player no choice', () => {
    // Seat 1 attacks seat 2 and seat 3; the attacker of seat 2 dies (a Bolt) before the trigger resolves.
    const b = scenario({ seats: 4 }).define(TAHNGARTH);
    for (let s = 0; s < 4; s += 1) b.seat(s).library(...FILLER);
    b.seat(0).battlefield(NAME, { label: 'tah', tapped: true });
    b.seat(1).battlefield(BEARS, { label: 'b1' }).battlefield(BEARS, { label: 'b2' });
    b.seat(1).hand('Lightning Bolt').battlefield('Mountain');
    b.seat(2).battlefield(WALKER);
    const h = b.at('precombatMain', { active: 1, turn: 3 }).build();
    attack(h, [
      { attacker: 'b1', target: { player: 2 } },
      { attacker: 'b2', target: { player: 3 } },
    ]);
    h.act(1).cast('Lightning Bolt', { targets: ['b1'], pay: true });
    accept(h);
    h.expect.combat({ targets: [{ attacker: 'tah', target: { player: 3 } }] });
  });

  test('ruling 4: with nothing attacked it changes hands and does not attack', () => {
    const b = scenario({ seats: 3 }).define(TAHNGARTH);
    for (let s = 0; s < 3; s += 1) b.seat(s).library(...FILLER);
    b.seat(0).battlefield(NAME, { label: 'tah', tapped: true });
    b.seat(1).battlefield(BEARS, { label: 'b1' }).hand('Lightning Bolt').battlefield('Mountain');
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    attack(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.act(1).cast('Lightning Bolt', { targets: ['b1'], pay: true });
    accept(g);
    expect(controllerOfTah(g)).toBe(1); // it changed hands, and the attack was the part with nothing to choose from
    expect(g.state.combat?.attackers.some((a) => a.object === g.object('tah').id)).toBe(false);
  });

  test('ruling 6: abilities that trigger whenever a creature attacks do not see it', () => {
    const g = board();
    attack(g, [{ attacker: 'b1', target: { player: 2 } }]);
    accept(g);
    // One declaration, of one creature: Tahngarth is attacking without having been declared (CR 508.4).
    const declared = g.events.filter((e) => e.kind === 'attackersDeclared');
    expect(declared).toHaveLength(1);
    expect(declared[0]).toMatchObject({ attackers: [{ object: g.object('b1').id }] });
    g.expect.combat({ attackers: ['b1', 'tah'] });
  });

  test("ruling 7: an effect that stops it attacking (an Aura) doesn't stop it becoming an attacking creature", () => {
    const b = scenario({ seats: 3 }).define(TAHNGARTH);
    for (let s = 0; s < 3; s += 1) b.seat(s).library(...FILLER);
    b.seat(0).battlefield(NAME, { label: 'tah', tapped: true });
    b.seat(0).battlefield(AURA, { attachedTo: 'tah' });
    b.seat(1).battlefield(BEARS, { label: 'b1' });
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    attack(g, [{ attacker: 'b1', target: { player: 2 } }]);
    accept(g);
    g.expect.combat({ targets: [{ attacker: 'tah', target: { player: 2 } }] });
  });

  test('ruling 8: with two seats it attacks its owner', () => {
    const b = scenario({ seats: 2 }).define(TAHNGARTH);
    for (let s = 0; s < 2; s += 1) b.seat(s).library(...FILLER);
    b.seat(0).battlefield(NAME, { label: 'tah', tapped: true });
    b.seat(1).battlefield(BEARS, { label: 'b1' });
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    attack(g, [{ attacker: 'b1', target: { player: 0 } }]);
    accept(g);
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    g.expect.combat({ targets: [{ attacker: 'tah', target: { player: 0 } }] });
    g.advanceTo('combatDamage');
    g.expect.life(0, 40 - 2 - 5);
  });

  test("ruling 9: commander damage is the commander's, whoever controls it: 5 under seat 1 and 5 under seat 0 are 10 for seat 2", () => {
    const g = board({ commander: true });
    attack(g, [{ attacker: 'b1', target: { player: 2 } }]);
    accept(g);
    g.advanceTo('combatDamage');
    g.expect.commanderDamage(2, NAME, 5);
    g.expect.commanderDamage(1, NAME, 0);
    // Seat 0's own turn (turn 6): it untaps and attacks seat 2 itself (seats 2 and 3 attack with nothing in their turns).
    g.advanceTo('postcombatMain', { turn: 5 });
    g.advanceTo('declareAttackers', { turn: 6, attack: false });
    g.act(0).declareAttackers([{ attacker: 'tah', target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.expect.commanderDamage(2, NAME, 10);
  });

  test("it attacks on the next opponent's turn too, still tapped (ruling 2)", () => {
    const g = board();
    attack(g, [{ attacker: 'b1', target: { player: 2 } }]);
    accept(g);
    g.advanceTo('postcombatMain');
    g.expect.tapped('tah', true);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.act(2).declareAttackers([{ attacker: 'c2', target: { player: 3 } }]);
    accept(g);
    g.expect.combat({ targets: [{ attacker: 'tah', target: { player: 3 } }] });
    g.expect.invariants();
  });
});
