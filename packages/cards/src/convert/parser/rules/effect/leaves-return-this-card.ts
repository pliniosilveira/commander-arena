/**
 * Effect rule of the Necron Dynasties deck, issue 163 (Lucius the Eternal): "When that creature leaves the battlefield, return this card from exile to the battlefield under its
 * owner's control." The sentence after "exile it and choose target creature an opponent controls": a delayed triggered ability about the creature the sentence before it chose.
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { BOUNDARY } from './dragons';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.that-creature-leaves-return-this-card`: "when that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control" (CR 603.7,
 * 603.7c: a delayed triggered ability about the creature chosen by the instruction before it, which triggers the first time that creature leaves the battlefield; CR 603.6c: to any zone;
 * CR 400.7: the card is the one the instruction before it exiled, found only while it is still in exile; CR 110.2: under its owner's control). The engine's `delayedLeaves`. Not read:
 * "those creatures", "it", "dies", "whenever", another zone, another destination, "you may", "under your control", another instruction after it.
 */
export const EFFECT_THAT_CREATURE_LEAVES_RETURN_THIS_CARD = defineRule<Clauses>({
  id: 'effect.that-creature-leaves-return-this-card',
  family: 'effect',
  leading: ['when'],
  cites: [
    'CR 603.7 (Handling Triggered Abilities)',
    'CR 603.7c (Handling Triggered Abilities)',
    'CR 603.6c (Handling Triggered Abilities)',
    'CR 400.7 (General)',
    'CR 110.2 (Permanents)',
  ],
  examples: [
    "when that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control",
    "When that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control",
  ],
  rejects: [
    "when that creature dies, return this card from exile to the battlefield under its owner's control",
    "when those creatures leave the battlefield, return this card from exile to the battlefield under its owner's control",
    "when it leaves the battlefield, return this card from exile to the battlefield under its owner's control",
    "whenever that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control",
    "when that creature leaves the battlefield, you may return this card from exile to the battlefield under its owner's control",
    'when that creature leaves the battlefield, return this card from exile to your hand',
    'when that creature leaves the battlefield, return this card from exile to the battlefield under your control',
    "when that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control and draw a card",
    "when that creature leaves the battlefield, return that card from exile to the battlefield under its owner's control",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `when that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.that-creature-leaves-return-this-card',
          'thatCreatureLeavesReturnThisCard',
          {},
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const LEAVES_RETURN_THIS_CARD_EFFECT_RULES = [EFFECT_THAT_CREATURE_LEAVES_RETURN_THIS_CARD];
