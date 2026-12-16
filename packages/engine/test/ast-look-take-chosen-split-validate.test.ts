// Validation of a reveal that chooses one card for each kind and splits the chosen cards between the battlefield and the hand (`lookAtTop` with `take.kinds` and `take.otherChosenToHand`,
// Selective Adaptation, CR 701.20a, 608.2d). The cards are SYNTHETIC.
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

const reveal = (take: object = {}, extra: object = {}): Effect =>
  ({
    kind: 'lookAtTop',
    count: 7,
    revealAll: true,
    take: {
      filter: {},
      max: 2,
      min: 1,
      to: 'battlefield',
      kinds: [{ keywords: ['flying'] }, { keywords: ['reach'] }],
      otherChosenToHand: true,
      ...take,
    },
    rest: 'graveyard',
    ...extra,
  }) as Effect;

describe('lookAtTop with a card chosen for each kind and the chosen cards split', () => {
  test('is accepted (CR 608.2d)', () => {
    expect(messages(reveal())).toEqual([]);
  });

  test.each([
    ['no kinds', { kinds: undefined }, {}],
    ['a value other than true', { otherChosenToHand: false }, {}],
    ['the hand as the place of the one card', { to: 'hand' }, {}],
    ['no min', { min: undefined }, {}],
    ['the rest elsewhere', {}, { rest: 'bottomRandom' }],
  ])('is refused with %s', (_name, take, extra) => {
    expect(messages(reveal(take, extra)).join('\n')).toMatch(/otherChosenToHand|split between/);
  });

  test('the battlefield without the split is refused for kinds', () => {
    expect(messages(reveal({ otherChosenToHand: undefined })).join('\n')).toMatch(
      /one card for each kind/,
    );
  });
});
