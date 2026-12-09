// The Peregrine Dynamo (Legends' Legacy deck, issue 165), read by the grammar and run by the engine. Every card here is SYNTHETIC: the Dynamo's text is the real line with its name replaced,
// the cards it copies are invented plain abilities, all run through `applyAction` with the scenario DSL. Pins: CR 707.10 and 707.10c (a copy of an ability on the stack, new targets optional),
// CR 113.7a (the source of the copy is the source of the original; a source is a permanent, a spell or a card in any zone, as it is or as it last was), CR 113.3b and 113.3c (activated and
// triggered abilities), CR 903.3 (a commander), CR 109.1 and CR 605.3b (a mana ability never uses the stack, so it is never a target). The 4-seat test says so.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Plains', 'Swamp', 'Island'] as const;

const TEXT =
  "Haste\n{1}, {T}: Copy target activated or triggered ability you control from another legendary source that's not a commander. You may choose new targets for the copy. (Mana abilities can't be targeted.)";

const ARTIFACT_CREATURE = 'Legendary Artifact Creature — Construct';
const STATS = { manaCost: '{3}', power: '2', toughness: '2', colors: [] };

const dynamo = parsed('SYNTHETIC Peregrine Dynamo', ARTIFACT_CREATURE, TEXT, STATS);
// A second Dynamo: the first one's ability can copy this one's, which is another legendary source.
const twin = parsed('SYNTHETIC Dynamo Twin', ARTIFACT_CREATURE, TEXT, STATS);
// A Dynamo that also has an ability of its own to copy: its own ability is not from "another" source.
const selfish = parsed(
  'SYNTHETIC Selfish Dynamo',
  ARTIFACT_CREATURE,
  `${TEXT}\n{1}: ~ deals 1 damage to target player.`,
  STATS,
);
const legendRod = parsed(
  'SYNTHETIC Legend Rod',
  'Legendary Artifact',
  '{1}: ~ deals 1 damage to target player.',
  { manaCost: '{1}', colors: [] },
);
const plainRod = parsed(
  'SYNTHETIC Plain Rod',
  'Artifact',
  '{1}: ~ deals 1 damage to target player.',
  { manaCost: '{1}', colors: [] },
);
const legendWatcher = parsed(
  'SYNTHETIC Legend Watcher',
  'Legendary Artifact',
  'Whenever you gain life, ~ deals 1 damage to target player.',
  { manaCost: '{1}', colors: [] },
);
const gainer = parsed('SYNTHETIC Life Idol', 'Artifact', '{1}: You gain 3 life.', {
  manaCost: '{1}',
  colors: [],
});
const legendMana = parsed('SYNTHETIC Legend Mana Rock', 'Legendary Artifact', '{T}: Add {C}.', {
  manaCost: '{1}',
  colors: [],
});
const legendCycler = parsed(
  'SYNTHETIC Legend Cycler',
  'Legendary Creature — Human',
  'Cycling {1}',
  {
    manaCost: '{2}{U}',
    power: '2',
    toughness: '2',
    colors: ['U'],
  },
);
const plainCycler = parsed('SYNTHETIC Plain Cycler', 'Creature — Human', 'Cycling {1}', {
  manaCost: '{2}{U}',
  power: '2',
  toughness: '2',
  colors: ['U'],
});

const ALL = [
  dynamo,
  twin,
  selfish,
  legendRod,
  plainRod,
  legendWatcher,
  gainer,
  legendMana,
  legendCycler,
  plainCycler,
];

type Mine = { name: string; commander?: boolean };

const build = (
  seats = 2,
  mine: (string | Mine)[] = [],
  hand: string[] = [],
  main: string = dynamo.name,
) => {
  const b = scenario({ seats });
  for (const def of ALL) b.define(def);
  b.seat(0)
    .life(20)
    .hand(...hand)
    .battlefield(main, 'Island', 'Island', 'Island', 'Forest')
    .library(...FILLER);
  for (const m of mine) {
    if (typeof m === 'string') b.battlefield(m);
    else b.battlefield(m.name, { commander: m.commander === true });
  }
  for (let s = 1; s < seats; s += 1) {
    b.seat(s)
      .life(20)
      .library(...FILLER);
  }
  return b.at('precombatMain', { active: 0 }).build();
};

