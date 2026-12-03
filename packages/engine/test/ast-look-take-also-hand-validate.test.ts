// Validation of what the Elven Empire deck's group A added to the AST: a reveal whose second take puts one more card into the hand (`lookAtTop` with `take.alsoHand`, Bounty of Skemfar,
// CR 701.20a, 608.2d) and a choice from the graveyard that "If you can't" reads (`ChooseSelector.startsDid`, Roots of Wisdom, CR 608.2c). The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const sorcery = (effect: Effect) =>
  singleFace({
    name: 'SYNTHETIC Test Subject',
    manaCost: ['G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: '',
    spell: { effect },
  });
const messages = (effect: Effect) => validateCard(sorcery(effect)).map((i) => i.message);

const reveal = (take: object, extra: object = {}): Effect =>
  ({
    kind: 'lookAtTop',
    count: 6,
    revealAll: true,
    take: {
      filter: { types: ['land'] },
      max: 1,
      to: 'battlefield',
      tapped: true,
      alsoHand: { subtypes: ['Elf'] },
      ...take,
    },
    rest: 'bottomRandom',
    ...extra,
  }) as Effect;

describe('lookAtTop with a second take into the hand', () => {
  test('is accepted for a reveal whose card goes onto the battlefield (CR 701.20a, 608.2d)', () => {
    expect(messages(reveal({}))).toEqual([]);
  });

  test.each([
    ['a look, not a reveal', { revealAll: undefined }, {}],
    ['the hand', {}, { to: 'hand', tapped: undefined }],
    ['more than one card', {}, { max: 2 }],
    ['a card taken at least once', {}, { min: 1 }],
    ['every card at once', {}, { all: true }],
    ['cards taken unrevealed', {}, { hidden: true }],
    ['a count of cards', {}, { any: true }],
    ['another library', { from: { kind: 'you' } }, {}],
  ])('is refused with %s', (_name, extra, take) => {
    expect(messages(reveal(take, extra)).join('\n')).toMatch(/alsoHand is a filter/);
  });
});

describe('a choice from the graveyard that "If you can\'t" reads', () => {
  const returnCard = (selector: object): Effect =>
    ({
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'graveyard', controller: 'you', types: ['land'] },
        ...selector,
      },
      to: 'hand',
    }) as Effect;

  test('is accepted for a choice that must be made among the cards of the graveyard (CR 608.2c)', () => {
    expect(messages(returnCard({ startsDid: true }))).toEqual([]);
  });

  test.each([
    ['an offer', { startsDid: true, optional: true }],
    ['a choice among the cards a mill moved', { startsDid: true, fromMoved: true }],
    ['a value other than true', { startsDid: false }],
    ['cards of any graveyard', { startsDid: true, fromAnyGraveyard: true }],
  ])('is refused with %s', (_name, selector) => {
    expect(messages(returnCard(selector)).join('\n')).toMatch(/startsDid|fromMoved|fromAny/);
    expect(messages(returnCard(selector))).not.toEqual([]);
  });
});
