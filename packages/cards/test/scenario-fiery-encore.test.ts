// Fiery Encore (Prismari Performance commander deck, group E): a sorcery whose first sentence discards then draws, followed by the reflexive triggered ability
// "When you discard a nonland card this way, ~ deals damage equal to that card's mana value to target creature or planeswalker" (CR 603.12, 701.9, 202.3, 608.2c)
// and storm (CR 702.40a). The text is the card's real Oracle text as the deck-support issue gave it; it is built here through the grammar only (no override) as a
// SYNTHETIC stored card because this corpus snapshot does not hold the card. Pins: a land discard makes no ability; a nonland discard makes one that targets as it goes on the
// stack and deals the discarded card's mana value; an empty hand still draws and deals nothing; each storm copy discards, draws and triggers on its own. Three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const ORACLE =
  "Discard a card, then draw a card. When you discard a nonland card this way, Fiery Encore deals damage equal to that card's mana value to target creature or planeswalker.\nStorm (When you cast this spell, copy it for each spell cast before it this turn.)";

const imported = parseOnly(
  syntheticCard({
    name: 'Fiery Encore',
    manaCost: '{2}{R}',
    typeLine: 'Sorcery',
    oracleText: ORACLE,
  }),
);
const ENCORE = imported.definition;
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears'; // mana value 2
const SPIDER = 'Giant Spider'; // 2/4
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

describe('Fiery Encore, the real text through the grammar', () => {
  test('is supported with no unparsed ability', () => {
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
  });

  test('a spell with no discard before "When you discard a nonland card this way" stays unsupported', () => {
    const text = (first: string) =>
      `${first} When you discard a nonland card this way, ~ deals damage equal to that card's mana value to target creature or planeswalker.`.replaceAll(
        '~',
        'Fake Encore',
      );
    for (const first of ['Draw a card.', 'Target player discards a card.']) {
      const bad = parseOnly(
        syntheticCard({
          name: 'Fake Encore',
          manaCost: '{2}{R}',
          typeLine: 'Sorcery',
          oracleText: text(first),
        }),
      );
      expect(bad.support.status, first).toBe('unsupported');
    }
  });

  const build = (hand: readonly string[]) =>
    scenario({ seats: 3 })
      .define(ENCORE)
      .seat(0)
      .library(...LIBRARY)
      .hand(...hand)
      .battlefield('Mountain', { count: 6 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'their spider' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'third spider' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('discarding a nonland card deals its mana value to the target chosen as the ability goes on the stack', () => {
    const g = build(['Fiery Encore', BEARS, 'Plains']);
    g.act(0).cast('Fiery Encore', { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: BEARS, seat: 0, zone: 'hand', nth: 0 });
    // The draw happened first; the reflexive ability waits for a target (CR 603.3d).
    g.expect.handSize(0, 2);
    g.act(0).chooseTargets('their spider');
    g.passAll();
    g.expect.damage('their spider', 2);
    g.expect.damage('third spider', 0);
  });

  test('discarding a land makes no ability: nothing is asked and no damage is dealt', () => {
    const g = build(['Fiery Encore', BEARS, 'Plains']);
    g.act(0).cast('Fiery Encore', { pay: true });
    g.passAll();
    g.act(0).chooseCards('Plains');
    g.expect.stack([]);
    g.expect.damage('their spider', 0);
    g.expect.damage('third spider', 0);
    expect(g.legalActions(0).some((a) => a.kind === 'chooseTargets')).toBe(false);
  });

  test('with no card in hand the controller only draws, and no damage is dealt', () => {
    const g = build(['Fiery Encore']);
    g.act(0).cast('Fiery Encore', { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.stack([]);
    g.expect.damage('their spider', 0);
  });

  test('storm: each copy discards, draws and triggers on its own, one at a time', () => {
    const g = build(['Fiery Encore', BOLT, BEARS, BEARS, 'Plains']);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast('Fiery Encore', { pay: true });
    g.passAll(); // the storm trigger: one copy for the Bolt
    // The copy resolves first: discard a Bears, then pick the spider.
    g.act(0).chooseCards({ name: BEARS, seat: 0, zone: 'hand', nth: 0 });
    g.act(0).chooseTargets('their spider');
    g.passAll();
    g.expect.damage('their spider', 2);
    // The original resolves next, and its discard is its own: another Bears, another target.
    g.passAll();
    g.act(0).chooseCards({ name: BEARS, seat: 0, zone: 'hand', nth: 0 });
    g.act(0).chooseTargets('third spider');
    g.passAll();
    g.expect.damage('their spider', 2);
    g.expect.damage('third spider', 2);
  });
});
