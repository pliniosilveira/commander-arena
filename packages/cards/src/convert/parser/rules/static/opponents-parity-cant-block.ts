/**
 * Static ability rule: "Your opponents can't block with creatures with even mana values." (Void Winnower; CR 509.1a, 202.3, 604.1), the engine's `cantBlock` restriction of a group:
 * the creatures the opponents of the controller control whose mana value is odd or even as the blockers are declared (zero is even, CR 202.3).
 */
import { pattern } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { staticOf } from './angels-words';

const ID = 'static.opponents-parity-cant-block';

/**
 * `static.opponents-parity-cant-block`: "Your opponents can't block with creatures with even mana values." (CR 509.1a: a creature that can't block is not declared as a blocker; CR 202.3:
 * a mana value is odd or even; CR 604.1: a static ability). The engine's `restriction` `cantBlock` whose subject is the creatures the opponents of the controller control with a mana value
 * of that parity. Not read: another quality (power, toughness), "you", "creatures", a card type other than creature, "can't attack", a number, a condition, more words after it.
 */
export const STATIC_OPPONENTS_PARITY_CANT_BLOCK = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['your'],
  cites: [
    'CR 509.1a (Declare Blockers Step)',
    'CR 202.3 (Mana Cost and Color)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Your opponents can't block with creatures with even mana values.",
    'Your opponents can’t block with creatures with odd mana values.',
  ],
  rejects: [
    "Your opponents can't block with creatures with even mana values",
    "Your opponents can't block with creatures with even power.",
    "Your opponents can't attack with creatures with even mana values.",
    "You can't block with creatures with even mana values.",
    "Your opponents can't block with artifacts with even mana values.",
    "Your opponents can't block with creatures with mana value 3.",
    "Your opponents can't block with creatures with even mana values. Draw a card.",
    "Your opponents can't block with creatures with even mana value.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /your opponents can['’]t block with creatures with (odd|even) mana values\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const parity = (r.value[1] ?? '').toLowerCase() === 'odd' ? 'odd' : 'even';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        raw: ctx.text.slice(pos, r.pos),
        types: ['creature'],
        controller: 'opponent',
        manaValueParity: parity,
      },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return {
      ok: true,
      value: staticOf(ID, subject, [{ kind: 'restriction', restriction: 'cantBlock' }], pos, r.pos),
      pos: r.pos,
    };
  },
});

export const OPPONENTS_PARITY_CANT_BLOCK_STATIC_RULES = [STATIC_OPPONENTS_PARITY_CANT_BLOCK].map(
  quietly,
);
