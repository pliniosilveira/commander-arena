/**
 * `effect.becomes-copy-of-that-card-keeping-this-ability`: "~ becomes a copy of that card, except it has this ability" (Shadow Kin, group 9 of the Undead Unleashed deck; CR 707.2, 707.9b,
 * 613.2a, 400.7j, 608.2c: this permanent gets the copiable values of the card an earlier instruction moved, as they are when the instruction runs, for good; it has the ability that is
 * resolving besides, as part of those values, so it does the same again the next time the ability triggers). The engine's `becomeCopy` of `this` from `moved`, `permanent`, with
 * `withThisAbility`; the name is the card's own, as the text keeps none. Not read: a duration, another subject, "that creature" or a target for the copied object, another exception (a
 * name, a type, a keyword), no "this ability". The lowering accepts the card only after the choice of a card from among the cards a mill put into graveyards.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.becomes-copy-of-that-card-keeping-this-ability';

export const EFFECT_BECOMES_COPY_OF_THAT_CARD_KEEPING_THIS_ABILITY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 400.7j (General)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    '~ becomes a copy of that card, except it has this ability',
    '~ becomes a copy of that creature card, except it has this ability',
  ],
  rejects: [
    '~ becomes a copy of that card',
    '~ becomes a copy of that card, except it has this ability and flying',
    '~ becomes a copy of that card until end of turn, except it has this ability',
    '~ becomes a copy of that card, except its name is ~ and it has this ability',
    '~ becomes a copy of that card, except it has flying',
    '~ becomes a copy of that creature, except it has this ability',
    '~ becomes a copy of target creature card in a graveyard, except it has this ability',
    '~ becomes a copy of those cards, except it has this ability',
    'it becomes a copy of that card, except it has this ability',
    'that creature becomes a copy of that card, except it has this ability',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // The permanent itself is not a noun of the clause: "~" would be the nearest thing "that card" could name for the binding pass, and it is the card before it that is meant.
      literal('~ becomes a copy of '),
      family<IrNoun>('noun', { only: ['noun.that-card'] }),
      spanned(pattern(/, except it has this ability(?![\p{L}\p{N}])/iu)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, of, except] = r.value;
    const flag: IrArg = { kind: 'flag', value: true, span: except.span, rule: ID };
    const clause = makeClause(
      ID,
      'becomeCopyOfThatCardKeepingAbility',
      { of, thisAbility: flag },
      { start: pos, end: r.pos },
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

export const UNDEAD_UNLEASHED_E_EFFECT_RULES = [
  quietly(EFFECT_BECOMES_COPY_OF_THAT_CARD_KEEPING_THIS_ABILITY),
];