const copyOf = (name: string) => ({ name: `${name} (ability)`, zone: 'stack' as const });

describe('"{1}, {T}: Copy target activated or triggered ability you control from another legendary source that\'s not a commander. You may choose new targets for the copy."', () => {
  test('the card is supported', () => {
    expect(dynamo.name).toBe('SYNTHETIC Peregrine Dynamo');
  });

  test('an activated ability of another legendary source is copied: the copy may be aimed at another player', () => {
    const g = build(2, [legendRod.name]);
    g.act(0).activate(legendRod.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(dynamo.name, { targets: [copyOf(legendRod.name)], pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 0 });
    g.passAll();
    g.expect.life(0, 19);
    g.expect.life(1, 19);
  });

  test('the new targets are optional: the copy may keep the target of the original', () => {
    const g = build(2, [legendRod.name]);
    g.act(0).activate(legendRod.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(dynamo.name, { targets: [copyOf(legendRod.name)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(0, 20);
    g.expect.life(1, 18);
  });

  test('with four players the copy may be aimed at any of them', () => {
    const g = build(4, [legendRod.name]);
    g.act(0).activate(legendRod.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(dynamo.name, { targets: [copyOf(legendRod.name)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(1, 19);
    g.expect.life(2, 20);
    g.expect.life(3, 19);
  });

  test('a triggered ability of another legendary source is copied', () => {
    const g = build(2, [legendWatcher.name, gainer.name]);
    g.act(0).activate(gainer.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).activate(dynamo.name, { targets: [copyOf(legendWatcher.name)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 18);
  });

  test('an ability of a source that is not legendary is not a legal target', () => {
    const g = build(2, [plainRod.name]);
    g.act(0).activate(plainRod.name, { targets: [{ player: 1 }], pay: true });
    expect(() =>
      g.act(0).activate(dynamo.name, { targets: [copyOf(plainRod.name)], pay: true }),
    ).toThrow();
  });

  test('an ability of a legendary commander is not a legal target', () => {
    const g = build(2, [{ name: legendRod.name, commander: true }]);
    g.act(0).activate(legendRod.name, { targets: [{ player: 1 }], pay: true });
    expect(() =>
      g.act(0).activate(dynamo.name, { targets: [copyOf(legendRod.name)], pay: true }),
    ).toThrow();
  });

  test('an ability of the Dynamo itself is not from another source', () => {
    const g = build(2, [], [], selfish.name);
    g.act(0).activate(selfish.name, { ability: 2, targets: [{ player: 1 }], pay: true });
    expect(() =>
      g.act(0).activate(selfish.name, { targets: [copyOf(selfish.name)], pay: true }),
    ).toThrow();
  });

  test('the ability of a legendary card that is not on the battlefield is copied (cycling, CR 113.7a)', () => {
    const g = build(2, [], [legendCycler.name]);
    g.act(0).activate(legendCycler.name, { pay: true });
    g.expect.zone(legendCycler.name, 'graveyard', { seat: 0 });
    g.act(0).activate(dynamo.name, { targets: [copyOf(legendCycler.name)], pay: true });
    g.passAll();
    // the cycling ability and its copy each draw a card
    g.expect.handSize(0, 2);
  });

  test('the cycling of a card that is not legendary is not a legal target', () => {
    const g = build(2, [], [plainCycler.name]);
    g.act(0).activate(plainCycler.name, { pay: true });
    expect(() =>
      g.act(0).activate(dynamo.name, { targets: [copyOf(plainCycler.name)], pay: true }),
    ).toThrow();
  });

  test('a mana ability is never put on the stack, so there is nothing of it to copy', () => {
    const g = build(2, [legendMana.name]);
    g.act(0).tapForMana(legendMana.name);
    g.expect.stack([]);
    expect(() => g.act(0).activate(dynamo.name, { pay: true })).toThrow(/no legal targets/);
  });
});
