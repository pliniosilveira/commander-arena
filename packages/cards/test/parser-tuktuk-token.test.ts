// `token.named-legendary` with the card's own short name (Tuktuk the Explorer, issue 211, CR 111.4, 201.2): the real Oracle text of the golden corpus
// "create Tuktuk the Returned, a legendary 5/5 ..." is normalized to "create ~ the Returned"; the token's name gets the short name back.
import { describe, expect, test } from 'vitest';
import { DEFAULT_RULES, parseFaceText } from '../src/convert/parser/index';

const TUKTUK = { name: 'Tuktuk the Explorer', legendary: true, creature: true };
const TEXT =
  'Haste\nWhen Tuktuk the Explorer dies, create Tuktuk the Returned, a legendary 5/5 colorless Goblin Golem artifact creature token.';

const read = (text: string, options: typeof TUKTUK | { name: string; legendary: boolean }) =>
  parseFaceText(text, options, 0, DEFAULT_RULES, [], ['creature'], ['Goblin']);

describe('Tuktuk the Explorer', () => {
  test('both abilities read; the token is "Tuktuk the Returned", a legendary 5/5 colorless Goblin Golem artifact creature', () => {
    const parsed = read(TEXT, TUKTUK);
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities[1]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'createToken',
        count: 1,
        token: {
          kind: 'custom',
          definition: {
            name: 'Tuktuk the Returned',
            supertypes: ['legendary'],
            types: ['artifact', 'creature'],
            subtypes: ['Goblin', 'Golem'],
            colors: [],
            power: 5,
            toughness: 5,
          },
        },
      },
    });
  });

  test('a card with no short name puts its whole name back', () => {
    const parsed = read(
      'When SYNTHETIC Card dies, create SYNTHETIC Card the Returned, a legendary 5/5 colorless Golem artifact creature token.',
      { name: 'SYNTHETIC Card', legendary: false },
    );
    expect(parsed.unparsed).toEqual([]);
    expect(JSON.stringify(parsed.abilities)).toContain('"name":"SYNTHETIC Card the Returned"');
  });

  test('the token is not the card itself: "create ~, a legendary ..." is not read', () => {
    const parsed = read(
      'When Tuktuk the Explorer dies, create Tuktuk the Explorer, a legendary 5/5 colorless Goblin Golem artifact creature token.',
      TUKTUK,
    );
    expect(parsed.unparsed).toHaveLength(1);
  });
});
