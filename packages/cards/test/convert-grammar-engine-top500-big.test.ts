// Spell halves of three modal double-faced cards, run as written (the top-500 batch). Each group imports a SYNTHETIC card through the grammar (never through a fixture), defines it
// in an engine scenario and plays it through applyAction. Every card name starts with "SYNTHETIC"; the wording of each text is that of the real card, taken from the card data
// that the Scryfall lookup workflow fetched. No real card's text is claimed beyond that.
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

// ---- Sink into Stupor: "Return target spell or nonland permanent an opponent controls to its owner's hand." (CR 115.1, 405.1, 109.4, 400.3)

const SINK = parsed(
  'SYNTHETIC Parsed Sink',
  'Instant',
  "Return target spell or nonland permanent an opponent controls to its owner's hand.",
  { manaCost: '{1}{U}{U}', colors: ['U'] },
);

describe('"Return target spell or nonland permanent an opponent controls to its owner\'s hand."', () => {
  const start = (active: 0 | 1) =>
    scenario()
      .seat(0)
      .life(20)
      .define(SINK)
      .hand(SINK.name, 'Unsummon')
      .battlefield('Island', 'Island', 'Island', 'Grizzly Bears', 'Forest')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .hand('Unsummon')
      .battlefield('Island', 'Serra Angel', 'Mountain')
      .library(...FILLER)
      .at('precombatMain', { active, turn: 1 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(SINK)).toEqual([]);
  });

  test("a nonland permanent an opponent controls goes to its owner's hand", () => {
    const g = start(0);
    g.act(0).cast(SINK.name, { targets: [{ name: ANGEL, seat: 1 }], pay: true });
    g.passAll();
    g.expect.zone(ANGEL, 'hand', { seat: 1 });
    g.expect.invariants();
  });

  test("a spell an opponent controls goes back to its owner's hand and does nothing", () => {
    const g = start(1);
    g.act(1).cast('Unsummon', { targets: [{ name: ANGEL, seat: 1 }], pay: true });
    g.pass();
    g.act(0).cast(SINK.name, { targets: [{ name: 'Unsummon', zone: 'stack' }], pay: true });
    g.passAll();
    g.expect.zone('Unsummon', 'hand', { seat: 1 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('a land of the opponent, a permanent of your own and your own spell are not targets', () => {
    const g = start(0);
    expect(() =>
      g.act(0).cast(SINK.name, { targets: [{ name: 'Mountain', seat: 1 }], pay: true }),
    ).toThrow();
    expect(() =>
      g.act(0).cast(SINK.name, { targets: [{ name: BEARS, seat: 0 }], pay: true }),
    ).toThrow();
  });
});

// ---- Malakir Rebirth: "Choose target creature. You lose 2 life. Until end of turn, that creature gains \"When this creature dies, return it to the battlefield tapped under its
// owner's control.\"" (CR 611.2a, 613.1f, 603.6c, 400.7, 110.2a)

const REBIRTH = parsed(
  'SYNTHETIC Parsed Rebirth',
  'Instant',
  'Choose target creature. You lose 2 life. Until end of turn, that creature gains "When ~ dies, return it to the battlefield tapped under its owner\'s control."',
  { manaCost: '{B}', colors: ['B'] },
);

describe('"Choose target creature. You lose 2 life. Until end of turn, that creature gains \\"When ~ dies, return it ...\\""', () => {
  const start = () =>
    scenario()
      .seat(0)
      .life(20)
      .define(REBIRTH)
      .hand(REBIRTH.name, BOLT)
      .battlefield('Swamp', 'Mountain', 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(REBIRTH)).toEqual([]);
  });

  test('you lose 2 life and the creature that dies this turn returns tapped', () => {
    const g = start();
    g.act(0).cast(REBIRTH.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.life(0, 18);
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.tapped(BEARS);
    g.expect.invariants();
  });

  test('without the spell the creature dies for good', () => {
    const g = start();
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('the ability is gone after the turn ends', () => {
    const g = start();
    g.act(0).cast(REBIRTH.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 18);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });
});

// ---- Disciple of Freyalise: "When this creature enters, you may sacrifice another creature. If you do, you gain X life and draw X cards, where X is that creature's power." (CR 107.3c,
// 608.2c, 608.2h, 701.21a)

const DISCIPLE = parsed(
  'SYNTHETIC Parsed Disciple',
  'Creature — Elf Druid',
  "When ~ enters, you may sacrifice another creature. If you do, you gain X life and draw X cards, where X is that creature's power.",
  { manaCost: '{3}{G}{G}{G}', colors: ['G'], power: '3', toughness: '3' },
);

describe('"When ~ enters, you may sacrifice another creature. If you do, you gain X life and draw X cards, where X is that creature\'s power."', () => {
  const start = () =>
    scenario()
      .seat(0)
      .life(20)
      .define(DISCIPLE)
      .hand(DISCIPLE.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', ANGEL, BEARS)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(DISCIPLE)).toEqual([]);
  });

  test('X is the power of the creature that was sacrificed', () => {
    const g = start();
    g.act(0).cast(DISCIPLE.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents(ANGEL);
    g.passAll();
    g.expect.life(0, 24);
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 4);
    g.expect.invariants();
  });

  test('a creature of power 2 gives 2', () => {
    const g = start();
    g.act(0).cast(DISCIPLE.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    g.expect.life(0, 22);
    g.expect.handSize(0, 2);
  });

  test('declining sacrifices nothing and gains and draws nothing', () => {
    const g = start();
    g.act(0).cast(DISCIPLE.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.life(0, 20);
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 0);
  });
});

// ---- Bolas's Citadel: "You may play lands and cast spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost."
// (CR 305.1, 601.3, 401.5, 118.9, 119.4, 202.3: a spell on top of the library is cast for life equal to its mana value and never for its mana cost, at its own timing, in any turn.)

const CITADEL = parsed(
  'SYNTHETIC Parsed Citadel',
  'Legendary Artifact',
  'You may look at the top card of your library any time.\nYou may play lands and cast spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.\n{T}, Sacrifice ten nonland permanents: Each opponent loses 10 life.',
  { manaCost: '{3}{B}{B}{B}', colors: ['B'] },
);

describe('"You may play lands and cast spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost."', () => {
  const start = (top: string, active: 0 | 1 = 0) =>
    scenario()
      .seat(0)
      .life(20)
      .define(CITADEL)
      .battlefield(CITADEL.name, 'Mountain')
      .library(top, 'Plains', 'Plains', 'Plains')
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active, turn: 1 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(CITADEL)).toEqual([]);
  });

  const top = (name: string) => ({ name, zone: 'library', seat: 0 }) as const;

  test('the top spell is cast for life equal to its mana value, with no mana paid', () => {
    const g = start(ANGEL);
    g.act(0).cast(top(ANGEL), { alternative: 'lifeForMana' });
    g.expect.life(0, 15);
    g.expect.zone(ANGEL, 'stack', { seat: 0 });
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the top spell is not cast for its mana cost', () => {
    const g = start(BEARS);
    expect(g.act(0).try.cast(top(BEARS)).ok).toBe(false);
    expect(g.act(0).try.cast(top(BEARS), { alternative: 'lifeForMana' }).ok).toBe(true);
  });

  test('the top land is played', () => {
    const g = start('Forest');
    g.act(0).playLand('Forest');
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
  });

  test('an instant on top is cast in the opponent turn, for life', () => {
    const g = start(BOLT, 1);
    g.pass();
    g.act(0).cast(top(BOLT), { alternative: 'lifeForMana', targets: [{ player: 1 }] });
    g.expect.life(0, 19);
    g.passAll();
    g.expect.life(1, 17);
  });

  test('a card that is not on top is not cast', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .define(CITADEL)
      .battlefield(CITADEL.name)
      .library('Plains', ANGEL)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(g.act(0).try.cast(top(ANGEL), { alternative: 'lifeForMana' }).ok).toBe(false);
  });

  test('with too little life the spell is not cast', () => {
    const g = scenario()
      .seat(0)
      .life(4)
      .define(CITADEL)
      .battlefield(CITADEL.name)
      .library(ANGEL, 'Plains')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(g.act(0).try.cast(top(ANGEL), { alternative: 'lifeForMana' }).ok).toBe(false);
  });
});

