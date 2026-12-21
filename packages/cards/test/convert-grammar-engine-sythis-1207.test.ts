// Sythis deck (issue 1207): the five cards the engine could not run. Each is the real card of the golden corpus; the other cards are SYNTHETIC (named so).
// Run through applyAction, with three seats, so that no card assumes a single opponent.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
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

const MOUNTAIN_KING = real("The Mountain-king's Return");
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('The Mountain-king\'s Return: "I — Recruit." (CR 701.70a, 714.2b)', () => {
  function game(top: string) {
    return scenario({ seats: 3 })
      .define(MOUNTAIN_KING)
      .define(OX)
      .seat(0)
      .hand(MOUNTAIN_KING.name, 'Island')
      .battlefield('Plains', { count: 3 })
      .library(top, ...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  }

  function castAndRecruit(g: ReturnType<typeof game>, discard: string) {
    g.act(0).cast(MOUNTAIN_KING.name, { pay: true });
    g.passAll();
    g.expect.zone(MOUNTAIN_KING.name, 'battlefield', { seat: 0 });
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(discard);
    g.expect.zone('Island', 'hand', { seat: 0 });
  }

  test('chapter I draws, then discards; a nonland card discarded makes a 1/1 white Human Soldier', () => {
    const g = game(OX.name);
    castAndRecruit(g, OX.name);
    g.expect.zone(OX.name, 'graveyard', { seat: 0 });
    g.expect.zone('Human Soldier', 'battlefield', { seat: 0 });
    g.expect.pt('Human Soldier', 1, 1);
    g.expect.invariants();
  });

  test('a land discarded makes no token', () => {
    const g = game('Forest');
    castAndRecruit(g, 'Forest');
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.noObject('Human Soldier');
  });

  test('chapter II returns the discarded creature card, chapter III puts a counter on a creature', () => {
    const g = game(OX.name);
    castAndRecruit(g, OX.name);
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    if (g.state.pending?.kind === 'targets') {
      g.act(0).chooseTargets({ name: OX.name, zone: 'graveyard', seat: 0 });
    }
    g.passAll();
    g.expect.zone(OX.name, 'battlefield', { seat: 0 });
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    // "up to one target creature": the Ox, among the Ox and the Human Soldier.
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets(OX.name);
    g.passAll();
    g.expect.counters(OX.name, { '+1/+1': 1 });
    g.expect.zone(MOUNTAIN_KING.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

const FINNEAS = real('Finneas, Ace Archer');
const RABBIT = parsed('SYNTHETIC Sythis Rabbit', 'Creature — Rabbit', '', {
  manaCost: '{1}{W}',
  power: '2',
  toughness: '2',
});
const MUSTER = parsed(
  'SYNTHETIC Sythis Muster',
  'Sorcery',
  'Create a 1/1 white Human Soldier creature token.',
  { manaCost: '{W}' },
);

describe('Finneas, Ace Archer: "Whenever Finneas attacks, put a +1/+1 counter on each other creature you control that\'s a token or a Rabbit. Then if creatures you control have total power 10 or greater, draw a card." (CR 111.1, 205.3m, 608.2c)', () => {
  /** Seat 0 makes a Human Soldier token, then attacks seat 2 with Finneas alone. */
  function attack(withOx: boolean) {
    const b = scenario({ seats: 3 })
      .define(FINNEAS)
      .define(RABBIT)
      .define(OX)
      .define(MUSTER)
      .seat(0)
      .battlefield(FINNEAS.name, RABBIT.name)
      .battlefield('Plains')
      .hand(MUSTER.name)
      .library(...LIBRARY);
    if (withOx) b.battlefield(OX.name);
    const g = b
      .seat(1)
      .battlefield(RABBIT.name)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MUSTER.name, { pay: true });
    g.passAll();
    g.expect.zone('Human Soldier', 'battlefield', { seat: 0 });
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: FINNEAS.name, seat: 0 }], { player: 2 });
    g.passAll();
    return g;
  }

  test('the tokens and Rabbits of yours get a counter, other creatures do not; total power 10 draws a card', () => {
    const g = attack(true);
    g.expect.counters({ name: RABBIT.name, seat: 0 }, { '+1/+1': 1 });
    g.expect.counters('Human Soldier', { '+1/+1': 1 });
    g.expect.counters(OX.name, {});
    g.expect.counters(FINNEAS.name, {});
    g.expect.counters({ name: RABBIT.name, seat: 1 }, {});
    // Finneas 2 + Rabbit 3 + Human Soldier 2 + Ox 3 = 10.
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('below total power 10, no card is drawn', () => {
    const g = attack(false);
    g.expect.counters({ name: RABBIT.name, seat: 0 }, { '+1/+1': 1 });
    // Finneas 2 + Rabbit 3 + Human Soldier 2 = 7.
    g.expect.handSize(0, 0);
  });
});

const GREATNESS = real('In Search of Greatness');
const ELK = parsed('SYNTHETIC Sythis Elk', 'Creature — Elk', '', {
  manaCost: '{3}{G}',
  power: '4',
  toughness: '4',
});
const BOAR = parsed('SYNTHETIC Sythis Boar', 'Creature — Boar', '', {
  manaCost: '{4}{G}',
  power: '5',
  toughness: '5',
});
const RITE = parsed('SYNTHETIC Sythis Rite', 'Sorcery', 'You gain 4 life.', {
  manaCost: '{3}{W}',
});

describe('In Search of Greatness: "At the beginning of your upkeep, you may cast a permanent spell from your hand with mana value equal to 1 plus the greatest mana value among other permanents you control without paying its mana cost. If you don\'t, scry 1." (CR 202.3, 608.2c, 608.2g, 110.4b)', () => {
  test('the limit is a sum of a number and the greatest mana value of a group; a part that reads a target is refused', () => {
    expect(validateCard(GREATNESS)).toEqual([]);
    const text = JSON.stringify(GREATNESS);
    expect(text).toContain('"manaValueAtMost":{"kind":"sum","of":[1,{"kind":"aggregate"');
    const withTarget = JSON.parse(
      text.replace(
        '"of":[1,{"kind":"aggregate"',
        '"of":[{"kind":"countersOn","of":{"kind":"target","id":"t"},"counter":"+1/+1"},{"kind":"aggregate"',
      ),
    ) as CardDefinition;
    expect(validateCard(withTarget).some((i) => i.path.endsWith('manaValueAtMost'))).toBe(true);
  });

  /** Seat 0 controls the enchantment and an Ox (mana value 3), so the spell must have mana value 4; the upkeep trigger is on the stack. */
  function upkeep(hand: readonly string[]) {
    const g = scenario({ seats: 3 })
      .define(GREATNESS)
      .define(OX)
      .define(ELK)
      .define(BOAR)
      .define(RITE)
      .seat(0)
      .battlefield(GREATNESS.name, OX.name)
      .hand(...hand)
      .library('Forest', 'Plains', ...LIBRARY)
      .seat(1)
      .battlefield(ELK.name)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep');
    return g;
  }

  test('a permanent spell with mana value 1 more than the greatest among your other permanents is cast for free, and there is no scry', () => {
    const g = upkeep([ELK.name, BOAR.name, OX.name, RITE.name]);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    // Mana value 5 (one too many), 3 (the Ox's own) and a sorcery of mana value 4 are not offered.
    for (const other of [BOAR.name, OX.name, RITE.name]) {
      expect(() => g.act(0).chooseCards({ name: other, zone: 'hand', seat: 0 })).toThrow();
    }
    g.act(0).chooseCards({ name: ELK.name, zone: 'hand', seat: 0 });
    g.expect.noEvent({ kind: 'scry' });
    g.passAll();
    g.expect.zone(ELK.name, 'battlefield', { seat: 0 });
    g.expect.zone(BOAR.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('declining the cast scries 1', () => {
    const g = upkeep([ELK.name]);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards();
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: [], other: ['Forest'] });
    g.passAll();
    g.expect.zone(ELK.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('with no spell of the right mana value in hand, it scries 1', () => {
    const g = upkeep([BOAR.name, RITE.name]);
    g.passAll();
    if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards();
    g.expect.pending('arrangeCards', 0);
  });

  test('its own mana value is not counted: with only lands besides it, a spell of mana value 1 is offered, not one of 3', () => {
    const g = scenario({ seats: 3 })
      .define(GREATNESS)
      .define(OX)
      .define(SHRINE)
      .seat(0)
      .battlefield(GREATNESS.name, 'Forest')
      .hand(SHRINE.name, OX.name)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep');
    g.passAll();
    g.expect.pending('chooseCards', 0);
    expect(() => g.act(0).chooseCards({ name: OX.name, zone: 'hand', seat: 0 })).toThrow();
    g.act(0).chooseCards({ name: SHRINE.name, zone: 'hand', seat: 0 });
    g.passAll();
    g.expect.zone(SHRINE.name, 'battlefield', { seat: 0 });
  });
});
