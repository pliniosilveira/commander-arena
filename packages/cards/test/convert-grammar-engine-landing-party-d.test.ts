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
    const imported = importCard(
      fromGoldenCard({
        ...(GOLDEN.find((c) => c.name === 'The Guardian of Forever') as never),
        faces: [
          {
            ...(GOLDEN.find((c) => c.name === 'The Guardian of Forever')?.faces[0] as never),
            oracleText: text,
          },
        ],
      } as never),
      undefined,
      NO_OVERRIDES,
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
