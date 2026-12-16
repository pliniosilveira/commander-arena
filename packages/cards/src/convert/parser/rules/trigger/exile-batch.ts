/**
 * Trigger rule of the Hero of Bretagard and Ranar the Ever-Watchful cards: "one or more cards are put into exile from your hand or a spell or ability you control exiles one or
 * more permanents from the battlefield" (CR 603.2c, 400.7, 406.1).
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';

/**
 * `trigger.exiled-hand-or-by-you`: "one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield"
 * (CR 603.2c: the ability triggers once however many cards and permanents were exiled together; CR 406.1: exile; CR 400.7: a card put into exile from a hand, or a permanent
 * a spell or ability exiled). The engine's `exiledBatch` with both parts. Not read: one part alone (a different ability), another player's hand, an opponent's spell or ability,
 * a number, another zone.
 */
export const TRIGGER_EXILED_HAND_OR_BY_YOU = defineRule<IrTrigger>({
  id: 'trigger.exiled-hand-or-by-you',
  family: 'trigger',
  leading: ['one'],
  cites: ['CR 603.2c (Handling Triggered Abilities)', 'CR 400.7 (Zones)', 'CR 406.1 (Exile)'],
  examples: [
    'one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield',
  ],
  rejects: [
    'one or more cards are put into exile from your hand',
    'one or more cards are put into exile from your hand or a spell or ability exiles one or more permanents from the battlefield',
    'one or more cards are put into exile from your hand or a spell or ability an opponent controls exiles one or more permanents from the battlefield',
    'one or more cards are put into exile from a hand or a spell or ability you control exiles one or more permanents from the battlefield',
    'one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from a graveyard',
    'one or more cards are put into exile from your hand or a spell or ability you control exiles a permanent from the battlefield',
    'two or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield',
    'one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield(?![\p{L}\p{N}])(?!\s+and)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'exiledBatch',
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.exiled-hand-or-by-you',
      },
      pos: r.pos,
    };
  },
});

export const EXILE_BATCH_TRIGGER_RULES = [TRIGGER_EXILED_HAND_OR_BY_YOU].map(quietly);
