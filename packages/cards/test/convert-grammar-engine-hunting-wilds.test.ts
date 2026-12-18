// Hunting Wilds (issue 208, deck support Nature's Vengeance). The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine
// scenario and is played through applyAction. Pins: CR 701.23 (the search finds up to two Forests), CR 702.33a (kicker, the extra cost is paid as the spell is cast), CR 608.2c (the Forests
// "put onto the battlefield this way" are the cards the search moved), CR 701.26a (untap), CR 611.2a (no duration, so the lands stay creatures), CR 613.1d, 613.1e and 613.4b (types, color
// and base power and toughness, in their layers), CR 302.6 and 702.10b (haste: a land creature put onto the battlefield this turn may attack and tap for mana).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly, spellCard } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const wilds = real('Hunting Wilds');
const NAME = wilds.name;
const LIBRARY = ['Island', 'Forest', 'Forest', 'Forest', 'Swamp'];

const board = (library: readonly string[] = LIBRARY) =>
  scenario({ seats: 3 })
    .define(wilds)
    .seat(0)
    .library(...library)
    .hand(NAME)
    .battlefield('Forest', { count: 8 })
    .seat(1)
    .library('Island', 'Island')
    .seat(2)
    .library('Island', 'Island')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

type Game = ReturnType<typeof board>;

const forests = (g: Game) => g.find({ name: 'Forest', zone: 'battlefield', seat: 0 });

/** Casts it (kicked or not) and finds the two Forests. */
function searchTwo(g: Game, kicked: boolean) {
  g.act(0).cast(NAME, { kicked, pay: true });
  g.passAll();
  g.expect.pending('chooseCards', 0);
  const [a, b] = g.find({ name: 'Forest', zone: 'library', seat: 0 });
  if (a === undefined || b === undefined) throw new Error('two Forests expected in the library');
  g.act(0).chooseCards(a.id, b.id);
}

describe('Hunting Wilds is valid and supported', () => {
  test('valid; the animation sits under the kicked condition', () => {
    expect(validateCard(wilds)).toEqual([]);
    const json = JSON.stringify(wilds.faces);
    expect(json).toContain('"kind":"search"');
    expect(json).toContain('"kind":"kicked"');
    expect(json).toContain('"kind":"setTypes"');
    expect(json).toContain('"duration":"permanent"');
  });
});

describe('unkicked: two tapped Forests, nothing else (CR 701.23, 702.33a)', () => {
  test('the Forests stay tapped lands, not creatures', () => {
    const g = board();
    searchTwo(g, false);
    // {3}{G} paid with four Forests, plus the two found that came in tapped; the other four are untouched.
    expect(forests(g)).toHaveLength(10);
    expect(forests(g).filter((f) => f.tapped)).toHaveLength(6);
    for (const f of forests(g)) g.expect.derived(f.id, { types: ['land'] });
    g.expect.librarySize(0, LIBRARY.length - 2);
    g.expect.invariants();
  });
});

describe('kicked: the Forests untap and become 3/3 green haste creatures that are still lands (CR 611.2a)', () => {
  test('both found Forests: untapped, 3/3, green, haste, creature and land', () => {
    const g = board();
    searchTwo(g, true);
    const untapped = forests(g).filter((f) => !f.tapped);
    expect(untapped).toHaveLength(2);
    for (const f of untapped) {
      g.expect.pt(f.id, 3, 3);
      g.expect.derived(f.id, { types: ['land', 'creature'], colors: ['G'], keywords: ['haste'] });
      g.expect.derived(f.id, { subtypes: ['Forest'] });
    }
    // The Forests that paid for the spell are ordinary lands.
    for (const f of forests(g).filter((x) => x.tapped)) {
      g.expect.derived(f.id, { types: ['land'] });
    }
    g.expect.invariants();
  });

  test('it lasts: the creatures are still green 3/3 lands two turns later (CR 611.2a, 613.4b)', () => {
    const g = board();
    searchTwo(g, true);
    const [first] = forests(g).filter((f) => !f.tapped);
    if (first === undefined) throw new Error('no untapped Forest');
    g.expect.pt(first.id, 3, 3);
    // Two turns later (seat 0's next turn is turn 6 at a table of three), the change has not ended.
    g.advanceTo('precombatMain', { turn: 6 });
    g.expect.derived(first.id, { types: ['land', 'creature'], colors: ['G'] });
    g.expect.pt(first.id, 3, 3);
  });

  test('a creature land that came in this turn can attack (haste) and still taps for {G}', () => {
    const g = board();
    searchTwo(g, true);
    const [first, second] = forests(g).filter((f) => !f.tapped);
    if (first === undefined || second === undefined) throw new Error('two untapped Forests');
    // One of them is still a land: it taps for {G} (CR 305.6). The other attacks as it has haste (CR 702.10b).
    g.act(0).tapForMana(first.id);
    g.expect.pool(0, 'G');
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.legal(0, { declareAttackers: [{ attacker: second.id, target: { player: 1 } }] });
  });

  test('one Forest found: only it changes; nothing found: nothing happens', () => {
    const g = board(['Island', 'Forest', 'Swamp']);
    g.act(0).cast(NAME, { kicked: true, pay: true });
    g.passAll();
    const [only] = g.find({ name: 'Forest', zone: 'library', seat: 0 });
    if (only === undefined) throw new Error('a Forest expected in the library');
    g.act(0).chooseCards(only.id);
    expect(forests(g).filter((f) => !f.tapped)).toHaveLength(1);
    const none = board(['Island', 'Swamp']);
    none.act(0).cast(NAME, { kicked: true, pay: true });
    none.passAll();
    none.expect.invariants();
    expect(forests(none)).toHaveLength(8);
    for (const f of forests(none)) none.expect.derived(f.id, { types: ['land'] });
  });
});

describe('what the lowering refuses (CR 608.2c: "this way" names the cards the search before it moved)', () => {
  const status = (text: string) =>
    parseOnly(spellCard('SYNTHETIC Wilds Variant', `Kicker {3}{G}\n${text}`, { type: 'Sorcery' }))
      .support.status;
  const SEARCH =
    'Search your library for up to two Forest cards, put them onto the battlefield tapped, then shuffle.';
  const ANIMATE = 'They become 3/3 green creatures with haste that are still lands.';

  test('the same wording after a search for that land type is supported', () => {
    expect(
      status(
        `${SEARCH}\nIf this spell was kicked, untap all Forests put onto the battlefield this way. ${ANIMATE}`,
      ),
    ).toBe('supported');
  });

  test('another land type than the search looked for is refused', () => {
    expect(
      status(
        `${SEARCH}\nIf this spell was kicked, untap all Islands put onto the battlefield this way. ${ANIMATE}`,
      ),
    ).not.toBe('supported');
  });

  test('after a search that put the cards into the hand it is refused', () => {
    expect(
      status(
        `Search your library for up to two Forest cards, put them into your hand, then shuffle.\nIf this spell was kicked, untap all Forests put onto the battlefield this way. ${ANIMATE}`,
      ),
    ).not.toBe('supported');
  });

  test('with no search before it, it is refused', () => {
    expect(
      status(
        `Draw a card.\nIf this spell was kicked, untap all Forests put onto the battlefield this way. ${ANIMATE}`,
      ),
    ).not.toBe('supported');
  });
});
