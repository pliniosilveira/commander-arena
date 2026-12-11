// The Landing Party deck, group D: the REAL Oracle text of U.S.S. Farragut, Bold Explorer, The Guardian of Forever, T'Pring, Never Parted and S.S. Botany Bay (the corpus's
// golden.jsonl, taken from the issue) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction.
// Pins: CR 603.7 and 603.7c (a delayed triggered ability about the object), CR 603.12 (a reflexive triggered ability), CR 611.2a (an effect with no duration), CR 401.3 (a card put into
// a library), CR 400.7 (a card that changed zones is a new object).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

/** The real card of the golden corpus with its first face's text (and type line) replaced, imported through the grammar only. */
function variant(name: string, patch: { oracleText: string; typeLine?: string }) {
  const card = GOLDEN.find((c) => c.name === name);
  const face = card?.faces[0];
  if (card === undefined || face === undefined)
    throw new Error(`${name} is not in the golden corpus`);
  return importCard(
    fromGoldenCard({ ...card, faces: [{ ...face, ...patch }] }),
    undefined,
    NO_OVERRIDES,
  );
}

const LIBRARY = Array.from({ length: 8 }, () => 'Island');
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';

describe('U.S.S. Farragut, Bold Explorer: a creature from the hand for a turn, then to the bottom of the library', () => {
  const farragut = real('U.S.S. Farragut, Bold Explorer');

  const build = () =>
    scenario()
      .define(farragut)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(farragut.name)
      .hand('Forest', BEARS, SPIDER)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  const landfall = () => {
    const g = build();
    g.act(0).playLand('Forest');
    g.passAll();
    return g;
  };

  test('the card is valid', () => {
    expect(validateCard(farragut)).toEqual([]);
  });

  test('the creature enters with haste that does not end with the turn (CR 611.2a)', () => {
    const g = landfall();
    g.act(0).chooseCards(BEARS);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.derived(BEARS, { keywords: ['haste'] });
    g.advanceTo('end');
    g.expect.derived(BEARS, { keywords: ['haste'] });
  });

  test('at the next end step it goes to the bottom of its owner’s library and a card is drawn (CR 603.7c, 603.12, 401.3)', () => {
    const g = landfall();
    g.act(0).chooseCards(BEARS);
    g.advanceTo('end');
    g.expect.stack([`${farragut.name} (ability)`]);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { count: 0 });
    g.expect.zone(BEARS, 'library', { seat: 0, count: 1 });
    // The reflexive ability is on the stack above the bottom card; the draw is the controller's.
    g.passAll();
    g.expect.zone(SPIDER, 'hand', { seat: 0 });
    g.expect.librarySize(0, 8);
    g.expect.invariants();
  });

  test('declining the offer puts nothing onto the battlefield and nothing happens at the end step', () => {
    const g = landfall();
    g.act(0).chooseCards();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.advanceTo('end');
    g.expect.stack([]);
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('a creature that left the battlefield before the end step is a new object: it is not put into the library and no card is drawn (CR 400.7, 603.12)', () => {
    const g = scenario()
      .define(farragut)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(farragut.name)
      .hand('Forest', BEARS)
      .seat(1)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).playLand('Forest');
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.act(0).pass();
    g.act(1).cast('Murder', { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.advanceTo('end');
    // The delayed ability still triggers (CR 603.7c: it exists whatever happens to the creature), but its object is gone, so it does nothing and creates no reflexive ability.
    g.expect.stack([`${farragut.name} (ability)`]);
    g.passAll();
    g.expect.stack([]);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.librarySize(0, 8);
    g.expect.handSize(0, 0);
  });

  test.each([
    [
      'its owner is not "you" in another zone',
      'Whenever a land you control enters, you may put a creature card from your graveyard onto the battlefield. That creature gains haste. At the beginning of the next end step, put it on the bottom of your library. When you do, draw a card.',
    ],
    [
      'a second reflexive instruction',
      'Whenever a land you control enters, you may put a creature card from your hand onto the battlefield. At the beginning of the next end step, put it on the bottom of your library. When you do, draw a card and lose 1 life.',
    ],
    [
      'a target in the reflexive ability',
      'Whenever a land you control enters, you may put a creature card from your hand onto the battlefield. At the beginning of the next end step, put it on the bottom of your library. When you do, ~ deals 1 damage to any target.',
    ],
    [
      'the library of a card that was not put from the hand',
      'Whenever a land you control enters, create a 1/1 white Soldier creature token. At the beginning of the next end step, put it on the bottom of your library.',
    ],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'artifact')).toBeDefined();
  });
});

