/**
 * The replacement effects of Planechase events (CR 614.1a, 701.31a, 901.3): "If you would planeswalk, instead ..." (Susan Foreman) and "If you would roll one or more planar dice, instead ..."
 * (Ichor Elixir). A Commander game has no planar deck, so neither event happens; the engine's `planechaseReplacement` never applies.
 */
import { pattern } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const RULE = 'replacement.planechase';

const PLANESWALK =
  /If you would planeswalk, instead look at the top two cards of your planar deck, put one on the bottom of your planar deck and the other on top, then planeswalk\./iu;
const DICE =
  /If you would roll one or more planar dice, instead roll that many planar dice plus one and ignore one\./iu;

export const REPLACEMENT_PLANECHASE = defineRule<IrAbility>({
  id: RULE,
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 701.31a (Planeswalk)', 'CR 901.3 (Planechase)'],
  examples: [
    'If you would planeswalk, instead look at the top two cards of your planar deck, put one on the bottom of your planar deck and the other on top, then planeswalk.',
    'If you would roll one or more planar dice, instead roll that many planar dice plus one and ignore one.',
  ],
  rejects: [
    'If you would planeswalk, instead planeswalk twice.',
    'If you would roll one or more dice, instead roll that many dice plus one and ignore one.',
    'If an opponent would planeswalk, instead look at the top two cards of your planar deck, put one on the bottom of your planar deck and the other on top, then planeswalk.',
    'If you would roll one or more planar dice, instead roll that many planar dice plus one.',
  ],
  parse: (ctx, pos) => {
    const walk = pattern(PLANESWALK)(ctx, pos);
    const r = walk.ok ? walk : pattern(DICE)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'planechaseReplacement',
      args: {
        replaces: {
          kind: 'keywordName',
          name: walk.ok ? 'planeswalk' : 'dice',
          span,
          rule: RULE,
        },
      },
      optional: false,
      span,
      rule: RULE,
    };
    return { ok: true, value: replacement(RULE, span, event), pos: r.pos };
  },
});

export const PLANECHASE_REPLACEMENT_RULES = [REPLACEMENT_PLANECHASE].map(quietly);
