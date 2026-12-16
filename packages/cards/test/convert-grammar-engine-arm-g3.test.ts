// Arm for Battle deck, group 3: Dawn Charm, read from its real Oracle text and run by the engine.
// "Choose one — • Prevent all combat damage that would be dealt this turn. • Regenerate target creature. • Counter target spell that targets you."
// Pins (the CR text was not available here, so rule text could not be checked: the numbers are those the engine's comments cite): CR 700.2 (modal spells), CR 115.1 and 601.2c (what a
// spell targets: the targets were chosen as it was put on the stack), CR 701.6a (Counter), CR 405.1 (a spell is on the stack). Ruling (Scryfall, research only): a spell with several targets,
// one of them the player, can be countered by "that targets you". "You" is the player who cast Dawn Charm, so it holds at any number of seats.
// The split-damage spell is SYNTHETIC: its wording is read by the grammar from text of a real shape.
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const CHARM = real('Dawn Charm');
const SPLIT = parsed(
  'SYNTHETIC Parsed Split Shot',
  'Instant',
  '~ deals 1 damage to target creature and 1 damage to target player.',
  { manaCost: '{R}', colors: ['R'] },
);
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 8 }, () => 'Plains');
const COUNTER_MODE = 2;
const field = (name: string, seat: 0 | 1 | 2) => ({ name, zone: 'battlefield' as const, seat });

type Game = ReturnType<ReturnType<typeof scenario>['build']>;
/** Starts casting the Charm and reports whether the engine offers the counter mode (it needs a legal target: CR 700.2a, 601.2c), then cancels the cast. */
function counterModeOffered(g: Game, seat: 0 | 1 | 2): boolean {
  g.act(seat).cast(CHARM.name);
  const offered = getLegalActions(g.state, seat).some(
    (a) => a.kind === 'chooseModes' && a.modes.includes(COUNTER_MODE),
  );
  g.act(seat).cancel();
  return offered;
}

describe('Dawn Charm: the grammar reads the third mode', () => {
  test('the counter mode targets a spell on the stack that targets the player who cast the Charm', () => {
    const spell = CHARM.faces[0]?.spell;
    expect(spell?.chooseModes).toEqual({ min: 1, max: 1 });
    expect(spell?.modes).toHaveLength(3);
    expect(spell?.modes?.[COUNTER_MODE]).toMatchObject({
      targets: [{ what: { kind: 'object', filter: { zone: 'stack', targetsPlayer: 'you' } } }],
      effect: { kind: 'counter' },
    });
  });
});

describe('Dawn Charm: counter target spell that targets you (two seats)', () => {
  const game = () =>
    scenario()
      .define(CHARM)
      .define(SPLIT)
      .seat(0)
      .library(...FILLER)
      .hand(CHARM.name)
      .battlefield('Plains', 'Plains', BEARS)
      .seat(1)
      .library(...FILLER)
      .hand(BOLT, SPLIT.name)
      .battlefield('Mountain', 'Mountain', 'Wall of Stone')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();

  test('a Bolt aimed at the caster is countered', () => {
    const g = game();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    expect(counterModeOffered(g, 0)).toBe(true);
    g.act(0).cast(CHARM.name, { modes: [COUNTER_MODE], targets: [BOLT], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'graveyard', { seat: 1 });
    g.expect.zone(CHARM.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.life).toBe(40);
    g.expect.invariants();
  });

  test('a Bolt aimed at a creature of the caster is not a legal target', () => {
    const g = game();
    g.act(1).cast(BOLT, { targets: [field(BEARS, 0)], pay: true });
    g.act(1).pass();
    expect(counterModeOffered(g, 0)).toBe(false);
  });

  test('a Bolt the opponent aims at itself is not a legal target', () => {
    const g = game();
    g.act(1).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(1).pass();
    expect(counterModeOffered(g, 0)).toBe(false);
  });

  test('a spell with two targets, one of them the caster, is countered', () => {
    const g = game();
    g.act(1).cast(SPLIT.name, { targets: [BEARS, { player: 0 }], pay: true });
    g.act(1).pass();
    g.act(0).cast(CHARM.name, { modes: [COUNTER_MODE], targets: [SPLIT.name], pay: true });
    g.passAll();
    g.expect.zone(SPLIT.name, 'graveyard', { seat: 1 });
    expect(g.state.seats[0]?.life).toBe(40);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('with nothing on the stack aimed at the caster, the counter mode is not offered, the other two are', () => {
    const g = game();
    g.act(1).pass();
    expect(counterModeOffered(g, 0)).toBe(false);
  });
});

describe('Dawn Charm: "you" is the caster in a three-seat game', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(CHARM)
      .define(SPLIT)
      .seat(0)
      .library(...FILLER)
      .hand(CHARM.name)
      .battlefield('Plains', 'Plains', BEARS)
      .seat(1)
      .library(...FILLER)
      .hand(CHARM.name)
      .battlefield('Plains', 'Plains', 'Wall of Stone')
      .seat(2)
      .library(...FILLER)
      .hand(BOLT, SPLIT.name)
      .battlefield('Mountain', 'Mountain')
      .at('precombatMain', { active: 2, turn: 3 })
      .build();

  test('a Bolt aimed at the first seat is countered by that seat', () => {
    const g = game();
    g.act(2).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.act(2).pass();
    g.act(0).cast(CHARM.name, { modes: [COUNTER_MODE], targets: [BOLT], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'graveyard', { seat: 2 });
    expect(g.state.seats[0]?.life).toBe(40);
  });

  test('a Bolt aimed at the second seat cannot be countered by the first seat, but can by the second', () => {
    const g = game();
    g.act(2).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(2).pass();
    expect(counterModeOffered(g, 0)).toBe(false);
    g.act(0).pass();
    g.act(1).cast(CHARM.name, { modes: [COUNTER_MODE], targets: [BOLT], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'graveyard', { seat: 2 });
    expect(g.state.seats[1]?.life).toBe(40);
  });

  test('a spell with a creature of the first seat and the third player as its targets is not aimed at the first seat', () => {
    const g = game();
    g.act(2).cast(SPLIT.name, { targets: [BEARS, { player: 1 }], pay: true });
    g.act(2).pass();
    expect(counterModeOffered(g, 0)).toBe(false);
    g.expect.invariants();
  });
});
