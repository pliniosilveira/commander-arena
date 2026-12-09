// Battle Screech (Rebellion Rising deck): the REAL Oracle text goes through the grammar with no override and is played through applyAction.
// "Flashback—Tap three untapped white creatures you control." is a flashback cost that taps permanents (CR 118.3, 118.9, 702.34a): the creatures are
// chosen as the spell is cast, after the targets (CR 601.2c, 601.2h), the card is exiled whenever it leaves the stack, and nothing else is paid.
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SCREECH = 'Battle Screech';
const ANGEL = 'Serra Angel';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const screech = real(SCREECH);

const flashbacks = (g: { state: Parameters<typeof getLegalActions>[0] }) =>
  getLegalActions(g.state, 0).filter(
    (a) => a.kind === 'castSpell' && a.alternative === 'flashback',
  );

function start(whites: readonly string[]) {
  return scenario()
    .define(screech)
    .seat(0)
    .library(...LIBRARY)
    .graveyard(SCREECH)
    .battlefield(...whites, BEARS)
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('Battle Screech: "Flashback—Tap three untapped white creatures you control."', () => {
  test('the card is valid and the flashback cost taps three white creatures', () => {
    expect(validateCard(screech)).toEqual([]);
    const flashback = screech.faces[0]?.abilities.find(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'flashback',
    );
    expect(flashback).toMatchObject({
      keyword: { cost: [{ kind: 'tapPermanents', count: 3, filter: { colors: ['W'] } }] },
    });
  });

  test('cast from the graveyard with no mana, three white creatures tapped, two Birds, the card is exiled', () => {
    const g = start([ANGEL, ANGEL, ANGEL]);
    g.act(0).cast(SCREECH, { alternative: 'flashback', pay: true });
    g.passAll();
    expect(g.find({ name: 'Bird', zone: 'battlefield', seat: 0 })).toHaveLength(2);
    expect(
      g.find({ name: ANGEL, zone: 'battlefield', seat: 0 }).filter((o) => o.tapped === true),
    ).toHaveLength(3);
    expect(
      g.find({ name: BEARS, zone: 'battlefield', seat: 0 }).filter((o) => o.tapped === true),
    ).toHaveLength(0);
    expect(g.find({ name: SCREECH, zone: 'exile', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: SCREECH, zone: 'graveyard', seat: 0 })).toHaveLength(0);
    g.expect.invariants();
  });

  test('with more white creatures than three the caster chooses which are tapped', () => {
    const g = start([ANGEL, ANGEL, ANGEL, ANGEL]);
    g.act(0).cast(SCREECH, { alternative: 'flashback' });
    g.act(0).choosePermanents(
      { name: ANGEL, nth: 0 },
      { name: ANGEL, nth: 1 },
      { name: ANGEL, nth: 3 },
    );
    g.passAll();
    expect(
      g.find({ name: ANGEL, zone: 'battlefield', seat: 0 }).filter((o) => o.tapped === true),
    ).toHaveLength(3);
    expect(
      g.find({ name: ANGEL, zone: 'battlefield', seat: 0 }).filter((o) => o.tapped === false),
    ).toHaveLength(1);
  });

  test('two white creatures and a green one is not enough: not offered and cannot be cast', () => {
    const g = start([ANGEL, ANGEL]);
    expect(flashbacks(g)).toEqual([]);
    expect(g.act(0).try.cast(SCREECH, { alternative: 'flashback' }).ok).toBe(false);
  });

  test('with three untapped white creatures it is offered', () => {
    const g = start([ANGEL, ANGEL, ANGEL]);
    expect(flashbacks(g)).toHaveLength(1);
  });
});
