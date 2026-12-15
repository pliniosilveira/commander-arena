// The Undead Unleashed deck, group 9: the REAL card of the owner's golden corpus (real Oracle text, `fixtures/corpus/golden.jsonl`) read through the grammar only, defined in an engine
// scenario and played through applyAction: Shadow Kin ("Flash. At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this
// way. If you do, this creature becomes a copy of that card, except it has this ability."), with two and with three seats. The cards that stand in for the libraries are real engine fixtures.
import { readFileSync } from 'node:fs';
import { getView, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Shadow Kin');
if (golden === undefined) throw new Error('Shadow Kin is not in the golden corpus');
const KIN = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = KIN.definition.name;

describe('Shadow Kin read', () => {
  test('supported, nothing left unparsed, validateCard is clean', () => {
    expect(KIN.support.status).toBe('supported');
    expect(KIN.support.unparsed).toEqual([]);
    expect(KIN.support.reasons).toEqual([]);
    expect(validateCard(KIN.definition)).toEqual([]);
  });
});

/**
 * Seat 0 controls Shadow Kin (label `kin`, with `counters` when given); it is the end of the turn before seat 0's, so that the next upkeep is seat 0's, with the trigger on the stack.
 * Each library is the cards given (top first), labelled `<seat>-<position>` ("1-0" is the top card of seat 1's library); `seat 0` draws one card in its draw step and every seat draws in
 * its own turn, so the cards of a second upkeep are positions 4 and later for seat 0 and 4 and later for the others after their own draw.
 */
function upkeep(
  libraries: readonly (readonly string[])[],
  counters?: Readonly<Record<string, number>>,
): ScenarioGame {
  const seats = libraries.length as 2 | 3;
  let b = scenario({ seats })
    .define(KIN.definition)
    .seat(0)
    .battlefield(NAME, { label: 'kin', ...(counters === undefined ? {} : { counters }) });
  libraries.forEach((library, seat) => {
    if (seat > 0) b = b.seat(seat as 1 | 2);
    for (const [i, name] of library.entries()) b = b.library(name, { label: `${seat}-${i}` });
    b = b.library('Swamp').library('Swamp').library('Swamp');
  });
  const g = b.at('postcombatMain', { active: seats - 1, turn: 2 }).build();
  g.advanceTo('upkeep', { turn: 'next' });
  return g;
}

const TWO = [
  ['Grizzly Bears', 'Island', 'Serra Angel'],
  ['Llanowar Elves', 'Lightning Bolt', 'Forest'],
];

const THREE = [...TWO, ['Giant Spider', 'Plains', 'Mountain']];

/** The names of the permanents of `seat`'s battlefield as the view derives them. */
const names = (g: ScenarioGame, seat: 0 | 1 | 2 = 0): string[] =>
  getView(g.state, seat)
    .battlefield.filter((o) => o.controller === 0)
    .map((o) => o.name);

const exiled = (g: ScenarioGame): string[] =>
  g.state.exile.map((id) => {
    const obj = g.state.objects[id];
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });

describe('Shadow Kin played in a game', () => {
  test('two seats: exiling the Angel of the own graveyard makes it a 4/4 flying Angel, named so, for good', () => {
    const g = upkeep(TWO);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('0-2');
    g.passAll();
    expect(names(g)).toEqual(['Serra Angel']);
    g.expect.derived('kin', {
      types: ['creature'],
      subtypes: ['Angel'],
      colors: ['W'],
      keywords: ['flying', 'vigilance'],
    });
    g.expect.pt('kin', 4, 4);
    expect(exiled(g)).toEqual(['Serra Angel']);
    g.expect.invariants();
    // The turn goes on: a copy "for good" is still the Angel at the end of the turn and in the turn after (it has no duration, CR 707.2).
    g.advanceTo('end');
    g.expect.pt('kin', 4, 4);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(names(g)).toEqual(['Serra Angel']);
    g.expect.pt('kin', 4, 4);
  });

  test('two seats: the card of the other graveyard may be the one chosen', () => {
    const g = upkeep(TWO);
    g.passAll();
    g.act(0).chooseCards('1-0');
    g.passAll();
    expect(names(g)).toEqual(['Llanowar Elves']);
    g.expect.pt('kin', 1, 1);
    expect(exiled(g)).toEqual(['Llanowar Elves']);
  });

  test('three seats: a card of the third graveyard is a candidate and the copy is made of it', () => {
    const g = upkeep(THREE);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('2-0');
    g.passAll();
    expect(names(g)).toEqual(['Giant Spider']);
    g.expect.pt('kin', 2, 4);
    g.expect.derived('kin', { subtypes: ['Spider'], keywords: ['reach'] });
    // Only the card chosen leaves a graveyard; the Angel and the others stay where the mill put them.
    expect(exiled(g)).toEqual(['Giant Spider']);
    g.expect.zone('Serra Angel', 'graveyard', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('declining (choosing no card) makes no copy: the creature stays Shadow Kin and the cards stay milled', () => {
    const g = upkeep(TWO);
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    expect(names(g)).toEqual([NAME]);
    g.expect.pt('kin', 2, 2);
    expect(exiled(g)).toEqual([]);
  });

  test('no creature card milled: nobody is asked and nothing changes', () => {
    const g = upkeep([
      ['Island', 'Island', 'Island'],
      ['Forest', 'Forest', 'Forest'],
    ]);
    g.passAll();
    g.expect.pending('priority', 0);
    expect(names(g)).toEqual([NAME]);
  });

  test('a creature card that was in a graveyard before the mill is not a candidate', () => {
    const g = scenario({ seats: 2 })
      .define(KIN.definition)
      .seat(0)
      .battlefield(NAME, { label: 'kin' })
      .graveyard('Serra Angel', { label: 'old' })
      .library('Island')
      .library('Island')
      .library('Island')
      .library('Swamp')
      .seat(1)
      .library('Island')
      .library('Island')
      .library('Island')
      .library('Swamp')
      .at('postcombatMain', { active: 1, turn: 2 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.pending('priority', 0);
    expect(names(g)).toEqual([NAME]);
  });

  test('a +1/+1 counter stays on it: a copy changes the copiable values and nothing else (CR 707.3)', () => {
    const g = upkeep(TWO, { '+1/+1': 1 });
    g.expect.pt('kin', 3, 3);
    g.passAll();
    g.act(0).chooseCards('0-2');
    g.passAll();
    g.expect.pt('kin', 5, 5);
    g.expect.counters('kin', { '+1/+1': 1 });
  });

  test('it has the ability again: the next upkeep it mills, asks and becomes a copy of the next card, which replaces the first copy (CR 613.7a)', () => {
    const g = upkeep([
      ['Grizzly Bears', 'Island', 'Serra Angel', 'Swamp', 'Giant Spider', 'Island', 'Island'],
      ['Llanowar Elves', 'Lightning Bolt', 'Forest', 'Swamp', 'Island', 'Island', 'Island'],
    ]);
    g.passAll();
    g.act(0).chooseCards('0-2');
    g.passAll();
    expect(names(g)).toEqual(['Serra Angel']);
    // The Angel has the trigger it copied with the ability: seat 1's turn, then seat 0's upkeep.
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.stack(['Shadow Kin (ability)']);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('0-4');
    g.passAll();
    expect(names(g)).toEqual(['Giant Spider']);
    g.expect.pt('kin', 2, 4);
    g.expect.invariants();
  });

  test('if it left the battlefield before the ability resolves nothing becomes a copy, and the card is still exiled', () => {
    const g = scenario({ seats: 2 })
      .define(KIN.definition)
      .seat(0)
      .battlefield(NAME, { label: 'kin' })
      .library('Serra Angel', { label: 'a' })
      .library('Island')
      .library('Island')
      .library('Swamp')
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library('Island')
      .library('Island')
      .library('Island')
      .library('Swamp')
      .at('postcombatMain', { active: 1, turn: 2 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.pass(0);
    g.act(1).cast('Lightning Bolt', { pay: true, targets: ['kin'] });
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('a');
    g.passAll();
    expect(names(g)).toEqual([]);
    g.expect.zone('Serra Angel', 'exile');
    g.expect.invariants();
  });
});
