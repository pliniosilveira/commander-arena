/**
 * Effect rule of the Klingon Fury deck, Grilka, Widowed Warrior: "Until end of turn, it gains trample, haste, and "Whenever ~ deals combat damage to a player, create that many tapped
 * Treasure tokens."" after "gain control of target creature an opponent controls until end of turn. Untap it."
 */
import { choice, fail, literal, sequence } from '../../combinators';
import type { IrClause, IrDuration, IrKeywordArg, IrNoun } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.lead-it-gains-keywords-and-ability';

/**
 * `effect.lead-it-gains-keywords-and-ability`: "Until end of turn, it gains trample, haste, and "Whenever ~ deals combat damage to a player, create that many tapped Treasure tokens."" (CR
 * 611.2a: a continuous effect of a resolving ability; CR 613.1f: it adds abilities; CR 514.2: it ends at the cleanup step). The one object the earlier instruction named gets the
 * keywords and the triggered ability for the turn; `~` inside the quote means that object. The clauses of `effect.gain-keyword` and `effect.lead-granted-ability`, said in one sentence.
 * Not read: a plural or another subject than "it" or "that creature", a duration but until end of turn, an activated or a mana ability, no keyword, a quote that is not last.
 */
export const EFFECT_LEAD_IT_GAINS_KEYWORDS_AND_ABILITY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'Until end of turn, it gains trample, haste, and "Whenever ~ deals combat damage to a player, create that many tapped Treasure tokens."',
    'Until end of turn, it gains haste and "Whenever ~ deals combat damage to a player, draw a card."',
  ],
  rejects: [
    'Until end of turn, it gains trample, haste, and "{T}: Add {G}."',
    'Until end of turn, it gains trample, haste, and "{T}: Draw a card."',
    'Until your next turn, it gains haste and "Whenever ~ deals combat damage to a player, draw a card."',
    'Until end of turn, they gain haste and "Whenever ~ deals combat damage to a player, draw a card."',
    'Until end of turn, it gains "Whenever ~ deals combat damage to a player, draw a card."',
    'Until end of turn, it gains haste and "Whenever ~ deals combat damage to a player, draw a card." Draw a card',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.it', 'noun.that-object'] }),
      literal(' gains '),
      spanned(KEYWORD_WORDS),
      choice(literal(', and '), literal(' and ')),
    )(ctx, pos);
    if (!head.ok) return head;
    const [duration, , subject, , keywords] = head.value;
    if (duration.scope !== 'untilEndOfTurn' || subject.plural) return fail(ctx, pos);
    const quoted = readQuotedAbility(ctx, head.pos, { mana: false });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'triggered') return fail(ctx, head.pos);
    const out: IrClause[] = keywords.value.map((name) => {
      const keyword: IrKeywordArg = { kind: 'keywordName', name, span: keywords.span, rule: ID };
      return {
        ...makeClause(ID, 'grantKeyword', { objects: subject, keyword }, keywords.span),
        duration,
        connector: 'and' as const,
      };
    });
    out.push({
      ...makeClause(
        ID,
        'grantAbility',
        { objects: subject, ability: quoted.value },
        quoted.value.span,
      ),
      duration,
    });
    return { ok: true, value: out, pos: quoted.pos };
  },
});

export const GRILKA_EFFECT_RULES = [EFFECT_LEAD_IT_GAINS_KEYWORDS_AND_ABILITY];
