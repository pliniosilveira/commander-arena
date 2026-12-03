/**
 * Condition of group B of the Eldrazi Unbound deck: "it targets a spell or ability that targets a creature you control with power 7 or greater" (Not of This World).
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

const ID = 'condition.it-targets-spell-or-ability-targeting';

/**
 * `condition.it-targets-spell-or-ability-targeting`: "it targets a spell or ability that targets a creature you control with power 7 or greater" (CR 601.2c, 601.2f: the targets are chosen
 * before the cost is determined; CR 115.1: what a spell or ability on the stack targets). The spell the text belongs to has a chosen target that is a spell or ability on the stack, and that
 * object has a chosen target that is a permanent of this kind, the engine's `spellTargets` with a stack filter that carries `targetsObject`. Not read: a plural, "it targets a spell", the
 * object that targets a player or "you", "it doesn't target", "an ability" alone.
 */
export const CONDITION_IT_TARGETS_SPELL_OR_ABILITY_TARGETING = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['it'],
  cites: [
    'CR 601.2c (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 115.1 (Targets)',
    'CR 405.1 (Stack)',
  ],
  examples: [
    'it targets a spell or ability that targets a creature you control with power 7 or greater',
    'it targets a spell or ability that targets a creature you control',
    'it targets a spell or ability that targets a creature',
  ],
  rejects: [
    'it targets a spell or ability that targets a creature you control with power 7 or greater.',
    'it targets a spell',
    'it targets a spell or ability',
    'it targets a spell or ability that targets you',
    'it targets spells or abilities that target a creature you control',
    "it doesn't target a spell or ability that targets a creature you control",
    'it targets an ability that targets a creature you control',
    'it targets a creature you control',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/it targets a spell or ability that targets an? /iu),
      spanned(map(permanentPhrase(false, 'all'), withoutZone)),
    )(ctx, pos);
    if (!r.ok) return r;
    const phrase = r.value[1];
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        zone: 'stack',
        raw: ctx.text.slice(pos, r.pos).toLowerCase(),
        targets: phrase.value,
      },
      upTo: false,
      plural: false,
      other: false,
      span: phrase.span,
      rule: ID,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'spellTargets', noun },
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const UNBOUND_B_CONDITION_RULES = [CONDITION_IT_TARGETS_SPELL_OR_ABILITY_TARGETING];
