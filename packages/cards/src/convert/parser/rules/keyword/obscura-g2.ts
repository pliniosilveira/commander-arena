/**
 * Keyword rule of the Obscura Operation deck, group 2 (issue 174): "Enchant creature, planeswalker, or Clue" (In Too Deep).
 */
import { pattern } from '../../combinators';
import type { IrKeyword, IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';

const ID = 'keyword.enchant-creature-planeswalker-or-clue';

/**
 * `keyword.enchant-creature-planeswalker-or-clue`: "Enchant creature, planeswalker, or Clue" (CR 702.5a, 303.4a, 205.3g: the Aura spell can target, and the Aura can stay attached to, a
 * creature, a planeswalker or a permanent that is a Clue). The engine's `enchant` keyword over those three. Not read: another list, another order, a full stop.
 */
export const KEYWORD_ENCHANT_CREATURE_PLANESWALKER_OR_CLUE = defineRule<readonly IrKeyword[]>({
  id: ID,
  family: 'keyword',
  leading: ['enchant'],
  cites: ['CR 702.5a (Enchant)', 'CR 303.4a (Enchantments)', 'CR 205.3g (Subtypes)'],
  examples: ['Enchant creature, planeswalker, or Clue', 'enchant creature, planeswalker, or Clue'],
  rejects: [
    'Enchant creature, planeswalker, or Clue.',
    'Enchant creature, planeswalker or Clue',
    'Enchant creature, planeswalker, or clue',
    'Enchant planeswalker, creature, or Clue',
    'Enchant creature, planeswalker, or Food',
    'Enchant creature or planeswalker',
    'Enchant creature, planeswalker, or Clue you control',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/[Ee]nchant creature, planeswalker, or Clue(?![\p{L}\p{N}'’.])/u))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const { span } = r.value;
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        raw: 'creature, planeswalker, or Clue',
        anyOf: [
          { types: ['creature'], raw: 'creature' },
          { types: ['planeswalker'], raw: 'planeswalker' },
          { subtypes: ['Clue'], raw: 'Clue' },
        ],
      },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [{ kind: 'keyword', name: 'enchant', params: [what], span, rule: ID }],
      pos: r.pos,
    };
  },
});

export const OBSCURA_G2_KEYWORD_RULES = [KEYWORD_ENCHANT_CREATURE_PLANESWALKER_OR_CLUE];
