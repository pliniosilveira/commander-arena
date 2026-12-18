/**
 * Effect rule of the Yuriko deck (Riches): "Each opponent chooses a creature they control. You gain control of those creatures." (CR 101.4, 608.2d, 613.1b, 611.2a). Each opponent, in turn
 * order, chooses one of their own permanents of the type (not a target), then the controller gains control of all of them for good. The segmenter joins the two sentences.
 */
import { fail, pattern } from '../../combinators';
import type { IrArg } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import type { Clauses } from './operands';
import { makeClause } from './operands';

const ID = 'effect.each-opponent-chooses-gain-control';

/**
 * `effect.each-opponent-chooses-gain-control`: "each opponent chooses a creature they control. you gain control of those creatures". One permanent of one card type; "those" names the same
 * type. Not read: "each player", another number, "target", a duration, another player gaining control, a different noun after "those".
 */
export const EFFECT_EACH_OPPONENT_CHOOSES_GAIN_CONTROL = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (Handling Simultaneous Decisions)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 613.1b (Layer 2: Control-Changing Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'Each opponent chooses a creature they control. You gain control of those creatures',
    'each opponent chooses an artifact they control. you gain control of those artifacts',
  ],
  rejects: [
    'Each opponent chooses a creature they control',
    'Each player chooses a creature they control. You gain control of those creatures',
    'Each opponent chooses two creatures they control. You gain control of those creatures',
    'Each opponent chooses a creature they control. You gain control of those creatures until end of turn',
    'Each opponent chooses a creature they control. You gain control of those artifacts',
    'Each opponent chooses a creature you control. You gain control of those creatures',
    'Each opponent chooses a creature they control. Target player gains control of those creatures',
    'Each opponent chooses a creature they control. You gain control of those creatures and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /each opponent chooses an? (artifact|creature|enchantment|land|planeswalker) they control\. you gain control of those ([a-z]+)(?![\p{L}\p{N}]|,| and\b| then\b| until\b| for\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span, value: m } = r.value;
    const type = (m[1] ?? '').toLowerCase();
    if ((m[2] ?? '').toLowerCase() !== `${type}s`) return fail(ctx, pos);
    const types: IrArg = { kind: 'typeList', subtypes: [], cardTypes: [type], span, rule: ID };
    return {
      ok: true,
      value: [makeClause(ID, 'eachOpponentChoosesGainControl', { types }, span)],
      pos: r.pos,
    };
  },
});

export const EACH_OPPONENT_CHOOSES_GAIN_CONTROL_RULES = [
  EFFECT_EACH_OPPONENT_CHOOSES_GAIN_CONTROL,
].map(quietly);
