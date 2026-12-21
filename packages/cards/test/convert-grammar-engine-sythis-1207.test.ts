// Sythis deck (issue 1207): the five cards the engine could not run. Each is the real card of the golden corpus; the other cards are SYNTHETIC (named so).
// Run through applyAction, with three seats, so that no card assumes a single opponent.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const ARCHIVIST = real('Elvish Archivist');
const SHRINE = parsed('SYNTHETIC Sythis Shrine', 'Enchantment', '', { manaCost: '{G}' });
const ALTAR = parsed('SYNTHETIC Sythis Altar', 'Enchantment', '', { manaCost: '{G}' });

describe('Elvish Archivist: "Whenever one or more enchantments you control enter, draw a card. This ability triggers only once each turn." (CR 603.2c, 603.2h)', () => {
  function game() {
    return scenario({ seats: 3 })
      .define(ARCHIVIST)
      .define(SHRINE)
      .define(ALTAR)
      .seat(0)
      .battlefield(ARCHIVIST.name)
      .battlefield('Forest', { count: 2 })
      .hand(SHRINE.name, ALTAR.name)
      .library('Plains', { count: 5 })
      .seat(1)
      .hand(SHRINE.name)
      .battlefield('Forest')
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('an enchantment of yours that enters draws a card, and only once each turn', () => {
    const g = game();
    g.act(0).cast(SHRINE.name, { pay: true });
    g.passAll();
    g.expect.zone(SHRINE.name, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 2);
    g.expect.librarySize(0, 4);
    g.act(0).cast(ALTAR.name, { pay: true });
    g.passAll();
    g.expect.zone(ALTAR.name, 'battlefield', { seat: 0 });
    g.expect.stack([]);
    g.expect.handSize(0, 1);
    g.expect.librarySize(0, 4);
    g.expect.invariants();
  });
});

const GIFT = real("Evershrike's Gift");
const OX = parsed('SYNTHETIC Sythis Ox', 'Creature — Ox', '', {
  manaCost: '{2}{G}',
  power: '3',
  toughness: '3',
});

describe(`Evershrike's Gift: "{1}{W}, Blight 2: Return this card from your graveyard to your hand. Activate only as a sorcery." (CR 113.6b, 701.68a, 602.5d)`, () => {
  function game(withOx: boolean, active: 0 | 1 = 0) {
    const b = scenario({ seats: 3 })
      .define(GIFT)
      .define(OX)
      .seat(0)
      .graveyard(GIFT.name)
      .battlefield('Plains', { count: 3 });
    if (withOx) b.battlefield(OX.name);
    return b.seat(1).battlefield(OX.name).seat(2).at('precombatMain', { active }).build();
  }

  test('blighting a creature of yours returns the card to your hand', () => {
    const g = game(true);
    g.expect.legal(0, { activate: GIFT.name });
    g.act(0).activate(GIFT.name, { pay: true });
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(OX.name);
    g.passAll();
    g.expect.zone(GIFT.name, 'hand', { seat: 0 });
    g.expect.counters({ name: OX.name, seat: 0 }, { '-1/-1': 2 });
    g.expect.pt({ name: OX.name, seat: 0 }, 1, 1);
    g.expect.counters({ name: OX.name, seat: 1 }, {});
    g.expect.invariants();
  });

  test('with no creature of yours to blight, it cannot be activated', () => {
    const g = game(false);
    g.expect.illegal(0, { activate: GIFT.name });
  });

  test("only as a sorcery: not during another player's turn", () => {
    const g = game(true, 1);
    g.pass(1).pass(2);
    g.expect.pending('priority', 0);
    g.expect.illegal(0, { activate: GIFT.name });
  });

  test('cast from the hand, it gives the enchanted creature +1/+0 and flying', () => {
    const g = scenario({ seats: 3 })
      .define(GIFT)
      .define(OX)
      .seat(0)
      .hand(GIFT.name)
      .battlefield('Plains')
      .battlefield(OX.name)
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(GIFT.name, { targets: [{ name: OX.name, seat: 0 }], pay: true });
    g.passAll();
    g.expect.attached(GIFT.name, OX.name);
    g.expect.pt(OX.name, 4, 3);
    g.expect.derived(OX.name, { keywords: ['flying'] });
  });
});
