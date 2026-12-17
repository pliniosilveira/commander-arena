/**
 * Effect rule of the Faceless Menace deck (Ghastly Conscription): "Exile all creature cards from target player's graveyard in a face-down pile, shuffle that pile, then manifest those
 * cards." The exile, the shuffle and the manifest are one instruction, read as one clause (`manifestPile`) that the lowering turns into an `exile` with `faceDown` and a `moveToZone`
 * of the cards `moved`.
 */
import { fail, pattern } from '../../combinators';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-manifest-pile';

/**
 * `effect.exile-manifest-pile` (CR 406.3, 701.24, 701.40a, 701.40e; ruling 2014-11-24): the cards an exile of the grammar names (a graveyard's cards) are exiled face down in a pile, the pile is
 * shuffled, and the cards are manifested (put onto the battlefield face down as 2/2 creatures under the control of the player who manifests). Not read: a pile that is face up, a pile
 * that is not shuffled, "cloak" or another number of cards, another thing done with the pile, text after the manifest.
 */
export const EFFECT_EXILE_MANIFEST_PILE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 406.3 (Exile)',
    'CR 701.24 (Shuffle)',
    'CR 701.40a (Manifest)',
    'CR 701.40e (Manifest)',
  ],
  examples: [
    "exile all creature cards from target player's graveyard in a face-down pile, shuffle that pile, then manifest those cards",
    'exile all creature cards from your graveyard in a face-down pile, shuffle that pile, then manifest those cards',
    "exile all cards from target opponent's graveyard in a face-down pile, shuffle that pile, then manifest those cards",
  ],
  rejects: [
    "exile all creature cards from target player's graveyard in a face-up pile, shuffle that pile, then manifest those cards",
    "exile all creature cards from target player's graveyard in a face-down pile, then manifest those cards",
    "exile all creature cards from target player's graveyard in a face-down pile, shuffle that pile, then cloak those cards",
    "exile all creature cards from target player's graveyard in a face-down pile, shuffle that pile, then manifest those cards and draw a card",
    "exile all creature cards from target player's graveyard in a face-down pile, shuffle that pile",
    "exile all creature cards from target player's graveyard, shuffle that pile, then manifest those cards",
    "exile target creature card from target player's graveyard in a face-down pile, shuffle that pile, then manifest those cards",
  ],
  parse: (ctx, pos) => {
    if (
      !/ in a face-down pile, shuffle that pile, then manifest those cards/iu.test(
        ctx.text.slice(pos),
      )
    ) {
      return fail(ctx, pos);
    }
    const exiled = family<Clauses>('effect', { only: ['effect.exile'] })(ctx, pos);
    if (!exiled.ok) return exiled;
    const [only, ...more] = exiled.value;
    if (only === undefined || more.length > 0) return fail(ctx, pos);
    const objects = only.args.objects;
    // Only a whole pile: "all ... cards" of a graveyard, said in the plural.
    if (objects === undefined || objects.kind !== 'noun' || objects.det === 'target') {
      return fail(ctx, pos);
    }
    if (objects.filter.zone !== 'graveyard') return fail(ctx, pos);
    const tail = pattern(
      /(?: in a face-down pile, shuffle that pile, then manifest those cards)(?![\p{L}\p{N}])/iu,
    )(ctx, exiled.pos);
    if (!tail.ok) return fail(ctx, pos);
    const span = { start: pos, end: tail.pos };
    return {
      ok: true,
      value: [makeClause(ID, 'manifestPile', { objects }, span)],
      pos: tail.pos,
    };
  },
});

export const EXILE_MANIFEST_PILE_EFFECT_RULES = [EFFECT_EXILE_MANIFEST_PILE].map(quietly);
