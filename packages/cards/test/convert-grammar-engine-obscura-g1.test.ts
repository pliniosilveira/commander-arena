// Obscura Operation deck (issue 174), group 1, the monarch and connive cards: Archon of Coronation, Custodi Lich, Mask of the Schemer and Kamiz, Obscura Oculus, read from their real
// Oracle text (the golden corpus) and run by the engine.
// Pins: CR 725.3 (the monarch designation moves to one player; "whenever you become the monarch" triggers only when it moves to you), CR 725.2 (combat damage to the monarch moves it
// to the creature's controller), CR 120.3a (damage causes life loss unless an effect says it doesn't; every other result stays), CR 701.50a, 701.50d, 701.50e, 701.50f (connive,
// connive N, connive 0, the connive event), CR 508.1 and 608.2d (the controller chooses as the ability resolves), CR 208.1 (lesser power, after the counter of the connive).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const ARCHON = real('Archon of Coronation'); // 5/5 flying
const LICH = real('Custodi Lich'); // 4/2
const MASK = real('Mask of the Schemer');
const KAMIZ = real('Kamiz, Obscura Oculus'); // 2/4

const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1
const SPIDER = 'Giant Spider'; // 2/4
const ANGEL = 'Serra Angel'; // 4/4 flying
const FILLER = Array.from({ length: 10 }, () => 'Plains');

/** Both players pass until the stack is empty. */
const resolveAll = (g: ScenarioGame): void => {
  for (let i = 0; i < 20 && g.state.stack.length > 0; i += 1) g.passAll();
};

describe('the parsed abilities', () => {
  test('Custodi Lich: a trigger of becoming the monarch, with a target player', () => {
    expect(LICH.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'becomesMonarch', who: 'you' },
      targets: [{ what: { kind: 'player' } }],
      effect: { kind: 'sacrifice' },
    });
  });

  test('Archon of Coronation: a static ability that holds while its controller is the monarch', () => {
    expect(ARCHON.faces[0]?.abilities[2]).toEqual({
      kind: 'static',
      static: { kind: 'damageNoLifeLoss' },
      condition: { kind: 'playerHasDesignation', player: { kind: 'you' }, designation: 'monarch' },
    });
  });

  test('Mask of the Schemer: it connives the amount of damage, the creature that dealt it', () => {
    expect(MASK.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', to: 'player' },
      effect: {
        kind: 'connive',
        objects: { kind: 'triggerSubject' },
        count: { kind: 'triggerDamage' },
      },
    });
  });

  test('Kamiz: the target connives, then a chosen attacker with lesser power gets double strike', () => {
    const effect = KAMIZ.faces[0]?.abilities[0];
    expect(effect).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attackBatch', who: 'you' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'restrict', restriction: 'cantBeBlocked' },
          { kind: 'connive', objects: { kind: 'target', id: 't1' } },
          {
            kind: 'chooseObjects',
            exactly: true,
            filter: { attacking: true, powerLessThan: { kind: 'target', id: 't1' } },
          },
          { kind: 'grantKeyword', keyword: { kind: 'doubleStrike' } },
        ],
      },
    });
  });
});

