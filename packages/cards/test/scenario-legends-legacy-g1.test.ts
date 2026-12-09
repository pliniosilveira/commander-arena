// Legends' Legacy deck (issue 165), group G1, graveyard returns: Garna, the Bloodflame, Moira, Urborg Haunt, Gerrard's Hourglass Pendant, Primevals' Glorious Rebirth and Alesha, Who Smiles
// at Death, read from their real Oracle text and run by the engine. Rules the repository's comments already cite: CR 400.7 (a card that changes zones is a new object), CR 404.1
// (graveyard), CR 700.4 (put into a graveyard from the battlefield), CR 508.4 (put onto the battlefield attacking), CR 603.3d (targets are chosen when the trigger is put on the stack),
// CR 614.10 and 500.7 (a skipped extra turn), CR 110.2a (the controller of what an effect puts onto the battlefield).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const GARNA = real('Garna, the Bloodflame');
const MOIRA = real('Moira, Urborg Haunt');
const PENDANT = real("Gerrard's Hourglass Pendant");
const REBIRTH = real("Primevals' Glorious Rebirth");
const ALESHA = real('Alesha, Who Smiles at Death');
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

function base(...extra: Parameters<ReturnType<typeof scenario>['define']>[0][]) {
  let b = scenario({ seats: 2 }).seed(3);
  for (const card of [GARNA, MOIRA, PENDANT, REBIRTH, ALESHA, ...extra]) b = b.define(card);
  return b;
}

describe('the lowering', () => {
  test('Garna returns the creature cards put into your graveyard from anywhere this turn', () => {
    expect(GARNA.faces[0]?.abilities).toContainEqual({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'each',
          filter: {
            zone: 'graveyard',
            types: ['creature'],
            controller: 'you',
            putIntoGraveyardThisTurn: true,
          },
        },
        to: 'hand',
      },
    });
  });

  test("Gerrard's Hourglass Pendant skips every extra turn", () => {
    expect(PENDANT.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'playersSkipExtraTurns' },
    });
  });

  test('Alesha puts the card onto the battlefield tapped, then attacking, after the payment', () => {
    const trigger = ALESHA.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'mana', symbols: ['W/B', 'W/B'] }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'moveToZone', to: 'battlefield', tapped: true },
            { kind: 'enterAttacking', objects: { kind: 'moved' } },
          ],
        },
      },
    });
  });
});

