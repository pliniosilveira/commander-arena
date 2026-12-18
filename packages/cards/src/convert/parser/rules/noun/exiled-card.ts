/**
 * Noun rule of the Mystic Intellect deck (issue 204, Runic Repetition): "target exiled card with flashback you own" (CR 406.1, 115.1, 108.3, 702.34a).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY } from './phrases';

/**
 * `noun.target-exiled-card`: "target exiled card with flashback you own" (CR 406.1, 115.1: one card in the exile zone; CR 108.3: its owner is the controller of the spell or ability;
 * CR 702.34a: the card has the keyword as it is in exile, so a card a graveyard effect gave flashback to, or one exiled face down, does not). The engine's `zone: 'exile'` with `keywords`
 * and `ownedByYou`. Only this keyword, which a card has in exile, and only a card its owner is the caster: not read: another keyword, no keyword, a card type, a card another player owns,
 * the plural, "up to".
 */
export const NOUN_TARGET_EXILED_CARD = defineRule<IrNoun>({
  id: 'noun.target-exiled-card',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 406.1 (Exile)', 'CR 115.1 (Targets)', 'CR 108.3 (Cards)', 'CR 702.34a (Flashback)'],
  examples: ['target exiled card with flashback you own'],
  rejects: [
    'target exiled card with flashback',
    'target exiled card you own',
    'target exiled card with flying you own',
    'target exiled cards with flashback you own',
    'up to one target exiled card with flashback you own',
    'target exiled instant card with flashback you own',
    'target exiled card with flashback an opponent owns',
    'target exiled card with flashback you own with flying',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`target exiled card with flashback you own${BOUNDARY}(?! with)`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: {
          zone: 'exile',
          card: true,
          keywords: ['flashback'],
          ownedByYou: true,
          raw: ctx.text.slice(pos, r.pos),
        },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: r.pos },
        rule: 'noun.target-exiled-card',
      },
      pos: r.pos,
    };
  },
});

export const EXILED_CARD_NOUN_RULES = [NOUN_TARGET_EXILED_CARD];
