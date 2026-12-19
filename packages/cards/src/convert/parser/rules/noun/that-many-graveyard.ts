/**
 * Noun rule of the Glarb deck (Froghemoth): "up to that many target cards from their graveyard" in a combat damage trigger (CR 603.3d, 601.2c, 510.2).
 */
import { literal, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { graveyardPhrase } from './phrases';

const ID = 'noun.up-to-that-many-target-graveyard-cards';

/**
 * `noun.up-to-that-many-target-graveyard-cards`: "up to that many target cards from their graveyard" (Froghemoth, CR 603.3d, 601.2c, 510.2, 404.1): in "Whenever ~ deals combat damage to a
 * player, ...", one slot of none up to as many targets as the damage its event carries, cards of the graveyard of the player dealt it. The engine's `upToTriggerAmount` slot whose owner is
 * the trigger's player; the lowering reads it only in the body of such a trigger. Not read: a number, the singular, another graveyard ("your graveyard"), "that many" without "up to".
 */
export const NOUN_UP_TO_THAT_MANY_TARGET_GRAVEYARD_CARDS = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['up'],
  cites: [
    'CR 603.3d (Handling Triggered Abilities)',
    'CR 601.2c (Casting Spells)',
    'CR 510.2 (Combat Damage Step)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'up to that many target cards from their graveyard',
    "up to that many target cards from that player's graveyard",
    'up to that many target creature cards from their graveyard',
  ],
  rejects: [
    'up to that many target cards from your graveyard',
    'up to that many target card from their graveyard',
    'that many target cards from their graveyard',
    'up to two target cards from their graveyard',
    'up to that many target cards',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('up to that many target '),
      graveyardPhrase(true, 'fromTriggerPlayer'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, filter] = r.value;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { ...filter, raw: ctx.text.slice(pos, r.pos) },
      upTo: true,
      plural: true,
      other: false,
      upToTriggerAmount: true,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const THAT_MANY_GRAVEYARD_NOUN_RULES = [NOUN_UP_TO_THAT_MANY_TARGET_GRAVEYARD_CARDS].map(
  quietly,
);
