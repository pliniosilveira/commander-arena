// Tawnos, Urza's Apprentice (issue 207), read by the grammar and run by the engine. Every card here is SYNTHETIC: Tawnos's text is the real line with its name replaced, the cards it copies
// are invented plain abilities, all run through `applyAction` with the scenario DSL. Pins: CR 707.10 and 707.10c (a copy of an ability on the stack, new targets optional, costs not paid
// again), CR 113.7a (the source of the copy is the source of the original; a source is a permanent, a spell or a card in any zone, as it is or as it last was), CR 113.3b and 113.3c
// (activated and triggered abilities), CR 605.3b (a mana ability never uses the stack, so it is never a target), and four seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Plains', 'Swamp', 'Island'] as const;

const TEXT =
  "Haste\n{U}{R}, {T}: Copy target activated or triggered ability you control from an artifact source. You may choose new targets for the copy. (Mana abilities can't be targeted.)";

const tawnos = parsed('SYNTHETIC Tawnos Twin', 'Legendary Creature — Human Artificer', TEXT, {
  manaCost: '{U}{R}',
  power: '1',
  toughness: '3',
  colors: ['U', 'R'],
});
const artRod = parsed('SYNTHETIC Art Rod', 'Artifact', '{1}: ~ deals 1 damage to target player.', {
  manaCost: '{1}',
  colors: [],
});
const sacRod = parsed(
  'SYNTHETIC Sac Rod',
  'Artifact',
  '{1}, Sacrifice ~: ~ deals 2 damage to target player.',
  { manaCost: '{1}', colors: [] },
);
const artWatcher = parsed(
  'SYNTHETIC Art Watcher',
  'Artifact',
  'Whenever you gain life, ~ deals 1 damage to target player.',
  { manaCost: '{1}', colors: [] },
);
const gainer = parsed('SYNTHETIC Life Idol', 'Artifact', '{1}: You gain 3 life.', {
  manaCost: '{1}',
  colors: [],
});
const goblin = parsed(
  'SYNTHETIC Prick Goblin',
  'Creature — Goblin',
  '{1}: ~ deals 1 damage to target player.',
  { manaCost: '{1}', power: '1', toughness: '1', colors: ['R'] },
);
const artMana = parsed('SYNTHETIC Art Mana Rock', 'Artifact', '{T}: Add {C}.', {
  manaCost: '{1}',
  colors: [],
});
const ALL = [tawnos, artRod, sacRod, artWatcher, gainer, goblin, artMana];

const build = (seats = 2, mine: string[] = [], opp: Record<number, string[]> = {}) => {
  const b = scenario({ seats });
  for (const def of ALL) b.define(def);
  b.seat(0)
    .life(20)
    .battlefield(tawnos.name, 'Island', 'Island', 'Mountain', 'Mountain', 'Mountain')
    .library(...FILLER);
  for (const m of mine) b.battlefield(m);
  for (let s = 1; s < seats; s += 1) {
    b.seat(s)
      .life(20)
      .library(...FILLER);
    for (const m of opp[s] ?? []) b.battlefield(m);
  }
  return b.at('precombatMain', { active: 0 }).build();
};

const copyOf = (name: string) => ({ name: `${name} (ability)`, zone: 'stack' as const });

describe('"{U}{R}, {T}: Copy target activated or triggered ability you control from an artifact source."', () => {
  test('the card is supported', () => {
    expect(tawnos.name).toBe('SYNTHETIC Tawnos Twin');
  });

  test('an activated ability of an artifact is copied and the copy may be aimed elsewhere', () => {
    const g = build(2, [artRod.name]);
    g.act(0).activate(artRod.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(tawnos.name, { targets: [copyOf(artRod.name)], pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 0 });
    g.passAll();
    g.expect.life(0, 19);
    g.expect.life(1, 19);
  });

  test('the new targets are optional: the copy may keep the target of the original', () => {
    const g = build(2, [artRod.name]);
    g.act(0).activate(artRod.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(tawnos.name, { targets: [copyOf(artRod.name)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 18);
  });

  test('with four players the copy may be aimed at any of them', () => {
    const g = build(4, [artRod.name]);
    g.act(0).activate(artRod.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(tawnos.name, { targets: [copyOf(artRod.name)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(1, 19);
    g.expect.life(2, 20);
    g.expect.life(3, 19);
  });

  test('a triggered ability of an artifact is copied', () => {
    const g = build(2, [artWatcher.name, gainer.name]);
    g.act(0).activate(gainer.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).activate(tawnos.name, { targets: [copyOf(artWatcher.name)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 18);
  });

  test('the ability of an artifact that has left the battlefield is copied (CR 113.7a), the cost is not paid again', () => {
    const g = build(2, [sacRod.name]);
    g.act(0).activate(sacRod.name, { targets: [{ player: 1 }], pay: true });
    g.expect.zone(sacRod.name, 'graveyard', { seat: 0 });
    g.act(0).activate(tawnos.name, { targets: [copyOf(sacRod.name)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 16);
  });

  test('an ability of a source that is not an artifact is not a legal target', () => {
    const g = build(2, [goblin.name]);
    g.act(0).activate(goblin.name, { targets: [{ player: 1 }], pay: true });
    expect(() =>
      g.act(0).activate(tawnos.name, { targets: [copyOf(goblin.name)], pay: true }),
    ).toThrow();
  });

  test('an ability an opponent controls is not a legal target', () => {
    const g = scenario({ seats: 3 });
    for (const def of ALL) g.define(def);
    g.seat(0)
      .battlefield(tawnos.name, 'Island', 'Mountain')
      .library(...FILLER);
    g.seat(1)
      .battlefield(artRod.name, 'Island')
      .library(...FILLER);
    g.seat(2).library(...FILLER);
    const built = g.at('precombatMain', { active: 1 }).build();
    built.act(1).activate(artRod.name, { targets: [{ player: 0 }], pay: true });
    built.act(1).pass();
    expect(() =>
      built.act(0).activate(tawnos.name, { targets: [copyOf(artRod.name)], pay: true }),
    ).toThrow();
  });

  test('a mana ability is never put on the stack, so there is nothing of it to copy', () => {
    const g = build(2, [artMana.name]);
    g.act(0).tapForMana(artMana.name);
    g.expect.stack([]);
    expect(() => g.act(0).activate(tawnos.name, { pay: true })).toThrow(/no legal targets/);
  });
});
