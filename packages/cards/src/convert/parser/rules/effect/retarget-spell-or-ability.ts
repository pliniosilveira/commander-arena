/**
 * `effect.choose-new-targets-of-target`: "You may choose new targets for target spell or ability." (Deflecting Swat; CR 115.7, 115.7d: the player may leave any number of the targets as
 * they are, and the new ones must be legal; 115.7f: what it divides stays divided). The engine's `chooseNewTargets` of the target spell or ability on the stack. Not read: another kind of
 * target ("target creature"), only spells or only abilities, "any number of other spells", "change the targets", no "you may" before a sentence that is not an instruction, more words after.
 */
import { fail, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.choose-new-targets-of-target';

export const EFFECT_CHOOSE_NEW_TARGETS_OF_TARGET = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['you', 'choose'],
  cites: [
    'CR 115.7 (Targets)',
    'CR 115.7d (Targets)',
    'CR 115.7f (Targets)',
    'CR 608.2b (Resolving Spells and Abilities)',
  ],
  examples: [
    'you may choose new targets for target spell or ability',
    'You may choose new targets for target spell or ability',
    'choose new targets for target spell or ability',
  ],
  rejects: [
    'you may choose new targets for target spell',
    'you may choose new targets for target ability',
    'you may choose new targets for target creature',
    'you may choose new targets for target spell or ability you control',
    'you may choose new targets for any number of other spells and/or abilities',
    'you may choose new targets for target instant or sorcery spell',
    'you may change the targets of target spell or ability',
    'you may choose new targets for target spell or ability and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /(?:you may )?choose new targets for target spell or ability(?![\p{L}\p{N}'’])(?= ?\.|$)/iu,
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const spell: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { zone: 'stack', raw: 'target spell or ability' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'chooseNewTargetsOfTarget', { spell }, span)],
      pos: r.pos,
    };
  },
});

export const RETARGET_SPELL_OR_ABILITY_EFFECT_RULES = [EFFECT_CHOOSE_NEW_TARGETS_OF_TARGET].map(
  quietly,
);
