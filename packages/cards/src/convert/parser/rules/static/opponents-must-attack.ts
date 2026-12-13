/**
 * Static ability rule of Seeker of Slaanesh: "Each opponent must attack with at least one creature each combat if able." (CR 508.1d, 604.1), the engine's
 * `opponentsMustAttack`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.opponents-must-attack`: "Each opponent must attack with at least one creature each combat if able." (CR 508.1d: a requirement on each opponent of the controller to
 * declare at least one attacker; CR 604.1: a static ability of the permanent). The subject is the controller of the permanent. Not read: another group ("Each player",
 * "Your opponents"), "at least two creatures", "each turn", a duration or a condition, and more words after it.
 */
export const STATIC_OPPONENTS_MUST_ATTACK = defineRule<IrStatic>({
  id: 'static.opponents-must-attack',
  family: 'static',
  leading: ['each'],
  cites: ['CR 508.1d (Declare Attackers Step)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ['Each opponent must attack with at least one creature each combat if able.'],
  rejects: [
    'Each opponent must attack with at least one creature each combat if able',
    'Each player must attack with at least one creature each combat if able.',
    'Each opponent must attack with at least two creatures each combat if able.',
    'Each opponent must attack with at least one creature each turn if able.',
    'Each opponent must attack with at least one creature each combat.',
    'Each opponent must attack with at least one creature each combat if able until end of turn.',
    'Each opponent must attack with at least one creature each combat if able and you draw a card.',
    'Target opponent must attack with at least one creature each combat if able.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('each opponent')),
      pattern(/ must attack with at least one creature each combat if able/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who] = r.value;
    return {
      ok: true,
      value: staticOf(
        'static.opponents-must-attack',
        subjectNoun('you', 'each opponent', who.span, 'static.opponents-must-attack'),
        [{ kind: 'opponentsMustAttack' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const OPPONENTS_MUST_ATTACK_STATIC_RULES = [STATIC_OPPONENTS_MUST_ATTACK].map(quietly);
