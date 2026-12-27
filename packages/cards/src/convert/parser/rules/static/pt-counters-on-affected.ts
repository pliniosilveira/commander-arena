/**
 * Static rule of Clamavus: "Each creature you control gets +1/+1 for each +1/+1 counter on it." (CR 122.1, 613.4c, 611.3a), the engine's `countersOnAffected`: the bonus of each creature of
 * the group is its own count of counters.
 */
import { choice, fail, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';
import { staticOf } from './angels-words';

/**
 * `static.pt-counters-on-affected`: "Each creature you control gets +1/+1 for each +1/+1 counter on it." (CR 122.1: the counters of one kind a permanent has; CR 613.4c, 611.3a: the bonus is
 * worked out each time the characteristics are, so it follows the counters, and each creature of the group has its own). The step is +1 or +0 for each of power and toughness (not both 0), the
 * kind is a word or "+1/+1", or none ("for each counter on it": every kind added together); "it" goes with "each ...", "them" with the plural group. Not read: another step, a minus, counters on
 * another permanent ("on ~", "on target creature"), a duration, a keyword besides, a subject that is not a group.
 */
export const STATIC_PT_COUNTERS_ON_AFFECTED = defineRule<IrStatic>({
  id: 'static.pt-counters-on-affected',
  family: 'static',
  leading: [],
  cites: [
    'CR 122.1 (Counters)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 611.3a (Continuous Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Each creature you control gets +1/+1 for each +1/+1 counter on it.',
    'Each creature you control gets +1/+0 for each +1/+1 counter on it.',
    'Creatures you control get +1/+1 for each +1/+1 counter on them.',
    'Each other creature you control gets +0/+1 for each charge counter on it.',
    'Each creature you control gets +1/+1 for each counter on it.',
    // Toxrill (CR 122.1, 613.4c): each counter takes 1 away.
    "Creatures you don't control get -1/-1 for each slime counter on them.",
    'Each creature you control gets -1/-0 for each +1/+1 counter on it.',
  ],
  rejects: [
    'Each creature you control gets +1/+1 for each +1/+1 counter on it',
    'Each creature you control gets +2/+2 for each +1/+1 counter on it.',
    'Each creature you control gets +0/+0 for each +1/+1 counter on it.',
    'Each creature you control gets +1/-1 for each +1/+1 counter on it.',
    'Each creature you control gets -0/-0 for each +1/+1 counter on it.',
    'Each creature you control gets +1/+1 for each +1/+1 counter on ~.',
    'Each creature you control gets +1/+1 for each +1/+1 counter on target creature.',
    'Each creature you control gets +1/+1 for each +1/+1 counters on it.',
    'Each creature you control gets +1/+1 for each +1/+1 counter on them.',
    'Creatures you control get +1/+1 for each +1/+1 counter on it.',
    'Each creature you control gets +1/+1 for each creature counter on it.',
    'Each creature you control gets +1/+1 for each +1/+1 counter on it until end of turn.',
    'Each creature you control gets +1/+1 for each +1/+1 counter on it and has flying.',
    '~ gets +1/+1 for each +1/+1 counter on it.',
  ],
  parse: (ctx, pos) => {
    const verb = (only: readonly string[], gets: string, it: string) =>
      sequence(
        quiet(family<IrNoun>('noun', { only })),
        pattern(new RegExp(` ${gets} ([+-])([01])\\/\\1([01])(?![\\p{L}\\p{N}/])`, 'u')),
        pattern(
          new RegExp(
            ` for each (?:([+-]\\d+\\/[+-]\\d+|[a-z]+) )?counter on ${it}(?![\\p{L}\\p{N}])\\.`,
            'u',
          ),
        ),
      );
    const r = choice(
      verb(['noun.each-permanent'], 'gets', 'it'),
      verb(['noun.plain-permanents', 'noun.other-permanents'], 'get', 'them'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, step, counted] = r.value;
    const negative = step[1] === '-';
    const power = Number(step[2]);
    const toughness = Number(step[3]);
    const counter = counted[1];
    if (
      (power === 0 && toughness === 0) ||
      (counter !== undefined && /^(?:creatures?|cards?|permanents?|lands?)$/u.test(counter))
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: staticOf(
        'static.pt-counters-on-affected',
        subject,
        [
          {
            kind: 'ptCountersOnAffected',
            power: power === 1,
            toughness: toughness === 1,
            ...(counter === undefined ? {} : { counter }),
            ...(negative ? { negative: true } : {}),
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.pt-attached-to-affected`: "Each creature you control gets +2/+0 for each Equipment attached to it." (Bruenor Battlehammer; CR 301.5, 303.4, 613.4c, 611.3a: each creature of the
 * group counts the Equipment or Auras attached to it). The engine's `attachedToAffected`. Not read: a minus, another attachment ("on ~"), a duration, a subject that is not a group.
 */
export const STATIC_PT_ATTACHED_TO_AFFECTED = defineRule<IrStatic>({
  id: 'static.pt-attached-to-affected',
  family: 'static',
  leading: [],
  cites: [
    'CR 301.5 (Artifacts)',
    'CR 303.4 (Enchantments)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: [
    'Each creature you control gets +2/+0 for each Equipment attached to it.',
    'Creatures you control get +1/+1 for each Aura attached to them.',
  ],
  rejects: [
    'Each creature you control gets +2/+0 for each Equipment attached to it',
    'Each creature you control gets +0/+0 for each Equipment attached to it.',
    'Each creature you control gets -2/+0 for each Equipment attached to it.',
    'Each creature you control gets +2/+0 for each Equipment attached to ~.',
    'Each creature you control gets +2/+0 for each Equipment attached to them.',
    'Each creature you control gets +2/+0 for each artifact attached to it.',
    'Each creature you control gets +2/+0 for each Equipment attached to it until end of turn.',
    '~ gets +2/+0 for each Equipment attached to it.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.pt-attached-to-affected';
    const verb = (only: readonly string[], gets: string, it: string) =>
      sequence(
        quiet(family<IrNoun>('noun', { only })),
        pattern(new RegExp(` ${gets} \\+(\\d)\\/\\+(\\d)(?![\\p{L}\\p{N}/])`, 'u')),
        pattern(
          new RegExp(` for each (Equipment|Aura) attached to ${it}(?![\\p{L}\\p{N}])\\.`, 'u'),
        ),
      );
    const r = choice(
      verb(['noun.each-permanent'], 'gets', 'it'),
      verb(['noun.plain-permanents', 'noun.other-permanents'], 'get', 'them'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, step, counted] = r.value;
    const power = Number(step[1]);
    const toughness = Number(step[2]);
    if (power === 0 && toughness === 0) return fail(ctx, pos);
    return {
      ok: true,
      value: staticOf(
        id,
        subject,
        [
          {
            kind: 'ptAttachedToAffected',
            power,
            toughness,
            subtype: counted[1] === 'Aura' ? 'Aura' : 'Equipment',
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.pt-same-name`: "Each nontoken creature you control gets +1/+1 for each other creature you control with the same name as that creature." (Mirror Box; CR 201.2, 201.2a,
 * 613.4c, 611.3a: each creature of the group has its own count of the other creatures that share its name). The engine's `sameNameAsAffected`. Not read: another counted kind or
 * controller, a minus, a duration, a subject that is not a group.
 */
export const STATIC_PT_SAME_NAME = defineRule<IrStatic>({
  id: 'static.pt-same-name',
  family: 'static',
  leading: [],
  cites: [
    'CR 201.2 (Name)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 611.3a (Continuous Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Each nontoken creature you control gets +1/+1 for each other creature you control with the same name as that creature.',
  ],
  rejects: [
    'Each nontoken creature you control gets +1/+1 for each other creature you control with the same name as that creature',
    'Each nontoken creature you control gets +2/+2 for each other creature you control with the same name as that creature.',
    'Each nontoken creature you control gets +1/+1 for each creature you control with the same name as that creature.',
    'Each nontoken creature you control gets +1/+1 for each other creature with the same name as that creature.',
    'Each nontoken creature you control gets +1/+1 for each other creature you control with the same name as ~.',
    'Each nontoken creature you control gets -1/-1 for each other creature you control with the same name as that creature.',
    'Each nontoken creature you control gets +1/+1 for each other creature you control with the same name as that creature until end of turn.',
    '~ gets +1/+1 for each other creature you control with the same name as that creature.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.each-permanent'] })),
      pattern(
        / gets \+1\/\+1 for each other creature you control with the same name as that creature\./u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject] = r.value;
    return {
      ok: true,
      value: staticOf(
        'static.pt-same-name',
        subject,
        [{ kind: 'ptSameNameAsAffected' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const PT_COUNTERS_ON_AFFECTED_STATIC_RULES = [
  STATIC_PT_COUNTERS_ON_AFFECTED,
  STATIC_PT_SAME_NAME,
];
