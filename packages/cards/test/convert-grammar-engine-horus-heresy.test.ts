// The Horus Heresy, chapters II and III (The Ruinous Powers deck): "Draw a card for each creature you control but don't own." (`amount.for-each` with `notOwnedByYou`, CR 108.3,
// 109.4) and "Starting with you, each player chooses a creature. Destroy each creature chosen this way." (`effect.starting-with-you-each-player-chooses-destroy`, CR 101.4, 608.2d,
// 701.8), run through applyAction with three seats. The spells are SYNTHETIC (named so) with the real Oracle sentences, cast as sorceries.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const DRAW = parsed(
  'SYNTHETIC Horus Draw',
  'Sorcery',
  "Draw a card for each creature you control but don't own.",
  { manaCost: '{U}' },
);
const CHOOSE = parsed(
  'SYNTHETIC Horus Choose',
  'Sorcery',
  'Starting with you, each player chooses a creature. Destroy each creature chosen this way.',
  { manaCost: '{B}' },
);
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 6 }, () => 'Swamp');

describe('the lowering', () => {
  test('the draw counts the creatures the controller controls and does not own', () => {
    expect(JSON.stringify(DRAW.faces[0]?.spell?.effect)).toContain('"notOwnedByYou":true');
  });

  test('each player chooses one creature of any player, the controller first, and the chosen ones are destroyed', () => {
    expect(CHOOSE.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseObjects',
          filter: { types: ['creature'] },
          count: 1,
          exactly: true,
          perPlayer: true,
          startingWithYou: true,
        },
        { kind: 'destroy', objects: { kind: 'chosen' } },
      ],
    });
  });
});

describe('Chapter II: a card for each creature you control but don’t own (CR 108.3)', () => {
  test('draws one card for each stolen creature, none for the ones you own or another player controls', () => {
    const g = scenario({ seats: 3 })
      .define(DRAW)
      .seat(0)
      .library(...LIBRARY)
      .hand(DRAW.name)
      .pool('U')
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ANGEL, { controller: 0 })
      .battlefield(ELVES, { controller: 0 })
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ELVES, { controller: 1 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DRAW.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('draws nothing when you control only your own creatures', () => {
    const g = scenario({ seats: 3 })
      .define(DRAW)
      .seat(0)
      .library(...LIBRARY)
      .hand(DRAW.name)
      .pool('U')
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DRAW.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
  });
});

describe('Chapter III: each player chooses a creature, starting with you (CR 101.4, 608.2d)', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(CHOOSE)
      .seat(0)
      .hand(CHOOSE.name)
      .pool('B')
      .battlefield(ANGEL)
      .battlefield(BEARS)
      .seat(1)
      .battlefield(ELVES)
      .battlefield(BEARS)
      .seat(2)
      .battlefield(ANGEL)
      .at('precombatMain', { active: 0 })
      .build();

  test('the caster chooses first, then seat 1, then seat 2; every creature chosen is destroyed, the others stay', () => {
    const g = build();
    g.act(0).cast(CHOOSE.name, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents({ name: ANGEL, seat: 2 });
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents({ name: BEARS, seat: 1 });
    g.expect.pending('choosePermanent', 2);
    g.act(2).choosePermanents({ name: ELVES, seat: 1 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 2 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature chosen by two players is destroyed once, and a player may choose their own', () => {
    const g = build();
    g.act(0).cast(CHOOSE.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: ANGEL, seat: 0 });
    g.act(1).choosePermanents({ name: ANGEL, seat: 0 });
    g.act(2).choosePermanents({ name: ANGEL, seat: 2 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { count: 2 });
  });

  test('with no creature on the battlefield nobody is asked', () => {
    const g = scenario({ seats: 3 })
      .define(CHOOSE)
      .seat(0)
      .hand(CHOOSE.name)
      .pool('B')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(CHOOSE.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('choosePermanent');
    g.expect.zone(CHOOSE.name, 'graveyard', { seat: 0 });
  });
});
