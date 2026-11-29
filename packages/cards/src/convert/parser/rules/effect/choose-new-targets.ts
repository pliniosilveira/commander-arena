/**
 * `effect.choose-new-targets`: "You may choose new targets for any number of other spells and/or abilities." (Boltbender; CR 115.7, 115.7d: the player may leave any number of the
 * targets of a spell or ability as they are, and the new ones must be legal; 115.7f: what it divides stays divided). The engine's `chooseNewTargets`, asked for each other spell or ability
 * on the stack that has a target. Not read: another number ("a spell"), "target spell", only spells or only abilities, "you may change", "for the copy" (`copySpell` says that), no "you may".
 */
import { fail, pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

export const EFFECT_CHOOSE_NEW_TARGETS = defineRule<Clauses>({
  id: 'effect.choose-new-targets',
  family: 'effect',
  leading: ['you', 'choose'],
  cites: [
    'CR 115.7 (Targets)',
    'CR 115.7d (Targets)',
    'CR 115.7f (Targets)',
    'CR 608.2b (Resolving Spells and Abilities)',
  ],
  examples: [
    'you may choose new targets for any number of other spells and/or abilities',
    'You may choose new targets for any number of other spells and/or abilities',
    'choose new targets for any number of other spells and/or abilities',
  ],
  rejects: [
    'you may choose new targets for any number of other spells',
    'you may choose new targets for target spell',
    'you may choose new targets for any number of spells and/or abilities',
    'you may choose new targets for any number of other spells and/or abilities you control',
    'you choose new targets for any number of other spells and/or abilities',
    'you may change the targets of any number of other spells and/or abilities',
    'you may choose new targets for the copy',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.choose-new-targets';
    // In an ability the offer ("you may") is read before the instruction (the clause is then optional); in the text of a spell it is part of the sentence. One pattern, so that a
    // sentence that only starts with "you may" fails where it starts and the diagnostic keeps naming the closest rule of that sentence.
    const r = pattern(
      /(?:you may )?choose new targets for any number of other spells and\/or abilities(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'chooseNewTargets', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

export const CHOOSE_NEW_TARGETS_EFFECT_RULES = [EFFECT_CHOOSE_NEW_TARGETS];
