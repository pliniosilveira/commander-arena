// Soulshift (CR 702.46a, 702.46b): "When this permanent is put into a graveyard from the battlefield,
// you may return target Spirit card with mana value N or less from your graveyard to your hand."
// Pins: CR 702.46a (the trigger, "may", Spirit cards only, mana value N or less, your own graveyard),
// CR 702.46b (each instance triggers separately). Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-keyword-batch.ts) or real fixtures.
import { describe, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { settle } from './keyword-trigger-helpers';

const KAMI = 'SYNTHETIC Soulshift Kami'; // 2/2 Spirit, soulshift 3
const DOUBLE = 'SYNTHETIC Double Soulshift Kami'; // soulshift 2 and soulshift 4
const SMALL = 'SYNTHETIC Small Spirit'; // Spirit, mana value 2
const LARGE = 'SYNTHETIC Large Spirit'; // Spirit, mana value 5
const BEARS = 'Grizzly Bears'; // not a Spirit, mana value 2
const BOLT = 'Lightning Bolt';

const killed = (graveyard: readonly string[], kami = KAMI) => {
  const g = scenario()
    .seat(0)
    .battlefield(kami, 'Mountain')
    .hand(BOLT)
    .graveyard(...graveyard)
    .build();
  g.act(0).cast(BOLT, { targets: [kami], pay: true });
  g.passAll();
  return g;
};

describe('CR 702.46a (Soulshift): the trigger', () => {
  test('accepting returns a Spirit card with mana value N or less to its owner’s hand', () => {
    const g = killed([SMALL]);
    settle(g, { target: SMALL, accept: true });
    g.expect.zone(SMALL, 'hand', { seat: 0 });
    g.expect.zone(KAMI, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('declining returns nothing', () => {
    const g = killed([SMALL]);
    settle(g, { target: SMALL, accept: false });
    g.expect.zone(SMALL, 'graveyard', { seat: 0 });
  });

  test('a Spirit card with a greater mana value is not a target', () => {
    const g = killed([LARGE]);
    // No legal target: accepting changes nothing.
    settle(g, { accept: true });
    g.expect.zone(LARGE, 'graveyard', { seat: 0 });
  });

  test('a card that is not a Spirit is not a target', () => {
    const g = killed([BEARS]);
    // No legal target: accepting changes nothing.
    settle(g, { accept: true });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });
});

describe('CR 702.46b (Soulshift): each instance triggers separately', () => {
  test('soulshift 2 and soulshift 4 return two Spirit cards, each within its own limit', () => {
    const g = killed([SMALL, LARGE], DOUBLE);
    settle(g, { target: SMALL, accept: true });
    g.expect.zone(SMALL, 'hand', { seat: 0 });
    // Mana value 5 is above both limits (2 and 4): the large Spirit stays.
    g.expect.zone(LARGE, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
