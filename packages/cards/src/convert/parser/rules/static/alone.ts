/**
 * Static ability rules of the creatures that can't attack or block alone (Mogg Flunkies, Loyal Pegasus, Pet Sehlat, Craven Hulk): a restriction of the permanent itself on how it is declared
 * (CR 506.5, 508.1a, 509.1a).
 */
import { literal, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic, IrStaticEffect } from '../../ir/types';
import { defineRule, spanned } from '../registry';

const PERIOD = literal('.');

/**
 * `static.cant-attack-block-alone`: "~ can't attack alone.", "~ can't block alone.", "~ can't attack or block alone." (CR 506.5: a creature attacks or blocks alone when it is the only creature
 * declared as an attacker or as a blocker; CR 508.1a, 509.1a: the declaration is refused). The subject is `~`; "can't attack or block alone" is two restrictions, one for each half. Not
 * read: another subject, a condition that lifts it ("~ can't attack alone unless it has a +1/+1 counter on it"), "can't block or attack alone".
 */
export const STATIC_CANT_ATTACK_BLOCK_ALONE = defineRule<IrStatic>({
  id: 'static.cant-attack-block-alone',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 506.5 (Attacking Creatures)',
    'CR 508.1a (Declare Attackers Step)',
    'CR 509.1a (Declare Blockers Step)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "~ can't attack alone.",
    '~ can’t attack alone.',
    "~ can't block alone.",
    "~ can't attack or block alone.",
  ],
  rejects: [
    "~ can't attack alone unless it has a +1/+1 counter on it.",
    "~ can't attack or block alone unless you control a Dragon.",
    "~ can't attack or block.",
    "~ can't attack or block unless you control a Dragon.",
    "~ can't block or attack alone.",
    "~ can't attack, block alone.",
    "~ can't attack alone",
    "Creatures you control can't attack alone.",
    "Enchanted creature can't attack alone.",
    "~ can't be blocked alone.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(
        sequence(
          spanned(literal('~')),
          pattern(/ can['’]t (attack or block|attack|block) alone/iu),
        ),
      ),
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    const [[self, words]] = r.value;
    const which = (words[1] ?? '').toLowerCase();
    const restrictions: ('cantAttackAlone' | 'cantBlockAlone')[] =
      which === 'attack or block'
        ? ['cantAttackAlone', 'cantBlockAlone']
        : which === 'attack'
          ? ['cantAttackAlone']
          : ['cantBlockAlone'];
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: self.span,
      rule: 'static.cant-attack-block-alone',
    };
    const effects: IrStaticEffect[] = restrictions.map(
      (restriction): IrStaticEffect => ({ kind: 'restriction', restriction }),
    );
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects,
        span: { start: pos, end: r.pos },
        rule: 'static.cant-attack-block-alone',
      },
      pos: r.pos,
    };
  },
});

export const ALONE_STATIC_RULES = [STATIC_CANT_ATTACK_BLOCK_ALONE];
