/**
 * Static ability rule: "Auras attached to permanents you control have umbra armor." (Umbra Mystic; CR 702.89a, 613.1f), the engine's `grantAbility` of the replacement `umbraArmor` to
 * the group of Auras.
 */
import { pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { staticOf } from './angels-words';

/**
 * `static.group-have-umbra-armor`: "Auras attached to permanents you control have umbra armor." (CR 702.89a: umbra armor is a static ability of an Aura, "If enchanted permanent would
 * be destroyed, instead remove all damage marked on it and destroy this Aura"; CR 613.1f: a group of Auras is given it in layer 6, so the destruction of the permanent each is attached
 * to is replaced as for a printed one). The group is the words `noun.auras-attached-to-your-permanents` reads. Not read: another group ("Auras you control have umbra armor"), the
 * singular, another keyword, a missing period, a duration, other words after it.
 */
export const STATIC_GROUP_HAVE_UMBRA_ARMOR = defineRule<IrStatic>({
  id: 'static.group-have-umbra-armor',
  family: 'static',
  leading: ['auras'],
  cites: ['CR 702.89a (Umbra Armor)', 'CR 613.1f (Interaction of Continuous Effects)'],
  examples: [
    'Auras attached to permanents you control have umbra armor.',
    'auras attached to permanents you control have umbra armor.',
  ],
  rejects: [
    'Auras attached to permanents you control have umbra armor',
    'Auras you control have umbra armor.',
    'Auras attached to permanents you control has umbra armor.',
    'Auras attached to permanents you control have flying.',
    'Auras attached to permanents you control have umbra armor until end of turn.',
    'Auras attached to permanents you control have umbra armor and flying.',
    'Aura attached to a permanent you control has umbra armor.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.auras-attached-to-your-permanents'] })),
      pattern(/ have umbra armor\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [noun] = r.value;
    return {
      ok: true,
      value: staticOf(
        'static.group-have-umbra-armor',
        noun,
        [{ kind: 'grantUmbraArmor' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const UMBRA_ARMOR_GROUP_STATIC_RULES = [STATIC_GROUP_HAVE_UMBRA_ARMOR].map(quietly);
