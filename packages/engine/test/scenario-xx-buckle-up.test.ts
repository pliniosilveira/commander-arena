// Tokens that are attacking, "attacks alone" of this creature or a commander, and "defending player controls more lands than you" (CR 508.4, 506.5, 508.5, 603.4).
// Pins: CR 508.4 (a token put onto the battlefield attacking was never declared: no attack trigger, the controller chooses what it attacks), CR 506.5 (attacks alone: the only
// attacker declared), CR 508.5 (the defending player is the one the creature attacks; with three players, that one only), CR 603.4 (the intervening "if" is read as the ability
// triggers and again as it resolves). Cards are SYNTHETIC (src/cards/fixtures/synthetic-buckle-up.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const HERALD = 'SYNTHETIC Attack Herald';
const ENFORCER = 'SYNTHETIC Lone Enforcer';
const SURVEYOR = 'SYNTHETIC Land Surveyor';
const COMMANDER = 'Isamaru, Hound of Konda';
const BEARS = 'Grizzly Bears';
const RING = 'Sol Ring';
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

describe('the cards are valid', () => {
  test.each([HERALD, ENFORCER, SURVEYOR])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('"create two 4/4 Angel tokens that are attacking" (CR 508.4)', () => {
  test('both tokens enter untapped, attacking, and deal combat damage; they did not attack, so nothing else triggers', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(HERALD)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(HERALD);
    g.passAll();
    g.expect.invariants();
    g.expect.zone('Angel', 'battlefield', { seat: 0, count: 2 });
    g.advanceTo('combatDamage');
    // 6 from the Herald and 4 + 4 from the Angels.
    g.expect.life(1, 40 - 14);
  });

  test('with three players the controller chooses what each token attacks (CR 508.4)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .battlefield(HERALD)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(HERALD, { player: 2 });
    g.passAll();
    // Each token is asked in turn: one attacks the other opponent, the second the player the Herald attacks.
    g.act(0).chooseOption('player:1');
    g.act(0).chooseOption('player:2');
    g.expect.invariants();
    g.advanceTo('combatDamage');
    g.expect.life(2, 40 - 6 - 4);
    g.expect.life(1, 40 - 4);
  });
});

describe('"attacks alone" of this creature or a commander you control (CR 506.5)', () => {
  const build = (extra: readonly string[] = []) =>
    scenario()
      .seat(0)
      .library(...LIBRARY)
      .graveyard(RING)
      .battlefield(ENFORCER, ...extra)
      .battlefield(COMMANDER, { commander: true })
      .seat(1)
      .library(...LIBRARY)
      .build();

  const attackWith = (g: ReturnType<typeof build>, ...names: string[]) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(names);
  };

  test('this creature attacks alone: the artifact returns', () => {
    const g = build();
    attackWith(g, ENFORCER);
    g.passAll();
    g.expect.zone(RING, 'battlefield', { seat: 0 });
  });

  test('a commander I control attacks alone: the artifact returns, once', () => {
    const g = build();
    attackWith(g, COMMANDER);
    g.expect.stack([`${ENFORCER} (ability)`]);
    g.passAll();
    g.expect.zone(RING, 'battlefield', { seat: 0 });
  });

  test('two attackers: nobody attacks alone, nothing triggers', () => {
    const g = build();
    attackWith(g, ENFORCER, COMMANDER);
    g.expect.stack([]);
    g.expect.zone(RING, 'graveyard', { seat: 0 });
  });

  test('a creature that is not a commander attacking alone does nothing', () => {
    const g = build([BEARS]);
    attackWith(g, BEARS);
    g.expect.stack([]);
  });

  test('the Enforcer being its own controller’s commander triggers once, not twice', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .graveyard(RING)
      .battlefield(ENFORCER, { commander: true })
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(ENFORCER);
    g.expect.stack([`${ENFORCER} (ability)`]);
  });

  test("an opponent's commander under their control does not trigger it", () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .graveyard(RING)
      .battlefield(ENFORCER)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(COMMANDER, { commander: true })
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(COMMANDER);
    g.expect.stack([]);
  });
});

describe('"if defending player controls more lands than you" (CR 508.5, 603.4)', () => {
  const lands = (n: number) => Array.from({ length: n }, () => 'Forest');
  const plains = () => ({ label: 'plains' });

  test('the defending player has more lands: the Plains comes onto the battlefield tapped', () => {
    const g = scenario()
      .seat(0)
      .library('Plains', plains())
      .battlefield(SURVEYOR, 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...lands(3))
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SURVEYOR);
    g.expect.stack([`${SURVEYOR} (ability)`]);
    g.passAll();
    g.act(0).chooseCards('plains');
    g.expect.tapped('plains', true);
    g.expect.zone('Plains', 'battlefield', { seat: 0, count: 2 });
  });

  test('equal lands: it does not trigger at all', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SURVEYOR, 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Forest')
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SURVEYOR);
    g.expect.stack([]);
  });

  test('only the defending player is compared: another opponent with more lands does not count', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SURVEYOR, 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...lands(5))
      .seat(2)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SURVEYOR, { player: 2 });
    g.expect.stack([]);
  });

  test('attacking the opponent with more lands, out of three, triggers it', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SURVEYOR, 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(...lands(5))
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SURVEYOR, { player: 2 });
    g.expect.stack([`${SURVEYOR} (ability)`]);
  });

  test('the defending player is still known once the creature has died (CR 506.4): the ability resolves', () => {
    const g = scenario()
      .seat(0)
      .library('Plains', plains())
      .battlefield(SURVEYOR, 'Plains', 'Mountain')
      .hand('Lightning Bolt')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...lands(4))
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SURVEYOR);
    g.act(0).cast('Lightning Bolt').targets([SURVEYOR]).pay();
    g.passAll();
    g.expect.zone(SURVEYOR, 'graveyard', { seat: 0 });
    g.act(0).chooseCards('plains');
    g.expect.zone('Plains', 'battlefield', { seat: 0, count: 2 });
  });
});
