// Mishra's Burnished Banner deck, group D: Oni-Cult Anvil.
// "Whenever one or more artifacts you control leave the battlefield during your turn, create a 1/1 colorless Construct artifact creature token. This ability triggers only once each
// turn." (CR 603.10a, 603.2c, 603.6c, 603.2): a batch trigger that looks back in time, limited to the controller's turn and to one trigger each turn.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const ANVIL = real('Oni-Cult Anvil');
const ALTAR = parsed('Scrap Altar', 'Artifact', '{T}, Sacrifice an artifact: You gain 1 life.', {
  manaCost: '{1}',
});
const SHATTER = parsed('Shatter All', 'Sorcery', 'Destroy all artifacts.', { manaCost: '{2}{R}' });
/** The same ability without the once-each-turn limit, to see what the batch alone does. */
const UNLIMITED = {
  ...ANVIL,
  name: 'SYNTHETIC Unlimited Anvil',
  faces: ANVIL.faces.map((face) => ({
    ...face,
    name: 'SYNTHETIC Unlimited Anvil',
    abilities: face.abilities.map((a) => {
      if (a.kind !== 'triggered') return a;
      const { oncePerTurn: _once, ...rest } = a;
      return rest;
    }),
  })),
};
const LIB = ['Forest', 'Forest', 'Forest'];

describe('Oni-Cult Anvil: the trigger', () => {
  test('lowers to a batch leaves-the-battlefield trigger of the controller turn, once each turn', () => {
    expect(ANVIL.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      oncePerTurn: true,
      trigger: {
        kind: 'leavesBatch',
        duringTurn: 'you',
        what: { types: ['artifact'], controller: 'you' },
      },
    });
  });

  const game = () =>
    scenario()
      .define(ANVIL)
      .define(ALTAR)
      .define(SHATTER)
      .seat(0)
      .library(...LIB)
      .battlefield(ANVIL.name, ALTAR.name, 'Sol Ring', 'Mountain', 'Mountain', 'Mountain')
      .hand(SHATTER.name)
      .seat(1)
      .library(...LIB)
      .battlefield('Sol Ring')
      .build();

  test('an artifact sacrificed during your turn makes a Construct token', () => {
    const g = game();
    g.act(0).activate(ANVIL.name, { ability: 1 });
    g.act(0).choosePermanents('Sol Ring');
    g.passAll();
    g.expect.zone('Construct', 'battlefield', { seat: 0, count: 1 });
    g.expect.derived('Construct', { types: ['artifact', 'creature'], colors: [] });
    g.expect.pt('Construct', 1, 1);
    g.expect.invariants();
  });

  test('two artifacts leaving together are one occurrence: one token', () => {
    const g = game();
    g.act(0).cast(SHATTER.name).pay();
    g.passAll();
    g.expect.zone('Construct', 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('a second artifact leaving the same turn makes no second token', () => {
    const g = game();
    g.act(0).activate(ANVIL.name, { ability: 1 });
    g.act(0).choosePermanents('Sol Ring');
    g.passAll();
    g.act(0).activate(ALTAR.name, { ability: 0 });
    g.act(0).choosePermanents('Construct');
    g.passAll();
    // The trigger did not fire again: no token replaced the sacrificed one.
    g.expect.noObject('Construct', { zone: 'battlefield' });
    g.expect.invariants();
  });

  test('an artifact leaving during an opponent turn makes no token', () => {
    const g = scenario()
      .define(ANVIL)
      .define(SHATTER)
      .seat(0)
      .library(...LIB)
      .battlefield(ANVIL.name, 'Sol Ring')
      .seat(1)
      .library(...LIB)
      .hand(SHATTER.name)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(SHATTER.name).pay();
    g.passAll();
    g.expect.noObject('Sol Ring', { zone: 'battlefield' });
    g.expect.invariants();
  });

  test('without the limit, artifacts leaving together are still one occurrence (the batch)', () => {
    const g = scenario()
      .define(UNLIMITED)
      .define(ALTAR)
      .define(SHATTER)
      .seat(0)
      .library(...LIB)
      .battlefield(UNLIMITED.name, ALTAR.name, 'Sol Ring', 'Mountain', 'Mountain', 'Mountain')
      .hand(SHATTER.name)
      .seat(1)
      .library(...LIB)
      .build();
    g.act(0).cast(SHATTER.name).pay();
    g.passAll();
    g.expect.zone('Construct', 'battlefield', { seat: 0, count: 1 });
  });

  test('without the limit, a second artifact leaving later the same turn does make a token', () => {
    const g = scenario()
      .define(UNLIMITED)
      .define(ALTAR)
      .seat(0)
      .library(...LIB)
      .battlefield(UNLIMITED.name, ALTAR.name, 'Sol Ring', 'Sol Ring')
      .seat(1)
      .library(...LIB)
      .build();
    g.act(0).activate(UNLIMITED.name, { ability: 1 });
    g.act(0).choosePermanents({ name: 'Sol Ring', nth: 0 });
    g.passAll();
    g.act(0).activate(ALTAR.name, { ability: 0 });
    g.act(0).choosePermanents('Sol Ring');
    g.passAll();
    g.expect.zone('Construct', 'battlefield', { seat: 0, count: 2 });
  });
});
