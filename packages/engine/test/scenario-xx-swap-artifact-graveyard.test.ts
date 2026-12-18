// The shape of Goblin Welder: "{T}: Choose target artifact a player controls and target artifact card in that player's graveyard. If both targets are still legal as this ability
// resolves, that player sacrifices the artifact and returns the artifact card to the battlefield." A graveyard card target with `sameControllerAs` (the card's graveyard is the
// player's who controls the first target) and the condition `allTargetsLegal`.
// Pins: CR 115.1 and 109.4 (whose graveyard), CR 608.2b (targets checked again as it resolves; ruling 2008-08-01: with either target illegal nothing happens), CR 701.21a (only the
// controller sacrifices a permanent), CR 110.2a (the card returns under its owner's control, the player who returns it). The cards are SYNTHETIC
// (src/cards/fixtures/synthetic-same-controller.ts, synthetic-mana-plus.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { twoSeatGame } from './two-seat-helpers';

const SWAPPER = 'SYNTHETIC Scrap Swapper';
const SMASH = 'SYNTHETIC Artifact Smash';
const OLD = 'Sol Ring';
const NEW = 'SYNTHETIC Trinket 2';

test('the card is valid', () => {
  expect(validateCard(syntheticCard(SWAPPER))).toEqual([]);
});

describe("swap an artifact with an artifact card of the same player's graveyard", () => {
  test('your own: the artifact is sacrificed and the card returns under your control', () => {
    const g = twoSeatGame((b) => b.battlefield(SWAPPER, OLD).graveyard(NEW));
    g.act(0).activate(SWAPPER, { targets: [OLD, NEW] });
    g.passAll();
    g.expect.zone(OLD, 'graveyard');
    g.expect.zone(NEW, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test("an opponent's: that player sacrifices it and returns their card, under their control", () => {
    const g = twoSeatGame(
      (b) => b.battlefield(SWAPPER),
      (b) => b.battlefield(OLD).graveyard(NEW),
    );
    g.act(0).activate(SWAPPER, { targets: [OLD, NEW] });
    g.passAll();
    g.expect.zone(OLD, 'graveyard', { seat: 1 });
    g.expect.zone(NEW, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test("a card of another player's graveyard is not a legal second target", () => {
    const g = twoSeatGame(
      (b) => b.battlefield(SWAPPER).graveyard(NEW),
      (b) => b.battlefield(OLD),
    );
    g.expect.illegal(0, { activate: SWAPPER });
  });

  test('with the artifact gone before it resolves, nothing returns', () => {
    const g = twoSeatGame(
      (b) => b.battlefield(SWAPPER, OLD).graveyard(NEW),
      (b) => b.hand(SMASH).battlefield('Mountain'),
    );
    g.act(0).activate(SWAPPER, { targets: [OLD, NEW] });
    g.pass();
    g.act(1).cast(SMASH, { pay: true, targets: [OLD] });
    g.passAll();
    g.passAll();
    g.expect.zone(OLD, 'graveyard');
    g.expect.zone(NEW, 'graveyard');
    g.expect.invariants();
  });
});
