// Lorehold Legacies deck: Losheel, Clockwork Scholar. "Prevent all combat damage that would be dealt to attacking artifact creatures you control." (CR 615.1, 120.2, 611.2c: a prevention
// effect of a static ability is read as the damage would be dealt, so "attacking" is read then) and "Whenever one or more artifact creatures you control enter, draw a card. This ability
// triggers only once each turn." (CR 603.2c: simultaneous entries are one event; CR 603.2: the ability triggers only once a turn, the second event is not noticed). The cards are SYNTHETIC
// stand-ins carrying the Oracle text of the real card (the golden corpus holds the real one), read through the grammar only and played through applyAction. CR text unverified (absent).
import { type Action, type GameState, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 30 }, () => 'Island');

const LOSHEEL = parsed(
  'SYNTHETIC Parsed Losheel',
  'Legendary Creature — Golem Scholar',
  'Prevent all combat damage that would be dealt to attacking artifact creatures you control.\nWhenever one or more artifact creatures you control enter, draw a card. This ability triggers only once each turn.',
  { manaCost: '{2}{W}', power: '2', toughness: '4', colors: ['W'] },
);
const GOLEM = parsed('SYNTHETIC Parsed Golem', 'Artifact Creature — Golem', 'Vigilance', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{1}{G}',
  power: '3',
  toughness: '3',
  colors: ['G'],
});
const WALL = parsed('SYNTHETIC Parsed Wall', 'Creature — Wall', 'Vigilance', {
  manaCost: '{1}{G}',
  power: '4',
  toughness: '4',
  colors: ['G'],
});
const ROBOT = parsed('SYNTHETIC Parsed Robot', 'Artifact Creature — Robot', 'Vigilance', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});
const SHOCK = parsed('SYNTHETIC Parsed Shock', 'Instant', '~ deals 2 damage to target creature.', {
  manaCost: '{R}',
  colors: ['R'],
});
const TWO_SERVOS = parsed(
  'SYNTHETIC Parsed Servo Pair',
  'Sorcery',
  'Create two 1/1 colorless Servo artifact creature tokens.',
  { manaCost: '{2}' },
);
const ONE_SERVO = parsed(
  'SYNTHETIC Parsed Servo Single',
  'Sorcery',
  'Create a 1/1 colorless Servo artifact creature token.',
  { manaCost: '{1}' },
);
const ANOTHER_SERVO = parsed(
  'SYNTHETIC Parsed Servo Spare',
  'Sorcery',
  'Create a 1/1 colorless Servo artifact creature token.',
  { manaCost: '{1}' },
);
const TREASURE = parsed('SYNTHETIC Parsed Treasure Maker', 'Sorcery', 'Create a Treasure token.', {
  manaCost: '{1}',
});
const GIVE = parsed(
  'SYNTHETIC Parsed Gift of Servos',
  'Sorcery',
  'Target opponent creates a 1/1 colorless Servo artifact creature token.',
  { manaCost: '{1}' },
);

const defineAll = (b: ReturnType<typeof scenario>) =>
  b
    .define(LOSHEEL)
    .define(GOLEM)
    .define(BEAR)
    .define(WALL)
    .define(ROBOT)
    .define(SHOCK)
    .define(TWO_SERVOS)
    .define(ONE_SERVO)
    .define(ANOTHER_SERVO)
    .define(TREASURE)
    .define(GIVE);

type Seat = 0 | 1 | 2;
const handSize = (state: GameState, seat: Seat): number =>
  Object.values(state.objects).filter((o) => o.zone === 'hand' && o.owner === seat).length;
const countOf = (state: GameState, name: string, seat: Seat = 0): number =>
  getView(state, seat).battlefield.filter((o) => o.name === name).length;

/** Passes priority until the stack is empty, ordering triggers as offered. */
function settle(g: {
  state: GameState;
  passAll(): unknown;
  legalActions(seat: Seat): readonly Action[];
  choose(seat: Seat, action: Action): unknown;
}) {
  for (let i = 0; i < 16; i += 1) {
    const d = g.state.pending;
    if (d !== null && d.kind === 'orderTriggers') {
      g.choose(d.seat as Seat, g.legalActions(d.seat as Seat)[0] as Action);
    } else if (g.state.stack.length > 0) g.passAll();
    else break;
  }
}

