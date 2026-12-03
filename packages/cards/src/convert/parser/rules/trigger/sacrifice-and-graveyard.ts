/**
 * Trigger rule of Desert Warfare: "you sacrifice a Desert and whenever a Desert card is put into your graveyard from your hand or library" (CR 603.2c, 701.21, 404.1): one ability
 * that two events cause, each by its own words. It lowers to one engine ability for each event, sharing the effect, as `trigger.enters-and-cast` does.
 */
import { literal, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';

/**
 * `trigger.sacrifice-and-graveyard`: "you sacrifice a Desert and whenever a Desert card is put into your graveyard from your hand or library". The first event is `trigger.sacrifice` by
 * the controller, the second a card put into the controller's graveyard from the hand or the library. Not read: another player sacrificing, "when" for the second, a comma, another
 * second event, a third event.
 */
export const TRIGGER_SACRIFICE_AND_GRAVEYARD = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.sacrifice-and-graveyard',
    family: 'trigger',
    leading: ['you'],
    cites: [
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 701.21 (Sacrifice)',
      'CR 404.1 (Graveyard)',
    ],
    examples: [
      'you sacrifice a Desert and whenever a Desert card is put into your graveyard from your hand or library',
      'you sacrifice a land and whenever a land card is put into your graveyard from your hand or library',
    ],
    rejects: [
      'you sacrifice a Desert and whenever a Desert card is put into your graveyard from your hand or library and whenever you sacrifice a Desert',
      'you sacrifice a Desert, and whenever a Desert card is put into your graveyard from your hand or library',
      'you sacrifice a Desert or whenever a Desert card is put into your graveyard from your hand or library',
      'you sacrifice a Desert and when a Desert card is put into your graveyard from your hand or library',
      'you sacrifice a Desert and whenever a Desert card is put into your graveyard from anywhere other than the battlefield',
      'you sacrifice a Desert and whenever you cast a creature spell',
      'a player sacrifices a Desert and whenever a Desert card is put into your graveyard from your hand or library',
      'an opponent sacrifices a Desert and whenever a Desert card is put into your graveyard from your hand or library',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        satisfy(
          family<IrTrigger>('trigger', { only: ['trigger.sacrifice'] }),
          (t) => t.actor?.det === 'you',
        ),
        literal(' and whenever '),
        satisfy(
          family<IrTrigger>('trigger', { only: ['trigger.graveyard-events'] }),
          (t) => t.fromHandOrLibrary === true && t.alternatives === undefined,
        ),
      )(ctx, pos);
      if (!r.ok) return r;
      const [sacrifice, , put] = r.value;
      return {
        ok: true,
        value: {
          ...sacrifice,
          span: { start: pos, end: r.pos },
          rule: 'trigger.sacrifice-and-graveyard',
          alternatives: [put],
        },
        pos: r.pos,
      };
    },
  }),
);

export const SACRIFICE_AND_GRAVEYARD_TRIGGER_RULES = [TRIGGER_SACRIFICE_AND_GRAVEYARD];