describe('Custodi Lich', () => {
  function world(monarch: 0 | 1 | null = null): ScenarioGame {
    return scenario({ seats: 3 })
      .define(LICH)
      .seat(0)
      .hand(LICH.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, { label: 'bears1' })
      .battlefield(ANGEL, { label: 'angel1' })
      .library(...FILLER)
      .seat(2)
      .battlefield(SPIDER, { label: 'spider2' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3, ...(monarch === null ? {} : { monarch }) })
      .build();
  }

  test('it enters, I become the monarch, and the second ability makes the chosen player sacrifice a creature of their choice (CR 725.3)', () => {
    const g = world();
    g.act(0).cast(LICH.name, { pay: true });
    g.passAll();
    // The enters trigger resolves: I become the monarch, which triggers the second ability, with a target player.
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.monarch(0);
    // The opponent has two creatures and chooses which to sacrifice.
    g.act(1).choosePermanents('bears1');
    g.expect.noObject(BEARS, { zone: 'battlefield', seat: 1 });
    g.expect.zone(BEARS, 'graveyard');
    g.expect.zone(ANGEL, 'battlefield');
    g.expect.zone(SPIDER, 'battlefield');
    g.expect.invariants();
  });

  test('I already am the monarch as it enters: nobody becomes it, so the second ability does not trigger', () => {
    const g = scenario({ seats: 2 })
      .define(LICH)
      .seat(0)
      .hand(LICH.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3, monarch: 0 })
      .build();
    g.act(0).cast(LICH.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.stack([]);
    g.expect.monarch(0);
    g.expect.zone(BEARS, 'battlefield');
  });

  test('an opponent is the monarch: becoming it by the enters trigger takes it from them and triggers the second ability', () => {
    const g = world(1);
    g.expect.monarch(1);
    g.act(0).cast(LICH.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.monarch(0);
    // Seat 2 has only the Spider: nothing to choose.
    g.expect.zone(SPIDER, 'graveyard');
  });

  test('combat damage that makes me the monarch triggers it too', () => {
    const g = scenario({ seats: 2 })
      .define(LICH)
      .seat(0)
      .battlefield(LICH.name, { label: 'lich' })
      .battlefield(BEARS, { label: 'attacker' })
      .library(...FILLER)
      .seat(1)
      .battlefield(ELVES, { label: 'elves' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3, monarch: 1 })
      .build();
    g.playCombat({
      attack: [{ attacker: 'attacker', target: { player: 1 } }],
      until: 'combatDamage',
    });
    // The monarch (seat 1) was dealt combat damage: its inherent ability moves the designation to me, which triggers the Lich.
    resolveAll(g);
    g.expect.monarch(0);
  });
});

describe('Archon of Coronation', () => {
  function world(): ScenarioGame {
    return scenario({ seats: 2 })
      .define(ARCHON)
      .seat(0)
      .battlefield(ARCHON.name, { label: 'archon' })
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, { label: 'bears' })
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 4, monarch: 0 })
      .build();
  }

  test('while I am the monarch, combat damage dealt to me causes no life loss, and its controller still becomes the monarch (CR 120.3a, 725.2)', () => {
    const g = world();
    g.expect.life(0, 40);
    g.playCombat({
      attack: [{ attacker: 'bears', target: { player: 0 } }],
      until: 'combatDamage',
    });
    resolveAll(g);
    g.expect.life(0, 40);
    g.expect.monarch(1);
  });

  test('once I am no longer the monarch, damage causes life loss again', () => {
    const g = world();
    g.playCombat({
      attack: [{ attacker: 'bears', target: { player: 0 } }],
      until: 'combatDamage',
    });
    resolveAll(g);
    g.expect.life(0, 40);
    g.expect.monarch(1);
    // The static ability does not apply any more: the next damage is lost life.
    g.advanceTo('precombatMain', { turn: 6 });
    g.playCombat({
      attack: [{ attacker: 'bears', target: { player: 0 } }],
      until: 'combatDamage',
    });
    g.expect.life(0, 38);
  });

  test('with no monarch the ability does nothing (CR 725.5)', () => {
    const g = scenario({ seats: 2 })
      .define(ARCHON)
      .seat(0)
      .battlefield(ARCHON.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, { label: 'bears' })
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.playCombat({
      attack: [{ attacker: 'bears', target: { player: 0 } }],
      until: 'combatDamage',
    });
    g.expect.life(0, 38);
  });
});