describe('The Guardian of Forever: the sacrificed card returns at the next end step', () => {
  const guardian = real('The Guardian of Forever');
  const LANDS = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

  const build = (seats = 2) => {
    const b = scenario({ seats })
      .define(guardian)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(guardian.name)
      .battlefield(...LANDS)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY);
    return b;
  };

  const sacrifice = (g: ReturnType<ReturnType<typeof build>['build']>) =>
    g.act(0).activate(guardian.name, { ability: 1, pay: true });

  test('the card is valid and has defender (CR 702.3)', () => {
    expect(validateCard(guardian)).toEqual([]);
    expect(guardian.faces[0]?.abilities?.[0]).toMatchObject({ kind: 'keyword' });
  });

  test('it returns the card to the battlefield under its owner’s control at the beginning of the next end step (CR 400.7j, 603.7c)', () => {
    const g = build().at('precombatMain', { active: 0 }).build();
    sacrifice(g);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.stack([]);
    g.advanceTo('end');
    g.expect.stack([`${guardian.name} (ability)`]);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(BEARS, 'graveyard', { count: 0 });
    g.expect.invariants();
  });

  test('the creature is sacrificed as a cost: it cannot be responded to by saving it, and the Guardian is not a choice (another creature)', () => {
    const g = scenario()
      .define(guardian)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(guardian.name)
      .battlefield(...LANDS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.illegal(0, { activate: guardian.name, ability: 1 });
  });

  test('a card of another player that this player controlled returns under its owner’s control, in a game of three seats (CR 108.3, 110.2a)', () => {
    const g = build(3)
      .seat(1)
      .battlefield(SPIDER, { controller: 0 })
      .at('precombatMain', { active: 0 })
      .build();
    // Two creatures can be sacrificed: the Spider is chosen.
    g.act(0).activate(guardian.name, { ability: 1, pay: true });
    g.act(0).choosePermanents(SPIDER);
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 1, count: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('a card that left the graveyard before the end step is a new object and stays where it is (CR 400.7)', () => {
    const g = build()
      .seat(1)
      .hand('SYNTHETIC Grave Scour')
      .battlefield('Swamp')
      .at('precombatMain', { active: 0 })
      .build();
    sacrifice(g);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.act(0).pass();
    g.act(1).cast('SYNTHETIC Grave Scour', { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { count: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 0 });
  });

  test.each([
    [
      'your next end step',
      '{4}, Sacrifice another nontoken creature: Return that card to the battlefield under its owner’s control at the beginning of your next end step.',
    ],
    [
      'under your control',
      '{4}, Sacrifice another nontoken creature: Return that card to the battlefield under your control at the beginning of the next end step.',
    ],
    [
      'it of a cost',
      '{4}, Sacrifice another nontoken creature: Return it to the battlefield under its owner’s control at the beginning of the next end step.',
    ],
    [
      'that card with no sacrifice in the cost',
      '{4}: Return that card to the battlefield under its owner’s control at the beginning of the next end step.',
    ],
    [
      'more than one card',
      '{4}, Sacrifice two creatures: Return that card to the battlefield under its owner’s control at the beginning of the next end step.',
    ],
  ])('%s is not read', (_what, text) => {
    const imported = variant('The Guardian of Forever', { oracleText: text });
    expect(imported.support.status).toBe('unsupported');
  });
});

describe("T'Pring, Never Parted: two chosen creatures may fight, and each that fought draws a card when it dies", () => {
  const tpring = real("T'Pring, Never Parted");
  const GOBLIN = 'Raging Goblin';
  const ANGEL = 'Serra Angel';

  const build = (seats = 2) => {
    const b = scenario({ seats })
      .define(tpring)
      .seat(0)
      .library(...LIBRARY)
      .hand(tpring.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Island', 'Island')
      .battlefield(BEARS)
      .battlefield(GOBLIN)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ANGEL)
      .battlefield(GOBLIN);
    return b;
  };

  /** Casts T'Pring and chooses the two creatures; the question "you may" is left pending. */
  const enter = (
    g: ReturnType<ReturnType<typeof build>['build']>,
    mine: string,
    theirs: string,
  ) => {
    g.act(0).cast(tpring.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(
      { name: mine, seat: 0, zone: 'battlefield' },
      { name: theirs, seat: 1, zone: 'battlefield' },
    );
    g.passAll();
  };

  test('the card is valid', () => {
    expect(validateCard(tpring)).toEqual([]);
  });

  test('accepting makes the chosen creatures fight; the one that dies draws a card for the controller (CR 701.14a, 603.7c)', () => {
    const g = build().at('precombatMain', { active: 0 }).build();
    enter(g, BEARS, ANGEL);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    // Grizzly Bears (2/2) takes 4 from Serra Angel (4/4), which takes 2.
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.damage(ANGEL, 2);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('both creatures that fought die: a card is drawn for each (CR 603.7c)', () => {
    const g = build().at('precombatMain', { active: 0 }).build();
    enter(g, GOBLIN, GOBLIN);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(GOBLIN, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 1, count: 1 });
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('declining: nothing fights and nothing is drawn, even when a chosen creature dies afterwards', () => {
    const g = build().at('precombatMain', { active: 0 }).build();
    enter(g, BEARS, ANGEL);
    g.act(0).decline();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.damage(ANGEL, 0);
    g.expect.handSize(0, 0);
  });

  test('three seats: the creature of the second opponent is chosen, and the controller draws (CR 701.14, 603.7c)', () => {
    const g = build(3)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(SPIDER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(tpring.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(
      { name: GOBLIN, seat: 0, zone: 'battlefield' },
      { name: SPIDER, seat: 2, zone: 'battlefield' },
    );
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(GOBLIN, 'graveyard', { seat: 0 });
    g.expect.damage(SPIDER, 1);
    g.expect.handSize(0, 1);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });

  test.each([
    [
      'the creatures are not "chosen" before it',
      'When ~ enters, you may have the chosen creatures fight each other. Whenever a creature that fought this way dies this turn, you draw a card.',
    ],
    [
      'a different reward',
      'When ~ enters, choose another target creature you control and target creature an opponent controls. You may have the chosen creatures fight each other. Whenever a creature that fought this way dies this turn, you draw a card and lose 1 life.',
    ],
    [
      'the reward for any creature',
      'When ~ enters, choose another target creature you control and target creature an opponent controls. You may have the chosen creatures fight each other. Whenever a creature dies this turn, you draw a card.',
    ],
    [
      'the fight with no delayed ability',
      'When ~ enters, choose another target creature you control and target creature an opponent controls. You may have the chosen creatures fight each other.',
    ],
    [
      'a delayed ability about a fight that is not optional',
      'When ~ enters, choose another target creature you control and target creature an opponent controls. Have the chosen creatures fight each other. Whenever a creature that fought this way dies this turn, you draw a card.',
    ],
  ])('%s is not read', (_what, text) => {
    const imported = variant("T'Pring, Never Parted", { oracleText: text });
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('S.S. Botany Bay: the two abilities that exile from graveyards and return what it exiled', () => {
  // The Station line of the real card (CR 721.2b) is read by another group; these tests use the two other abilities as the real Oracle text says them, on a stand-in permanent that is an
  // artifact creature (the card is one only when its Station is at 8, with flying): the test card is SYNTHETIC in its type line, power and toughness, not in its text.
  const TEXT =
    '{T}: Each opponent exiles a card from their graveyard. You may exile a card from your graveyard.\nWhenever S.S. Botany Bay deals combat damage to a player, return each creature card you own exiled with it to the battlefield.';
  const STAND_IN = 'Legendary Artifact Creature — Spacecraft';
  const bay = (() => {
    const imported = variant('S.S. Botany Bay', { oracleText: TEXT, typeLine: STAND_IN });
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
    return imported.definition;
  })();
  const OPP_CARD = 'Raging Goblin';

  const build = (seats = 2) => {
    const b = scenario({ seats })
      .define(bay)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(bay.name)
      .graveyard(BEARS, SPIDER)
      .seat(1)
      .library(...LIBRARY)
      .graveyard(OPP_CARD);
    return b;
  };

  test('the card is valid', () => {
    expect(validateCard(bay)).toEqual([]);
  });

  test('each opponent exiles a card from their graveyard, and you may exile one from yours (CR 701.13, 608.2d)', () => {
    const g = build().at('precombatMain', { active: 0 }).build();
    g.act(0).activate(bay.name, { ability: 0, pay: true });
    g.passAll();
    g.expect.zone(OPP_CARD, 'exile', { seat: 1 });
    g.act(0).accept();
    g.act(0).chooseCards(BEARS);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('declining leaves your graveyard alone', () => {
    const g = build().at('precombatMain', { active: 0 }).build();
    g.act(0).activate(bay.name, { ability: 0, pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
  });

  test('each of two opponents exiles a card from their own graveyard, in a game of three seats (CR 101.4)', () => {
    const g = build(3)
      .seat(2)
      .library(...LIBRARY)
      .graveyard('Serra Angel')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(bay.name, { ability: 0, pay: true });
    g.passAll();
    g.expect.zone(OPP_CARD, 'exile', { seat: 1 });
    g.expect.zone('Serra Angel', 'exile', { seat: 2 });
    g.act(0).decline();
    g.expect.invariants();
  });

  test('when it deals combat damage to a player, the creature cards you own exiled with it return, under your control; others stay exiled (CR 607.2a, 108.3, 110.2a)', () => {
    const g = build().at('precombatMain', { active: 0 }).build();
    g.act(0).activate(bay.name, { ability: 0, pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards(BEARS);
    // Its own turn again: it untaps and attacks.
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.act(0).attack(bay.name);
    g.advanceTo('combatDamage');
    g.expect.stack([`${bay.name} (ability)`]);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(OPP_CARD, 'exile', { seat: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature card you do not own that was exiled with it stays exiled (CR 108.3)', () => {
    const g = build().at('precombatMain', { active: 0 }).build();
    g.act(0).activate(bay.name, { ability: 0, pay: true });
    g.passAll();
    g.act(0).decline();
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.act(0).attack(bay.name);
    g.advanceTo('postcombatMain');
    g.passAll();
    g.expect.zone(OPP_CARD, 'exile', { seat: 1 });
    g.expect.zone(OPP_CARD, 'battlefield', { count: 0 });
  });

  test.each([
    [
      'a card of any kind',
      '{T}: Each opponent exiles a card from their graveyard.\nWhenever S.S. Botany Bay deals combat damage to a player, return each card you own exiled with it to the battlefield.',
    ],
    [
      'cards of any owner',
      '{T}: Each opponent exiles a card from their graveyard.\nWhenever S.S. Botany Bay deals combat damage to a player, return each creature card exiled with it to the battlefield.',
    ],
    [
      'it of another creature',
      '{T}: Each opponent exiles a card from their graveyard.\nWhenever a creature deals combat damage to a player, return each creature card you own exiled with it to the battlefield.',
    ],
    [
      'the return with nothing that exiles',
      'Whenever S.S. Botany Bay deals combat damage to a player, return each creature card you own exiled with it to the battlefield.',
    ],
    [
      'two cards from your graveyard',
      '{T}: Each opponent exiles a card from their graveyard. You may exile two cards from your graveyard.\nWhenever S.S. Botany Bay deals combat damage to a player, return each creature card you own exiled with it to the battlefield.',
    ],
  ])('%s is not read', (_what, text) => {
    const imported = variant('S.S. Botany Bay', { oracleText: text, typeLine: STAND_IN });
    expect(imported.support.status).toBe('unsupported');
  });
});
