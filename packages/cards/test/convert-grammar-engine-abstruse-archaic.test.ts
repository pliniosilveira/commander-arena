// Abstruse Archaic (Eldrazi Unbound deck, issue 130), read by the grammar and run by the engine. Every card here is SYNTHETIC: its only text is a real line of the deck
// (the name replaced by ~) or an invented plain ability to copy, run through `applyAction` with the scenario DSL. Pins: CR 707.10 and 707.10c (a copy of an ability on the
// stack, new targets optional), CR 113.7a (the source of the copy is the source of the original; a colorless source is read as it is or as it last was), CR 113.3b and 113.3c
// (activated and triggered abilities), CR 605.3b (a mana ability never uses the stack, so it is never a target). The tests hold with more opponents: the 4-seat ones say so.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Plains', 'Swamp', 'Island'] as const;

const archaic = parsed(
  'SYNTHETIC Abstruse Archaic',
  'Creature — Avatar',
  "Vigilance\n{1}, {T}: Copy target activated or triggered ability you control from a colorless source. You may choose new targets for the copy. (Mana abilities can't be targeted.)",
  { manaCost: '{4}', power: '3', toughness: '4', colors: [] },
);
const rod = parsed('SYNTHETIC Ping Idol', 'Artifact', '{1}: ~ deals 1 damage to target player.', {
  manaCost: '{1}',
  colors: [],
});
const redRod = parsed(
  'SYNTHETIC Red Pinger',
  'Creature — Goblin',
  '{1}: ~ deals 1 damage to target player.',
  { manaCost: '{1}{R}', power: '1', toughness: '1', colors: ['R'] },
);
const gainer = parsed('SYNTHETIC Life Idol', 'Artifact', '{1}: You gain 3 life.', {
  manaCost: '{1}',
  colors: [],
});
const watcher = parsed(
  'SYNTHETIC Drain Watcher',
  'Artifact',
  'Whenever you gain life, ~ deals 1 damage to target player.',
  { manaCost: '{1}', colors: [] },
);
const lander = parsed(
  'SYNTHETIC Entry Idol',
  'Artifact',
  'Whenever a creature you control enters, you gain life equal to its power.',
  { manaCost: '{1}', colors: [] },
);

const build = (seats = 2, mine: string[] = [], theirs: string[] = []) => {
  const b = scenario({ seats })
    .define(archaic)
    .define(rod)
    .define(redRod)
    .define(gainer)
    .define(watcher)
    .define(lander)
    .seat(0)
    .life(20)
    .hand('Grizzly Bears')
    .battlefield(archaic.name, 'Island', 'Island', 'Island', 'Forest', ...mine)
    .library(...FILLER);
  for (let s = 1; s < seats; s += 1) {
    b.seat(s)
      .life(20)
      .library(...FILLER);
    if (s === 1) b.battlefield(...theirs, 'Island');
  }
  return b.at('precombatMain', { active: 0 }).build();
};

describe('"{1}, {T}: Copy target activated or triggered ability you control from a colorless source. You may choose new targets for the copy."', () => {
  test('the card is supported', () => {
    expect(archaic.name).toBe('SYNTHETIC Abstruse Archaic');
  });

  test('an activated ability is copied: the copy may be aimed at another player', () => {
    const g = build(2, [rod.name]);
    g.act(0).activate(rod.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(archaic.name, {
      targets: [{ name: `${rod.name} (ability)`, zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 0 });
    g.passAll();
    g.expect.life(0, 19);
    g.expect.life(1, 19);
  });

  test('the new targets are optional: the copy may keep the target of the original', () => {
    const g = build(2, [rod.name]);
    g.act(0).activate(rod.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(archaic.name, {
      targets: [{ name: `${rod.name} (ability)`, zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(0, 20);
    g.expect.life(1, 18);
  });

  test('with four players the copy may be aimed at any of them', () => {
    const g = build(4, [rod.name]);
    g.act(0).activate(rod.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(archaic.name, {
      targets: [{ name: `${rod.name} (ability)`, zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(1, 19);
    g.expect.life(2, 20);
    g.expect.life(3, 19);
  });

  test('an ability with no target is copied with nothing asked', () => {
    const g = build(2, [gainer.name]);
    g.act(0).activate(gainer.name, { pay: true });
    g.act(0).activate(archaic.name, {
      targets: [{ name: `${gainer.name} (ability)`, zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    g.expect.life(0, 26);
  });

  test('a triggered ability is copied', () => {
    const g = build(2, [watcher.name, gainer.name]);
    g.act(0).activate(gainer.name, { pay: true });
    g.passAll();
    // the gain triggered the Watcher: its trigger is on the stack, aimed at a player
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).activate(archaic.name, {
      targets: [{ name: `${watcher.name} (ability)`, zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 18);
  });

  test('a copy of a triggered ability still knows the object that triggered it', () => {
    const g = build(2, [lander.name]);
    g.act(0).cast('Grizzly Bears', { pay: true });
    // the Bears resolve and the trigger is put on the stack
    g.pass();
    g.pass();
    g.act(0).activate(archaic.name, {
      targets: [{ name: `${lander.name} (ability)`, zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    // Grizzly Bears is 2/2: the ability and its copy each gain 2
    g.expect.life(0, 24);
  });

  test('an ability of a colored source is not a legal target', () => {
    const g = build(2, [redRod.name]);
    g.act(0).activate(redRod.name, { targets: [{ player: 1 }], pay: true });
    expect(() =>
      g.act(0).activate(archaic.name, {
        targets: [{ name: `${redRod.name} (ability)`, zone: 'stack' }],
        pay: true,
      }),
    ).toThrow();
  });

  test('an ability of another player is not a legal target', () => {
    const g = build(2, [gainer.name], [gainer.name]);
    g.act(0).activate(gainer.name, { pay: true });
    g.pass(0);
    g.act(1).activate({ name: gainer.name, seat: 1 }, { pay: true });
    g.pass(1);
    g.act(0).activate(archaic.name);
    const decision = g.state.pending;
    if (decision?.kind !== 'targets') throw new Error('targets expected');
    const legal = decision.specs.flatMap((spec) => spec.legal);
    // only the ability of the player's own Idol is offered
    expect(legal).toHaveLength(1);
  });
});