describe('Mask of the Schemer', () => {
  function world(hand: readonly string[], library: readonly string[]): ScenarioGame {
    return scenario({ seats: 2 })
      .define(MASK)
      .seat(0)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(MASK.name, { attachedTo: 'bears' })
      .hand(...hand)
      .library(...library)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  }

  test('the equipped creature deals 2 combat damage: it connives 2, drawing and discarding 2 cards and getting a counter for each nonland card discarded (CR 701.50d)', () => {
    const g = world(['Plains'], [SPIDER, ANGEL, 'Plains']);
    g.playCombat({
      attack: [{ attacker: 'bears', target: { player: 1 } }],
      until: 'combatDamage',
    });
    resolveAll(g);
    g.expect.handSize(0, 3); // Plains in hand + two cards drawn
    // Discard the two nonland cards drawn: two counters.
    g.act(0).chooseCards(SPIDER, ANGEL);
    g.expect.counters('bears', { '+1/+1': 2 });
    g.expect.handSize(0, 1);
    g.expect.zone(SPIDER, 'graveyard');
    g.expect.zone(ANGEL, 'graveyard');
    g.expect.invariants();
  });

  test('a land among the cards discarded gets no counter: one counter for the one nonland card (CR 701.50d)', () => {
    const g = world(['Plains'], [SPIDER, ANGEL, 'Plains']);
    g.playCombat({
      attack: [{ attacker: 'bears', target: { player: 1 } }],
      until: 'combatDamage',
    });
    resolveAll(g);
    g.act(0).chooseCards(SPIDER, 'Plains');
    g.expect.counters('bears', { '+1/+1': 1 });
  });

  test('the trigger goes on the stack when the damage is dealt and connives the creature that dealt it (CR 603.2, 701.50f)', () => {
    const g = world([], [SPIDER, ANGEL, 'Plains']);
    g.playCombat({
      attack: [{ attacker: 'bears', target: { player: 1 } }],
      until: 'combatDamage',
    });
    g.expect.stack([`${MASK.name} (ability)`]);
    resolveAll(g);
    // The whole two-card hand is discarded, so there is no choice to make.
    g.expect.counters('bears', { '+1/+1': 2 });
  });
});

describe('Kamiz, Obscura Oculus', () => {
  function world(): ScenarioGame {
    return scenario({ seats: 2 })
      .define(KAMIZ)
      .seat(0)
      .battlefield(KAMIZ.name, { label: 'kamiz' })
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(ELVES, { label: 'elves' })
      .battlefield(ANGEL, { label: 'angel' })
      .hand('Plains')
      .library(SPIDER, ...FILLER)
      .seat(1)
      .battlefield(SPIDER, { label: 'blocker' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  }

  test('target Bears: it can not be blocked and connives (a +1/+1 counter makes it 3/3), then an attacker with lesser power than that gets double strike', () => {
    const g = world();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['kamiz', 'bears', 'elves', 'angel']);
    g.act(0).chooseTargets('bears');
    g.passAll();
    // It connives: draw the Giant Spider, discard it (nonland): +1/+1 counter, power 3.
    g.act(0).chooseCards(SPIDER);
    g.expect.counters('bears', { '+1/+1': 1 });
    // Power under 3: Kamiz (2) and the Elves (1); the Bears and the Angel are not. I choose Kamiz.
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents('kamiz');
    g.expect.derived('kamiz', { keywords: ['doubleStrike'] });
    g.expect.derived('elves', { keywords: [] });
    g.expect.derived('bears', { keywords: [] });
    g.expect.invariants();
  });

  test('the Bears can not be blocked this turn (CR 509.1b)', () => {
    const g = world();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['bears', 'elves']);
    g.act(0).chooseTargets('bears');
    g.passAll();
    g.act(0).chooseCards('Plains[0]');
    g.act(0).choosePermanents('elves');
    g.passAll();
    g.advanceTo('declareBlockers', { attack: false });
    g.expect.canBlock('blocker', 'bears', false);
    g.expect.canBlock('blocker', 'elves', true);
  });

  test('no attacking creature has lesser power: nothing is chosen, nothing gets double strike', () => {
    const g = scenario({ seats: 2 })
      .define(KAMIZ)
      .seat(0)
      .battlefield(KAMIZ.name, { label: 'kamiz' })
      .hand('Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('kamiz');
    g.passAll();
    g.act(0).chooseCards('Plains[0]');
    g.expect.derived('kamiz', { keywords: [] });
    g.expect.pending('priority', 0);
  });
});
