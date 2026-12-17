/**
 * `effect.return-typed-exiled-with-self-to-hand`: "return an instant or sorcery card exiled with ~ to its owner's hand" (Ethereal Forager; CR 607.2a, 702.66a, 400.3: one card of the given
 * card types that the permanent exiled, with its linked ability or with its Delve ability as it was cast, goes to the hand of its owner). The engine's `moveToZone` to the hand of one card
 * in exile that `exiledWithSource` and the types name, chosen by the player the instruction belongs to. Not read: "target", "each", another zone, "your hand", another permanent than the
 * tilde, a card without a type word, a second instruction after it.
 */
import { pattern } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.return-typed-exiled-with-self-to-hand';

const TYPE = '(artifact|creature|enchantment|land|planeswalker|instant|sorcery)';

export const EFFECT_RETURN_TYPED_EXILED_WITH_SELF_TO_HAND = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: ['CR 607.2a (Linked Abilities)', 'CR 702.66a (Delve)', 'CR 400.3 (General)'],
  examples: [
    'return an instant or sorcery card exiled with ~ to its owner’s hand',
    "return a creature card exiled with ~ to its owner's hand",
  ],
  rejects: [
    'return target instant or sorcery card exiled with ~ to its owner’s hand',
    'return each instant or sorcery card exiled with ~ to its owner’s hand',
    'return an instant or sorcery card exiled with ~ to your hand',
    'return an instant or sorcery card exiled with ~ to its owner’s graveyard',
    'return a card exiled with ~ to its owner’s hand',
    'return an instant or sorcery card exiled with it to its owner’s hand',
    'return an instant or sorcery card exiled with ~ to its owner’s hand and draw a card',
    'return an instant card or sorcery card exiled with ~ to its owner’s hand',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `return an? ${TYPE}(?: or ${TYPE})? card exiled with ~ to its owner['’]s hand(?![\\p{L}\\p{N}'’])(?!\\s+and\\b)(?!,)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const types = [r.value.value[1], r.value.value[2]]
      .filter((t): t is string => t !== undefined)
      .map((t) => t.toLowerCase());
    const objects: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        zone: 'exile',
        card: true,
        types,
        exiledWithSelf: true,
        raw: ctx.text.slice(pos + 'return '.length, r.pos),
      },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: ID,
    };
    const to: IrArg = { kind: 'zoneSpec', zone: 'hand', whose: 'owner', span, rule: ID };
    return {
      ok: true,
      value: [makeClause(ID, 'returnTypedLinkedToHand', { objects, to }, span)],
      pos: r.pos,
    };
  },
});

export const RETURN_TYPED_EXILED_WITH_SELF_EFFECT_RULES = [
  EFFECT_RETURN_TYPED_EXILED_WITH_SELF_TO_HAND,
];
