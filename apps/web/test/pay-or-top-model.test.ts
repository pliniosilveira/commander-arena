/**
 * The web side of "For each of those cards, pay 4 life or put the card on top of your library" (Sylvan Library, `payLifeOrPutOnTop`) as pure models: the question of a payment of life that
 * names the card it is about, in the words of keeping it in the hand. No DOM.
 */
import type { ConfirmOptionalDecision, ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { optionalAsk, optionalSubject } from '../src/ui/decisions/optional';
import { lookupIndexFor } from './decisions-helpers';

const object = (id: string, name: string, zone: string): ObjectView =>
  ({
    id,
    name,
    controller: 0,
    owner: 0,
    types: ['creature'],
    subtypes: [],
    counters: {},
    zone,
    oracleText: '',
    keywords: [],
  }) as unknown as ObjectView;

const BEARS = object('o1', 'Grizzly Bears', 'hand');
const SOURCE = object('o9', 'Sylvan Library', 'stack');
const index = lookupIndexFor([BEARS, SOURCE]);

const ask = {
  kind: 'confirmOptional',
  id: 'd1',
  seat: 0,
  source: 'o9',
  sourceName: 'Sylvan Library',
  sourceOracleText: '',
  purpose: 'mayPay',
  cost: [{ kind: 'payLife', amount: 4 }],
  subject: 'o1',
} as unknown as ConfirmOptionalDecision;

describe('the question about one card of the hand', () => {
  test('it names the card and says where it goes when the life is not paid', () => {
    const a = optionalAsk(ask, index);
    expect(a.prompt).toBe(
      "Pay 4 life to keep Grizzly Bears in your hand? If you don't, put it on top of your library.",
    );
    expect(a.yes).toBe('Pay');
    expect(a.no).toBe("Don't pay");
    expect(a.cancellable).toBe(false);
  });

  test('the dialog shows the card the question is for', () => {
    expect(optionalSubject(ask, index)?.name).toBe('Grizzly Bears');
  });

  test('a payment with no card named is asked as before', () => {
    const plain = { ...ask, subject: undefined } as unknown as ConfirmOptionalDecision;
    expect(optionalAsk(plain, index).prompt).toBe("Pay 4 life for Sylvan Library's ability?");
  });
});
