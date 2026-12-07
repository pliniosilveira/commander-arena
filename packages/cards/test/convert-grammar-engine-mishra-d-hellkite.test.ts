// Blast-Furnace Hellkite: "Artifact offering" (CR 702.48) and the double strike static
// "Creatures attacking your opponents have double strike." (CR 508.1b, 506.3, 702.4b).
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const HELLKITE = real('Blast-Furnace Hellkite');
const BEARS = 'Grizzly Bears';

describe('Blast-Furnace Hellkite: artifact offering', () => {
  const game = (mountains: number) =>
    scenario()
      .define(HELLKITE)
      .seat(0)
      .library('Forest', 'Forest', 'Forest')
      .hand(HELLKITE.name)
      .battlefield('Sol Ring', ...Array.from({ length: mountains }, () => 'Mountain'))
      .seat(1)
      .library('Forest', 'Forest', 'Forest')
      .build();

  test('sacrificing an artifact takes its mana cost off the total cost', () => {
    const g = game(8);
    const cast = g.act(0).cast(HELLKITE.name);
    g.act(0).choosePermanents('Sol Ring');
    cast.pay();
    g.passAll();
    g.expect.zone(HELLKITE.name, 'battlefield', { seat: 0 });
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Blast-Furnace Hellkite: offering at instant speed', () => {
  const build = (artifact: boolean) =>
    scenario()
      .define(HELLKITE)
      .seat(0)
      .library('Forest', 'Forest', 'Forest')
      .hand(HELLKITE.name)
      .battlefield(
        ...(artifact ? ['Sol Ring'] : []),
        ...Array.from({ length: 8 }, () => 'Mountain'),
      )
      .seat(1)
      .library('Forest', 'Forest', 'Forest')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();

  test('on an opponent turn it can be cast by sacrificing an artifact', () => {
    const g = build(true);
    g.act(1).pass();
    // The offering is not optional here, so the only artifact is sacrificed without a question.
    g.act(0).cast(HELLKITE.name).pay();
    g.passAll();
    g.expect.zone(HELLKITE.name, 'battlefield', { seat: 0 });
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
  });

  test('without an artifact it cannot be cast at sorcery-only timing', () => {
    const g = build(false);
    g.act(1).pass();
    const r = g.act(0).try.cast(HELLKITE.name);
    if (r.ok) throw new Error('cast should be illegal');
  });
});

describe('Blast-Furnace Hellkite: double strike for attackers of your opponents', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(HELLKITE)
      .seat(0)
      .library('Forest', 'Forest', 'Forest')
      .battlefield(HELLKITE.name)
      .seat(1)
      .library('Forest', 'Forest', 'Forest')
      .battlefield(BEARS)
      .seat(2)
      .library('Forest', 'Forest', 'Forest')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();

  test('a creature attacking another opponent has double strike', () => {
    const g = game();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(BEARS, { player: 2 });
    g.expect.derived(BEARS, { keywords: ['doubleStrike'] });
  });

  test('a creature attacking you does not', () => {
    const g = game();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(BEARS, { player: 0 });
    g.expect.derived(BEARS, { keywords: [] });
  });
});
