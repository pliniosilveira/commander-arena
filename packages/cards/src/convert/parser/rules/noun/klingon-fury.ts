/**
 * Noun rule of the Klingon Fury deck (issue 77): "all creatures that attacked this turn" (Own the Day, World at War).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY, permanentPhrase } from './phrases';

/**
 * `noun.all-attacked-this-turn`: "all creatures that attacked this turn" (CR 508.1, 508.4: a creature that was declared as an attacker in any combat phase this turn, whoever controls it;
 * one put onto the battlefield attacking was never declared, so it is not one). The engine's `attackedThisTurn`, read from the turn log as the effect resolves (CR 608.2c). Not read:
 * "each", "other", a singular, a controller other than "you control" (Overpowering Attack's "all creatures you control that attacked this turn" is read), "attacking" (the creatures attacking
 * now), another time ("that attacked last turn").
 */
export const NOUN_ALL_ATTACKED_THIS_TURN = defineRule<IrNoun>({
  id: 'noun.all-attacked-this-turn',
  family: 'noun',
  leading: ['all'],
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 508.4 (Declare Attackers Step)'],
  examples: [
    'all creatures that attacked this turn',
    'all creatures you control that attacked this turn',
  ],
  rejects: [
    'all creatures',
    'all creatures that attacked',
    'all creatures that attacked last turn',
    'all attacking creatures',
    'all creature that attacked this turn',
    'each creature that attacked this turn',
    'all other creatures that attacked this turn',
    'all creatures your opponents control that attacked this turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('all '),
      permanentPhrase(true, 'all'),
      pattern(new RegExp(` that attacked this turn${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const filter = r.value[1];
    if ((filter.controller ?? 'you') !== 'you' || filter.attacking === true) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'each',
        filter: { ...filter, attackedThisTurn: true, raw: ctx.text.slice(pos, r.pos) },
        upTo: false,
        plural: true,
        other: false,
        span: { start: pos, end: r.pos },
        rule: 'noun.all-attacked-this-turn',
      },
      pos: r.pos,
    };
  },
});

export const KLINGON_FURY_NOUN_RULES = [NOUN_ALL_ATTACKED_THIS_TURN];
