/**
 * `replacement.creature-tokens-triple`: "If one or more creature tokens would be created under your control, three times that many of those tokens are created instead." (Ojer Taq,
 * Deepest Foundation; CR 614.1a, 111.2, 614.5): every creation of creature tokens under the control of the controller of the permanent makes three times as many of the same tokens;
 * each such effect replaces a creation once, so with a doubling it is six times as many. The engine's `tokensInstead` in `triple` mode: the tokens are the ones the creation describes,
 * there is no token of its own. Not read: every kind of token ("tokens"), another kind ("artifact tokens"), another player, another number ("four times", "twice": the doubling is
 * `replacement.tokens-double`), a missing period or "instead".
 */
import { literal } from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

export const REPLACEMENT_CREATURE_TOKENS_TRIPLE = defineRule<IrAbility>({
  id: 'replacement.creature-tokens-triple',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 111.2 (Tokens)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If one or more creature tokens would be created under your control, three times that many of those tokens are created instead.',
  ],
  rejects: [
    'If one or more creature tokens would be created under your control, three times that many of those tokens are created instead',
    'If one or more creature tokens would be created under your control, three times that many of those tokens are created.',
    'If one or more tokens would be created under your control, three times that many of those tokens are created instead.',
    'If one or more artifact tokens would be created under your control, three times that many of those tokens are created instead.',
    'If one or more creature tokens would be created under your control, four times that many of those tokens are created instead.',
    'If one or more creature tokens would be created under your control, twice that many of those tokens are created instead.',
    'If one or more creature tokens would be created, three times that many of those tokens are created instead.',
    'If one or more creature tokens would be created under an opponent’s control, three times that many of those tokens are created instead.',
    'If one or more creature tokens would be created under your control, that many of those tokens are created instead.',
    'If one or more creature tokens would be created under your control, three times that many of those tokens are created instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.creature-tokens-triple';
    const r = literal(
      'if one or more creature tokens would be created under your control, three times that many of those tokens are created instead.',
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { token: true, types: ['creature'], raw: 'creature tokens' },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'tokensInstead',
      args: { what, triple: { kind: 'flag', value: true, span, rule: id } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const TOKENS_TRIPLE_REPLACEMENT_RULES = [REPLACEMENT_CREATURE_TOKENS_TRIPLE].map(quietly);
