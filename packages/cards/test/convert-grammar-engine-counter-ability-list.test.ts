// Two counterspell wordings read through the grammar only (never a fixture), defined in an engine scenario and played through applyAction: "Counter target spell, activated ability,
// or triggered ability. Its controller loses life equal to the number of creatures you control." (CR 701.6a, 119.3, 608.2c) and "When ~ enters, counter target instant spell, sorcery
// spell, activated ability, or triggered ability." (CR 701.6a, 603.3d, 115.1). Every card name starts with "SYNTHETIC"; the wording is that of the real cards the Space Marines deck
// names. No real card's text is claimed beyond that.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const BEARS = 'Grizzly Bears';

type Builder = ReturnType<typeof scenario>;

const DENY = parsed(
  'SYNTHETIC Parsed Deny',
  'Instant',
  'Counter target spell, activated ability, or triggered ability. Its controller loses life equal to the number of creatures you control.',
  { manaCost: '{1}{W}{U}{B}', colors: ['W', 'U', 'B'] },
);
const SISTER = parsed(
  'SYNTHETIC Parsed Sister',
  'Creature — Human Knight',
  'Flash\nWhen ~ enters, counter target instant spell, sorcery spell, activated ability, or triggered ability.',
  { manaCost: '{4}{U}', colors: ['U'], power: '3', toughness: '3' },
);
const ENGINE = parsed('SYNTHETIC Parsed Engine', 'Artifact', '{T}: You gain 3 life.', {
  manaCost: '{1}',
});
const SENTRY = parsed(
  'SYNTHETIC Parsed Sentry',
  'Creature — Human',
  'When ~ enters, you gain 4 life.',
  { manaCost: '{W}', colors: ['W'], power: '1', toughness: '1' },
);
const GAIN_INSTANT = parsed('SYNTHETIC Parsed Gain Instant', 'Instant', 'You gain 5 life.', {
  manaCost: '{W}',
  colors: ['W'],
});
const GAIN_SORCERY = parsed('SYNTHETIC Parsed Gain Sorcery', 'Sorcery', 'You gain 6 life.', {
  manaCost: '{W}',
  colors: ['W'],
});

const base = (seats: 2 | 3 | 4): Builder => {
  let b = scenario({ seats })
    .seat(0)
    .life(20)
    .library(...FILLER)
    .define(ENGINE)
    .define(SENTRY)
    .define(GAIN_INSTANT)
    .define(GAIN_SORCERY)
    .battlefield(ENGINE.name)
    .battlefield('Plains', { count: 3 })
    .hand(SENTRY.name, GAIN_INSTANT.name, GAIN_SORCERY.name);
  for (let s = 1; s < seats; s++) {
    b = b
      .seat(s)
      .life(20)
      .library(...FILLER);
  }
  return b;
};

describe('Deny: counter a spell, an activated ability or a triggered ability, then life loss (CR 701.6a, 119.3)', () => {
  const game = (seats: 2 | 3 | 4 = 2) =>
    base(seats)
      .seat(1)
      .define(DENY)
      .hand(DENY.name)
      .battlefield('Island', { count: 2 })
      .battlefield('Plains')
      .battlefield('Swamp')
      .battlefield(BEARS, { count: 3 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a spell is countered and its controller loses life equal to the creatures the caster controls', () => {
    const g = game();
    g.act(0).cast(GAIN_INSTANT.name, { pay: true });
    g.pass(0);
    g.act(1).cast(DENY.name, { targets: [GAIN_INSTANT.name], pay: true });
    g.passAll();
    g.expect.zone(GAIN_INSTANT.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.life).toBe(17);
    expect(g.state.seats[1]?.life).toBe(20);
    g.expect.invariants();
  });

  test('an activated ability is countered: no life is gained, and its controller loses the life', () => {
    const g = game();
    g.act(0).activate(ENGINE.name);
    g.act(0).pass();
    g.act(1).cast(DENY.name, { targets: [`${ENGINE.name} (ability)`], pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(17);
    g.expect.invariants();
  });

  test('a triggered ability is countered too', () => {
    const g = game();
    g.act(0).cast(SENTRY.name, { pay: true });
    g.pass(0);
    g.pass(1);
    g.pass(0);
    g.act(1).cast(DENY.name, { targets: [`${SENTRY.name} (ability)`], pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(17);
    g.expect.zone(SENTRY.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('at three seats the life loss is the controller of the countered object, not the next opponent', () => {
    const g = base(3)
      .seat(1)
      .define(DENY)
      .hand(DENY.name)
      .battlefield('Island', { count: 2 })
      .battlefield('Plains')
      .battlefield('Swamp')
      .battlefield(BEARS, { count: 2 })
      .seat(2)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(GAIN_SORCERY.name, { pay: true });
    g.pass(0);
    g.act(1).cast(DENY.name, { targets: [GAIN_SORCERY.name], pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(18);
    expect(g.state.seats[1]?.life).toBe(20);
    expect(g.state.seats[2]?.life).toBe(20);
    g.expect.invariants();
  });
});

describe('Sister: counter an instant spell, a sorcery spell, an activated ability or a triggered ability (CR 701.6a)', () => {
  const game = (seats: 2 | 3 | 4 = 2) =>
    base(seats)
      .seat(1)
      .define(SISTER)
      .hand(SISTER.name)
      .battlefield('Island', { count: 5 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const sisterAnswers = (g: ReturnType<typeof game>) => {
    g.pass(0);
    g.act(1).cast(SISTER.name, { pay: true });
    g.pass(1);
    g.pass(0);
    g.passAll();
  };

  test('Flash: it enters in answer to a spell, and its trigger counters an instant', () => {
    const g = game();
    g.act(0).cast(GAIN_INSTANT.name, { pay: true });
    sisterAnswers(g);
    g.expect.zone(GAIN_INSTANT.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.life).toBe(20);
    g.expect.zone(SISTER.name, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('a sorcery spell is countered', () => {
    const g = game();
    g.act(0).cast(GAIN_SORCERY.name, { pay: true });
    sisterAnswers(g);
    g.expect.zone(GAIN_SORCERY.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.life).toBe(20);
    g.expect.invariants();
  });

  test('an activated ability is countered', () => {
    const g = game();
    g.act(0).activate(ENGINE.name);
    sisterAnswers(g);
    expect(g.state.seats[0]?.life).toBe(20);
    g.expect.invariants();
  });

  test('a triggered ability is countered', () => {
    const g = game();
    g.act(0).cast(SENTRY.name, { pay: true });
    g.pass(0);
    g.pass(1);
    sisterAnswers(g);
    expect(g.state.seats[0]?.life).toBe(20);
    g.expect.zone(SENTRY.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature spell is not a legal target: with nothing else on the stack the trigger has no target', () => {
    const g = game();
    g.act(0).cast(SENTRY.name, { pay: true });
    g.pass(0);
    g.act(1).cast(SISTER.name, { pay: true });
    g.passAll();
    // Sister resolves under the creature spell; its trigger finds no legal target and leaves the stack.
    g.expect.zone(SENTRY.name, 'battlefield', { seat: 0 });
    g.expect.zone(SISTER.name, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('at three seats a spell of either opponent may be the target', () => {
    const g = base(3)
      .seat(1)
      .seat(2)
      .define(SISTER)
      .hand(SISTER.name)
      .battlefield('Island', { count: 5 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(GAIN_INSTANT.name, { pay: true });
    g.pass(0);
    g.pass(1);
    g.act(2).cast(SISTER.name, { pay: true });
    g.pass(2);
    g.pass(0);
    g.pass(1);
    g.passAll();
    g.expect.zone(GAIN_INSTANT.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
