/**
 * Static statement of Myth Unbound (issue 206): "Your commander costs {1} less to cast for each time it's been cast from the command zone this game." (CR 903.8, 601.2f, 118.7a).
 */
import { pattern } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `static.your-commander-costs-less-per-cast`: "Your commander costs {1} less to cast for each time it's been cast from the command zone this game." (CR 903.8: the commander tax counts the
 * times it was cast from the command zone; CR 601.2f: a reduction applies after the tax; CR 118.7a: it takes generic mana only). A static ability of a permanent that takes {1} off the cost of
 * each commander of its controller for each time that commander was cast from the command zone. The engine's `costReduction` with `commanderCasts` of `spell`. Not read: "commanders", another
 * player's commander, another number than {1}, colored mana, "more", another count, a condition, a duration.
 */
export const STATIC_YOUR_COMMANDER_COSTS_LESS_PER_CAST = defineRule<IrStatic>({
  id: 'static.your-commander-costs-less-per-cast',
  family: 'static',
  leading: ['your'],
  cites: ['CR 903.8 (Commander)', 'CR 601.2f (Casting Spells)', 'CR 118.7a (Costs)'],
  examples: [
    "Your commander costs {1} less to cast for each time it's been cast from the command zone this game.",
    'Your commander costs {1} less to cast for each time it\u2019s been cast from the command zone this game.',
  ],
  rejects: [
    "Your commander costs {1} less to cast for each time it's been cast from the command zone this game",
    "Your commander costs {2} less to cast for each time it's been cast from the command zone this game.",
    "Your commander costs {1} more to cast for each time it's been cast from the command zone this game.",
    "Your commander costs {G} less to cast for each time it's been cast from the command zone this game.",
    "Your commanders cost {1} less to cast for each time it's been cast from the command zone this game.",
    "Each commander costs {1} less to cast for each time it's been cast from the command zone this game.",
    "Your commander costs {1} less to cast for each time it's been cast from the command zone this turn.",
    "Your commander costs {1} less to cast for each time it's been cast this game.",
    'Your commander costs {1} less to cast.',
    "Your commander costs {1} less to cast for each time it's been cast from the command zone this game. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.your-commander-costs-less-per-cast';
    const r = pattern(
      /your commander costs \{1\} less to cast for each time it['\u2019]s been cast from the command zone this game\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'commanderCostReduction' }],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const COMMANDER_COST_STATIC_RULES = [STATIC_YOUR_COMMANDER_COSTS_LESS_PER_CAST];
