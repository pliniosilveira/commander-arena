/**
 * Effect rule of Analyze the Pollen: "Search your library for a basic land card. If evidence was collected, instead search your library for a creature or land card. Reveal that card, put
 * it into your hand, then shuffle." (CR 701.23 Search, 701.59c Collect Evidence, 608.2c, 701.20 Reveal, 701.24 Shuffle).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.search-instead-if-evidence-collected';

/**
 * `effect.search-instead-if-evidence-collected`: three sentences that are one instruction (kept together by `splitSentences`): the search for one card of a kind; "If evidence was
 * collected, instead search your library for" one card of another kind; and the reveal, the put into the hand and the shuffle of the card found, whichever search was made. The engine's
 * `conditional` on `additionalCostPaid` between two `search` effects that reveal their card, put it into the hand and shuffle. Not read: a plural or counted noun, another condition, no
 * reveal, another place for the card, no shuffle, another player's library, a "may" search.
 */
export const EFFECT_SEARCH_INSTEAD_IF_EVIDENCE_COLLECTED = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['search'],
  cites: [
    'CR 701.23a (Search)',
    'CR 701.59c (Collect Evidence)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 701.20a (Reveal)',
    'CR 701.24a (Shuffle)',
  ],
  examples: [
    'search your library for a basic land card. if evidence was collected, instead search your library for a creature or land card. reveal that card, put it into your hand, then shuffle',
    'Search your library for a Forest card. If evidence was collected, instead search your library for a creature card. Reveal that card, put it into your hand, then shuffle',
  ],
  rejects: [
    'search your library for a basic land card. if evidence was collected, instead search your library for a creature or land card. reveal that card, put it into your hand, then shuffle.',
    'search your library for a basic land card. if evidence was collected, instead search your library for a creature or land card. reveal that card, put it into your hand',
    'search your library for a basic land card. if evidence was collected, instead search your library for a creature or land card. put that card into your hand, then shuffle',
    'search your library for a basic land card. if evidence was collected, instead search your library for a creature or land card. reveal that card, put it onto the battlefield, then shuffle',
    'search your library for a basic land card. if evidence was not collected, instead search your library for a creature or land card. reveal that card, put it into your hand, then shuffle',
    'search your library for a basic land card. if you control a creature, instead search your library for a creature or land card. reveal that card, put it into your hand, then shuffle',
    'search your library for two basic land cards. if evidence was collected, instead search your library for a creature or land card. reveal that card, put it into your hand, then shuffle',
    'search your library for a basic land card. if evidence was collected, instead search your library for two creature cards. reveal that card, put it into your hand, then shuffle',
    'search their library for a basic land card. if evidence was collected, instead search your library for a creature or land card. reveal that card, put it into your hand, then shuffle',
    'search your library for a basic land card. if evidence was collected, instead search their library for a creature or land card. reveal that card, put it into your hand, then shuffle',
  ],
  parse: single(
    RULE,
    (ctx, pos) => {
      const noun = satisfy(
        family<IrNoun>('noun', { only: ['noun.library-card'] }),
        (n) => !n.plural && n.count === undefined,
      );
      const head = sequence(
        literal('search your library for '),
        noun,
        pattern(/\. if /iu),
        family<IrCondition>('condition', { only: ['condition.evidence-collected'] }),
        literal(', instead search your library for '),
        noun,
        pattern(/\. reveal that card, put it into your hand, then shuffle(?![\p{L}\p{N}])/iu),
      )(ctx, pos);
      if (!head.ok) return head;
      const [, base, , , , wider] = head.value;
      return { ok: true, value: { base, wider }, pos: head.pos };
    },
    ({ base, wider }: { base: IrNoun; wider: IrNoun }) => ({
      verb: 'searchInsteadIfEvidence',
      args: { cards: base, alternative: wider },
    }),
  ),
});

export const SEARCH_INSTEAD_EVIDENCE_EFFECT_RULES = [EFFECT_SEARCH_INSTEAD_IF_EVIDENCE_COLLECTED];