// ---- Shifting Woodland: "Delirium — {2}{G}{G}: This land becomes a copy of target permanent card in your graveyard until end of turn. Activate only if there are four or more card types
// among cards in your graveyard." (CR 707.2, 707.3, 611.2a, 613.2a, 514.2, 702.131: the land gets the copiable values of the card as they are when the ability resolves.)

const WOODLAND = parsed(
  'SYNTHETIC Parsed Woodland',
  'Land',
  'This land enters tapped unless you control a Forest.\n{T}: Add {G}.\nDelirium — {2}{G}{G}: ~ becomes a copy of target permanent card in your graveyard until end of turn. Activate only if there are four or more card types among cards in your graveyard.',
);

describe('"~ becomes a copy of target permanent card in your graveyard until end of turn." (delirium)', () => {
  const start = (graveyard: readonly string[]) =>
    scenario()
      .seat(0)
      .life(20)
      .define(WOODLAND)
      .battlefield(WOODLAND.name, 'Forest', 'Forest', 'Forest', 'Forest')
      .graveyard(...graveyard)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const FOUR_TYPES = [ANGEL, 'Sol Ring', 'Plains', BOLT] as const;

  test('the card is valid', () => {
    expect(validateCard(WOODLAND)).toEqual([]);
  });

  test('with four card types in the graveyard the land becomes a copy of the chosen permanent card', () => {
    const g = start(FOUR_TYPES);
    g.act(0).activate(WOODLAND.name, {
      ability: 2,
      targets: [{ name: ANGEL, zone: 'graveyard', seat: 0 }],
      pay: true,
    });
    g.passAll();
    g.expect.pt({ name: ANGEL, zone: 'battlefield', seat: 0 }, 4, 4);
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('the copy lasts until end of turn only', () => {
    const g = start(FOUR_TYPES);
    g.act(0).activate(WOODLAND.name, {
      ability: 2,
      targets: [{ name: ANGEL, zone: 'graveyard', seat: 0 }],
      pay: true,
    });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.invariants();
    expect(g.find({ name: WOODLAND.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: ANGEL, zone: 'battlefield', seat: 0 })).toHaveLength(0);
  });

  test('with three card types it cannot be activated', () => {
    const g = start([ANGEL, 'Sol Ring', 'Plains']);
    g.expect.illegal(0, { activate: WOODLAND.name, ability: 2 });
  });

  test('an instant card is not a permanent card to copy', () => {
    const g = start(FOUR_TYPES);
    expect(() =>
      g.act(0).activate(WOODLAND.name, {
        ability: 2,
        targets: [{ name: BOLT, zone: 'graveyard', seat: 0 }],
        pay: true,
      }),
    ).toThrow();
  });
});

// ---- Underworld Breach: "Each nonland card in your graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards from your graveyard. At the
// beginning of the end step, sacrifice this enchantment." (CR 702.138a, 118.9, 613.1f, 604.3, 205.2a)

const BREACH = parsed(
  'SYNTHETIC Parsed Breach',
  'Enchantment',
  "Each nonland card in your graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards from your graveyard. (You may cast cards from your graveyard for their escape cost.)\nAt the beginning of the end step, sacrifice this enchantment.",
  { manaCost: '{1}{R}', colors: ['R'] },
);

describe('"Each nonland card in your graveyard has escape. The escape cost is equal to the card\'s mana cost plus exile three other cards from your graveyard."', () => {
  const escapeOptions = (g: ScenarioGame) =>
    getLegalActions(g.state, 0).filter((a) => a.kind === 'castSpell' && a.alternative === 'escape');
  const start = (graveyard: readonly string[]) =>
    scenario()
      .seat(0)
      .life(20)
      .define(BREACH)
      .battlefield(BREACH.name, 'Mountain')
      .graveyard(...graveyard)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(BREACH)).toEqual([]);
  });

  test('a nonland card is cast from the graveyard for its mana cost and three other cards', () => {
    const g = start([BOLT, 'Plains', 'Plains', 'Plains']);
    g.act(0).cast(BOLT, { alternative: 'escape', targets: [{ player: 1 }], pay: true });
    g.expect.zone('Plains', 'exile', { seat: 0 });
    g.passAll();
    g.expect.life(1, 17);
    g.expect.invariants();
  });

  test('two other cards are too few', () => {
    const g = start([BOLT, 'Plains', 'Plains']);
    expect(escapeOptions(g)).toEqual([]);
  });

  test('a land card has no escape', () => {
    const g = start(['Plains', 'Plains', 'Plains', 'Plains', 'Plains']);
    expect(escapeOptions(g)).toEqual([]);
  });

  test('without the enchantment there is no escape', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Mountain')
      .graveyard(BOLT, 'Plains', 'Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(escapeOptions(g)).toEqual([]);
  });

  test('the enchantment is sacrificed at the beginning of the end step', () => {
    const g = start([BOLT]);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BREACH.name, 'graveyard', { seat: 0 });
  });
});