describe('Garna, the Bloodflame', () => {
  const board = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats }).seed(3);
    for (const card of [GARNA]) b.define(card);
    b.seat(0)
      .library(...LIBRARY)
      .hand(GARNA.name, 'Murder', 'Raging Goblin')
      .battlefield('Swamp', { count: 6 })
      .battlefield('Mountain', { count: 4 })
      .battlefield('Giant Spider', { label: 'mine' })
      .graveyard('Grizzly Bears');
    b.seat(1)
      .library(...LIBRARY)
      .hand('Counterspell')
      .battlefield('Island', { count: 2 })
      .graveyard('Serra Angel');
    if (seats === 3) b.seat(2).library(...LIBRARY);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('returns the creature cards that went to your graveyard this turn from the battlefield and from the stack, and no other (CR 400.7, 404.1)', () => {
    for (const seats of [2, 3] as const) {
      const g = board(seats);
      g.act(0).cast('Murder', { targets: ['mine'], pay: true });
      g.passAll();
      g.expect.zone('Giant Spider', 'graveyard', { seat: 0 });
      // A creature spell that is countered goes from the stack to the graveyard.
      g.act(0).cast('Raging Goblin', { pay: true });
      g.pass(0);
      g.act(1).cast('Counterspell', {
        targets: [{ name: 'Raging Goblin', zone: 'stack' }],
        pay: true,
      });
      g.passAll();
      g.expect.zone('Raging Goblin', 'graveyard', { seat: 0 });
      g.act(0).cast(GARNA.name, { pay: true });
      g.passAll();
      g.passAll();
      g.expect.zone(GARNA.name, 'battlefield', { seat: 0 });
      g.expect.zone('Giant Spider', 'hand', { seat: 0 });
      g.expect.zone('Raging Goblin', 'hand', { seat: 0 });
      // The Goblin was there before this turn, Murder is no creature card, and the Angel is in another graveyard.
      g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
      g.expect.zone('Murder', 'graveyard', { seat: 0 });
      g.expect.zone('Serra Angel', 'graveyard', { seat: 1 });
      g.expect.invariants();
    }
  });

  test('a card that went to the graveyard last turn is not returned', () => {
    const g = board();
    g.act(0).cast(GARNA.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Moira, Urborg Haunt', () => {
  const board = () => {
    const b = base();
    b.seat(0)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield('Swamp', { count: 3 })
      .battlefield(MOIRA.name)
      .battlefield('Giant Spider', { label: 'mine' })
      .graveyard('Raging Goblin');
    b.seat(1).library(...LIBRARY);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('combat damage to a player returns a creature card that was put into your graveyard from the battlefield this turn, not an older one (CR 700.4)', () => {
    const g = board();
    g.act(0).cast('Murder', { targets: ['mine'], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([MOIRA.name], { player: 1 });
    g.passAll();
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets('Giant Spider');
    g.passAll();
    g.passAll();
    g.expect.zone('Giant Spider', 'battlefield', { seat: 0 });
    g.expect.zone('Raging Goblin', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with no such card in the graveyard the trigger does nothing', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([MOIRA.name], { player: 1 });
    g.passAll();
    g.passAll();
    g.expect.zone('Raging Goblin', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe("Gerrard's Hourglass Pendant", () => {
  test('exiled, it returns tapped the artifact, creature, enchantment and land cards put into your graveyard from the battlefield this turn (CR 700.4, 110.2a)', () => {
    const b = base();
    b.seat(0)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield('Swamp', { count: 7 })
      .battlefield(PENDANT.name)
      .battlefield('Giant Spider', { label: 'mine' })
      .graveyard('Raging Goblin');
    b.seat(1).library(...LIBRARY);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast('Murder', { targets: ['mine'], pay: true });
    g.passAll();
    g.act(0).activate(PENDANT.name, { pay: true });
    g.passAll();
    g.expect.zone('Giant Spider', 'battlefield', { seat: 0 });
    g.expect.tapped({ name: 'Giant Spider', zone: 'battlefield' }, true);
    g.expect.zone(PENDANT.name, 'exile', { seat: 0 });
    // Murder was put there from the stack and is no permanent card; the Goblin went there before this turn.
    g.expect.zone('Murder', 'graveyard', { seat: 0 });
    g.expect.zone('Raging Goblin', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  const extraTurn = (who: 0 | 1, withPendant: boolean) => {
    const b = base();
    b.seat(0)
      .library(...LIBRARY)
      .hand(...(who === 0 ? ['SYNTHETIC Time Lesson'] : []))
      .battlefield('Island', { count: 2 })
      .battlefield(...(withPendant ? [PENDANT.name] : []));
    b.seat(1)
      .library(...LIBRARY)
      .hand(...(who === 1 ? ['SYNTHETIC Time Lesson'] : []))
      .battlefield('Island', { count: 2 });
    return b.at('precombatMain', { active: who, turn: 3 }).build();
  };

  test('an extra turn of any player is skipped, the controller included (CR 614.10, 500.7)', () => {
    for (const who of [0, 1] as const) {
      const g = extraTurn(who, true);
      g.act(who).cast('SYNTHETIC Time Lesson', { pay: true });
      g.passAll();
      g.advanceTo('upkeep', { turn: 'next' });
      expect(g.state.turn.activeSeat).toBe(who === 0 ? 1 : 0);
      expect(g.state.turn.extra).toBeUndefined();
    }
  });

  test('without it the extra turn is taken', () => {
    const g = extraTurn(0, false);
    g.act(0).cast('SYNTHETIC Time Lesson', { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    expect(g.state.turn.extra).toBe(true);
  });
});

describe("Primevals' Glorious Rebirth", () => {
  const board = (legend: boolean): ScenarioGame => {
    const b = base();
    b.seat(0)
      .library(...LIBRARY)
      .hand(REBIRTH.name)
      .battlefield('Plains', { count: 4 })
      .battlefield('Swamp', { count: 3 })
      .battlefield(...(legend ? [MOIRA.name] : ['Grizzly Bears']))
      .graveyard(GARNA.name, 'Grizzly Bears', 'Raging Goblin');
    b.seat(1)
      .library(...LIBRARY)
      .graveyard(ALESHA.name);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('returns the legendary permanent cards of your graveyard to the battlefield, and no other card or graveyard (CR 205.4)', () => {
    const g = board(true);
    g.act(0).cast(REBIRTH.name, { pay: true });
    g.passAll();
    g.expect.zone(GARNA.name, 'battlefield', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Raging Goblin', 'graveyard', { seat: 0 });
    g.expect.zone(ALESHA.name, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('a legendary sorcery can be cast only while you control a legendary creature or planeswalker', () => {
    const g = board(false);
    expect(() => g.act(0).cast(REBIRTH.name, { pay: true })).toThrow();
  });
});

describe('Alesha, Who Smiles at Death', () => {
  const board = () => {
    const b = base();
    b.seat(0)
      .library(...LIBRARY)
      .battlefield('Plains', { count: 2 })
      .battlefield(ALESHA.name)
      .graveyard('Grizzly Bears', 'Serra Angel');
    b.seat(1).library(...LIBRARY);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('paying {W/B}{W/B} returns a creature card with power 2 or less tapped and attacking; it was not declared, so nothing triggers from it (CR 508.4)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([ALESHA.name], { player: 1 });
    // CR 603.3d: the target is chosen as the trigger goes on the stack; only the Bears have power 2 or less.
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    if (g.state.pending?.kind === 'chooseOption') g.act(0).chooseOption('player:1');
    const bears = { name: 'Grizzly Bears', zone: 'battlefield' as const };
    g.expect.tapped(bears, true);
    g.expect.combat({ attackers: [ALESHA.name, bears] });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('declining the payment leaves the card in the graveyard', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([ALESHA.name], { player: 1 });
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.act(0).decline();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
