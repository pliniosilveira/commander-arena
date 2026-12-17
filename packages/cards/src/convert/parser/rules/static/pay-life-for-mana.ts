/**
 * Static ability rule: "For each {B} in a cost, you may pay 2 life rather than pay that mana." (K'rrik, Son of Yawgmoth; CR 107.4f, 118.3, 119.4), the engine's
 * `payLifeForColoredMana` ability of the permanent.
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const COLOR_SYMBOL = pattern(/\{([WUBRG])\}/);

/**
 * `static.pay-life-for-colored-mana`: "For each {B} in a cost, you may pay 2 life rather than pay that mana." (CR 107.4f: a Phyrexian symbol is paid with mana of its color or with 2 life;
 * CR 118.3: a cost is paid by the player who has the permission; CR 119.4: life is paid only as far as the life total allows). The player is the controller of the permanent ("you");
 * the sentence is the permanent's own ability and says nothing of a condition. Not read: another amount of life ("pay 1 life"), another symbol than one color ("{C}", "{1}", a
 * hybrid symbol), "each opponent", a restriction to a kind of cost ("in a spell's cost"), a missing period and words after it.
 */
export const STATIC_PAY_LIFE_FOR_COLORED_MANA = defineRule<IrStatic>({
  id: 'static.pay-life-for-colored-mana',
  family: 'static',
  leading: ['for'],
  cites: [
    'CR 107.4f (Mana Symbols)',
    'CR 118.3 (Costs)',
    'CR 119.4 (Life)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'For each {B} in a cost, you may pay 2 life rather than pay that mana.',
    'For each {R} in a cost, you may pay 2 life rather than pay that mana.',
  ],
  rejects: [
    'For each {B} in a cost, you may pay 2 life rather than pay that mana',
    'For each {C} in a cost, you may pay 2 life rather than pay that mana.',
    'For each {1} in a cost, you may pay 2 life rather than pay that mana.',
    'For each {B/R} in a cost, you may pay 2 life rather than pay that mana.',
    'For each {B} in a cost, you may pay 1 life rather than pay that mana.',
    'For each {B} in a cost, you may pay 3 life rather than pay that mana.',
    'For each {B} in a spell’s cost, you may pay 2 life rather than pay that mana.',
    'For each {B} in a cost, each opponent may pay 2 life rather than pay that mana.',
    'For each {B} in a cost, you may pay 2 life rather than pay that mana. Draw a card.',
    'For each {B} in a cost, you must pay 2 life rather than pay that mana.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.pay-life-for-colored-mana';
    const r = sequence(
      literal('For each '),
      map(COLOR_SYMBOL, (m) => m[1] as 'W' | 'U' | 'B' | 'R' | 'G'),
      literal(' in a cost, '),
      spanned(literal('you')),
      literal(' may pay 2 life rather than pay that mana.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, color, , you] = r.value;
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', you.span, id),
        [{ kind: 'payLifeForColoredMana', color }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const PAY_LIFE_FOR_MANA_STATIC_RULES = [STATIC_PAY_LIFE_FOR_COLORED_MANA].map(quietly);