describe('Losheel, Clockwork Scholar: combat damage to attacking artifact creatures', () => {
  const combat = (mine: string, theirs: string[]) =>
    defineAll(scenario())
      .seat(0)
      .library(...FILLER)
      .hand(SHOCK.name)
      .battlefield(LOSHEEL.name, mine, 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .battlefield(...theirs)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('an attacking artifact creature is dealt no combat damage from its blocker (CR 615.6)', () => {
    const g = combat(GOLEM.name, [WALL.name]);
    g.playCombat({
      attack: [GOLEM.name],
      block: [{ blocker: WALL.name, attacker: GOLEM.name }],
      until: 'postcombatMain',
    });
    g.expect.damage(GOLEM.name, 0);
    g.expect.damage(WALL.name, 3);
    g.expect.invariants();
  });

  test('an attacking creature that is not an artifact is dealt the damage', () => {
    const g = combat(BEAR.name, [WALL.name]);
    g.playCombat({
      attack: [BEAR.name],
      block: [{ blocker: WALL.name, attacker: BEAR.name }],
      until: 'combatDamage',
    });
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
  });

  test('Losheel itself, which is no artifact, is dealt the damage when it attacks', () => {
    const g = combat(GOLEM.name, [WALL.name]);
    g.playCombat({
      attack: [LOSHEEL.name],
      block: [{ blocker: WALL.name, attacker: LOSHEEL.name }],
      until: 'combatDamage',
    });
    g.expect.zone(LOSHEEL.name, 'graveyard', { seat: 0 });
  });

  test('a creature of another seat that attacks is not protected: "you control" (CR 109.4)', () => {
    const g = defineAll(scenario())
      .seat(0)
      .library(...FILLER)
      .battlefield(LOSHEEL.name, BEAR.name)
      .seat(1)
      .library(...FILLER)
      .battlefield(ROBOT.name)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.playCombat({
      attack: [{ attacker: ROBOT.name, target: { player: 0 } }],
      block: [{ blocker: BEAR.name, attacker: ROBOT.name }],
      until: 'combatDamage',
    });
    g.expect.zone(ROBOT.name, 'graveyard', { seat: 1 });
  });

  test('an artifact creature that blocks, and so is not attacking, is dealt the damage', () => {
    const g = defineAll(scenario())
      .seat(0)
      .library(...FILLER)
      .battlefield(LOSHEEL.name, GOLEM.name)
      .seat(1)
      .library(...FILLER)
      .battlefield(WALL.name)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.playCombat({
      attack: [{ attacker: WALL.name, target: { player: 0 } }],
      block: [{ blocker: GOLEM.name, attacker: WALL.name }],
      until: 'combatDamage',
    });
    g.expect.zone(GOLEM.name, 'graveyard', { seat: 0 });
  });

  test('noncombat damage to an attacking artifact creature is not prevented (CR 120.2)', () => {
    const g = combat(GOLEM.name, [WALL.name]);
    g.playCombat({ attack: [GOLEM.name], until: 'declareBlockers' });
    g.act(0).cast(SHOCK.name, { targets: [GOLEM.name], pay: true });
    g.passAll();
    g.expect.damage(GOLEM.name, 2);
  });

  test('a non-attacking artifact creature is dealt combat damage in a three-seat game too', () => {
    const g = defineAll(scenario({ seats: 3 }))
      .seat(0)
      .library(...FILLER)
      .battlefield(LOSHEEL.name, GOLEM.name)
      .seat(1)
      .library(...FILLER)
      .battlefield(WALL.name)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.playCombat({
      attack: [{ attacker: WALL.name, target: { player: 0 } }],
      block: [{ blocker: GOLEM.name, attacker: WALL.name }],
      until: 'combatDamage',
    });
    g.expect.zone(GOLEM.name, 'graveyard', { seat: 0 });
  });
});

describe('Losheel, Clockwork Scholar: "one or more artifact creatures you control enter, draw a card"', () => {
  const build = (seats: 2 | 3 = 2) => {
    const b = defineAll(scenario({ seats }))
      .seat(0)
      .library(...FILLER)
      .hand(TWO_SERVOS.name, ONE_SERVO.name, ANOTHER_SERVO.name, TREASURE.name, GIVE.name)
      .battlefield(LOSHEEL.name)
      .battlefield('Plains', { count: 8 })
      .seat(1)
      .library(...FILLER);
    const c = seats === 3 ? b.seat(2).library(...FILLER) : b;
    return c.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('two artifact creatures entering together draw one card (CR 603.2c)', () => {
    const g = build();
    const before = handSize(g.state, 0);
    g.act(0).cast(TWO_SERVOS.name, { pay: true });
    settle(g);
    expect(countOf(g.state, 'Servo')).toBe(2);
    expect(handSize(g.state, 0)).toBe(before - 1 + 1);
    g.expect.invariants();
  });

  test('a second entry later in the same turn draws nothing: only once each turn', () => {
    const g = build();
    g.act(0).cast(ONE_SERVO.name, { pay: true });
    settle(g);
    const afterFirst = handSize(g.state, 0);
    g.act(0).cast(ANOTHER_SERVO.name, { pay: true });
    settle(g);
    expect(countOf(g.state, 'Servo')).toBe(2);
    expect(handSize(g.state, 0)).toBe(afterFirst - 1);
  });

  test('on the next turn of the player it draws again', () => {
    const g = build();
    g.act(0).cast(ONE_SERVO.name, { pay: true });
    settle(g);
    g.advanceTo('precombatMain', { turn: 3 });
    const before = handSize(g.state, 0);
    g.act(0).cast(ANOTHER_SERVO.name, { pay: true });
    settle(g);
    expect(handSize(g.state, 0)).toBe(before - 1 + 1);
  });

  test('a noncreature artifact entering does not trigger it', () => {
    const g = build();
    const before = handSize(g.state, 0);
    g.act(0).cast(TREASURE.name, { pay: true });
    settle(g);
    expect(handSize(g.state, 0)).toBe(before - 1);
  });

  test('an artifact creature that enters under an opponent does not trigger it, in three seats too', () => {
    const g = build(3);
    const before = handSize(g.state, 0);
    g.act(0).cast(GIVE.name, { targets: [{ player: 2 }], pay: true });
    settle(g);
    expect(countOf(g.state, 'Servo', 2)).toBe(1);
    expect(handSize(g.state, 0)).toBe(before - 1);
  });
});
