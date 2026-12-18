/**
 * The "unless" of an instruction that the permanent with the ability skips when it entered this turn (Moon-Circuit Hacker: "discard a card unless ~ entered this turn", CR 400.7,
 * 608.2c). The sentence rules attach it to the one clause it follows (`IrClause.condition`); the clause applies when the permanent did NOT enter this turn, so the node is
 * `not thisEnteredThisTurn`, which the lowering reads as the engine's `conditional` of that one instruction, checked as it comes up.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

const ID = 'condition.unless-this-entered-this-turn';

/**
 * `condition.unless-this-entered-this-turn`: "unless ~ entered this turn", "unless ~ entered the battlefield this turn" (CR 400.7: the permanent is the object that entered
 * during this turn). Not read: "it", another permanent, "didn't enter", another time.
 */
export const CONDITION_UNLESS_THIS_ENTERED_THIS_TURN = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['unless'],
  cites: ['CR 400.7 (Objects)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['unless ~ entered this turn', 'unless ~ entered the battlefield this turn'],
  rejects: [
    'unless it entered this turn',
    'unless a creature entered this turn',
    "unless ~ didn't enter this turn",
    'unless ~ entered last turn',
    'unless ~ entered',
    'if ~ entered this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`unless ~ entered (?:the battlefield )?this turn${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const entered: IrCondition = {
      kind: 'condition',
      test: { kind: 'thisEnteredThisTurn' },
      span: { start: pos + 'unless '.length, end: r.pos },
      rule: ID,
    };
    return {
      ok: true,
      value: { kind: 'condition', test: { kind: 'not', term: entered }, span, rule: ID },
      pos: r.pos,
    };
  },
});

export const UNLESS_ENTERED_CONDITION_RULES = [CONDITION_UNLESS_THIS_ENTERED_THIS_TURN];
