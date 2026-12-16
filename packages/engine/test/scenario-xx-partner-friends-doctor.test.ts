// CR 702.124i ("Partner—Friends forever") and CR 702.124m ("Doctor's companion"): deck-construction abilities with no effect in a game. The card validates, plays as the creature it is and
// has the keyword; whether it can be a commander with another card is `packages/cards`' check (D-053). The cards are SYNTHETIC and defined here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const FRIEND = 'SYNTHETIC Friend Forever';
const COMPANION = 'SYNTHETIC Doctor Companion';
const friend = singleFace({
  name: FRIEND,
  manaCost: ['2', 'G'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 3,
  toughness: 2,
  oracleText: 'Partner—Friends forever',
  abilities: [{ kind: 'keyword', keyword: { kind: 'partnerFriendsForever' } }],
});
const companion = singleFace({
  name: COMPANION,
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText: 'Doctor’s companion',
  abilities: [{ kind: 'keyword', keyword: { kind: 'doctorsCompanion' } }],
});

describe('Partner—Friends forever and Doctor’s companion: accepted, no effect in the game', () => {
  test('the cards validate', () => {
    expect(validateCard(friend)).toEqual([]);
    expect(validateCard(companion)).toEqual([]);
  });

  test('they play as vanilla creatures with the keyword', () => {
    const g = scenario()
      .seat(0)
      .define(friend)
      .define(companion)
      .battlefield(FRIEND, COMPANION)
      .seat(1)
      .build();
    g.expect.pt(FRIEND, 3, 2);
    g.expect.pt(COMPANION, 2, 2);
    g.expect.derived(FRIEND, { keywords: ['partnerFriendsForever'] });
    g.expect.derived(COMPANION, { keywords: ['doctorsCompanion'] });
    g.expect.invariants();
  });

  test('casting one from the hand changes nothing else about the game', () => {
    const g = scenario()
      .seat(0)
      .define(friend)
      .hand(FRIEND)
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(1)
      .at('precombatMain')
      .build();
    g.act(0).cast(FRIEND, { pay: true });
    g.passAll();
    g.expect.zone(FRIEND, 'battlefield', { seat: 0 });
    g.expect.life(0, 40);
    g.expect.life(1, 40);
  });
});
