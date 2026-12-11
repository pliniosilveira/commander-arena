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
