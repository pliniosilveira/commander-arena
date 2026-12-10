/**
 * Token rules of group 3 of the Maestros Massacre deck (issue 173): "a token that's a copy of a card exiled with ~" (Mimic Vat; CR 707.2, 111.4, 607.2a).
 */
import { map, pattern } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { defineRule, node } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const ID = 'token.copy-card-exiled-with-self';

/**
 * `token.copy-card-exiled-with-self`: "a token that's a copy of a card exiled with ~" (Mimic Vat; CR 707.2: a token that is a copy has the copiable values of the card, CR 111.4,
 * CR 607.2a: "exiled with ~" is the card the linked ability of the permanent exiled, CR 400.7: a card that left exile is not linked any more). The card is the one the permanent
 * remembers (the engine's `linkedExile`, as the `copyOf` of `createToken`). Not read: several cards or tokens, "target", an exception ("except ..."), "the exiled card", another
 * permanent than the tilde.
 */
export const TOKEN_COPY_CARD_EXILED_WITH_SELF = defineRule<IrToken>({
  id: ID,
  family: 'token',
  leading: [],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 607.2a (Linked Abilities)',
    'CR 400.7 (Zone Changes)',
  ],
  examples: [
    'a token that’s a copy of a card exiled with ~',
    "a token that's a copy of a card exiled with ~",
  ],
  rejects: [
    'a token that’s a copy of a card exiled with ~, except it has haste',
    'a token that’s a copy of a card exiled with this artifact',
    'a token that’s a copy of cards exiled with ~',
    'two tokens that are copies of a card exiled with ~',
    'a token that’s a copy of target card exiled with ~',
    'a token that’s a copy of a card exiled with ~ and',
    'a token that’s a copy of the card exiled with ~',
    'a tapped token that’s a copy of a card exiled with ~',
  ],
  parse: node<Bare, IrToken>(
    ID,
    map(
      pattern(
        /a token that['’]s a copy of (a card exiled with ~)(?![\p{L}\p{N}'’~])(?!,|\s+and(?![\p{L}\p{N}]))/iu,
      ),
      (m): Bare => {
        const span = { start: 0, end: 0 };
        const noun: IrNoun = {
          kind: 'noun',
          det: 'linkedExile',
          filter: { raw: m[1] ?? '' },
          upTo: false,
          plural: false,
          other: false,
          span,
          rule: ID,
        };
        const count: IrAmount = { kind: 'number', value: 1, span };
        return { kind: 'token', copyOf: noun, count };
      },
    ),
    (b) => b,
  ),
});

export const MAESTROS_G3_TOKEN_RULES = [TOKEN_COPY_CARD_EXILED_WITH_SELF];
