/**
 * Trigger rule of the Sauron deck (March from the Black Gate): "~ enters and whenever an Army you control attacks" (CR 603.2c, 603.6a, 508.1, 508.2a): one ability that two events
 * cause, each by its own words ("When ~ enters and whenever ..."). It lowers to one engine ability for each event, sharing the effect, as `trigger.enters-and-upkeep` does.
 */
import { literal, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';

/**
 * `trigger.enters-and-attacks`: "~ enters and whenever a creature you control attacks". The first event is `~` entering and the second is `trigger.attacks` as the card writes it
 * (a creature of a kind, or another permanent, attacks). Not read: another first event, "when" for the second, a comma, a second event that is not an attack, a third event.
 */
export const TRIGGER_ENTERS_AND_ATTACKS = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.enters-and-attacks',
    family: 'trigger',
    leading: ['~'],
    cites: [
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 603.6a (Handling Triggered Abilities)',
      'CR 508.1 (Declare Attackers Step)',
    ],
    examples: [
      '~ enters and whenever an Army you control attacks',
      '~ enters and whenever a creature you control attacks',
      '~ enters and whenever another creature you control attacks',
    ],
    rejects: [
      '~ enters and whenever an Army you control attacks and whenever a creature dies',
      '~ enters, and whenever an Army you control attacks',
      '~ enters or whenever an Army you control attacks',
      '~ enters and when an Army you control attacks',
      '~ enters and an Army you control attacks',
      '~ enters and whenever an Army you control blocks',
      '~ enters and whenever you cast a creature spell',
      '~ enters and whenever ~ attacks you',
      '~ dies and whenever an Army you control attacks',
      'another creature enters and whenever an Army you control attacks',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        satisfy(
          family<IrTrigger>('trigger', { only: ['trigger.enters'] }),
          (t) => t.subject?.det === 'self',
        ),
        literal(' and whenever '),
        family<IrTrigger>('trigger', { only: ['trigger.attacks'] }),
      )(ctx, pos);
      if (!r.ok) return r;
      const [enters, , attacks] = r.value;
      return {
        ok: true,
        value: {
          ...enters,
          span: { start: pos, end: r.pos },
          rule: 'trigger.enters-and-attacks',
          alternatives: [attacks],
        },
        pos: r.pos,
      };
    },
  }),
);

/**
 * `trigger.cast-self-and-attacks`: "you cast ~ and whenever ~ attacks" (Titans' Vanguard, issue 115; CR 601.2i, 603.2, 603.2c, 508.1): one ability that two events cause, each by its
 * own words. The first is `trigger.cast-self` (the spell's own ability, which works on the stack) and the second `trigger.attacks` of the permanent itself; it lowers to one engine
 * ability for each event, sharing the effect, as `trigger.enters-and-attacks` does. Not read: another attacker, "when" for the second, a comma, a third event.
 */
export const TRIGGER_CAST_SELF_AND_ATTACKS = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.cast-self-and-attacks',
    family: 'trigger',
    leading: ['you'],
    cites: [
      'CR 601.2i (Casting Spells)',
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 508.1 (Declare Attackers Step)',
    ],
    examples: ['you cast ~ and whenever ~ attacks', 'you cast this spell and whenever ~ attacks'],
    rejects: [
      'you cast ~ and whenever ~ attacks and whenever a creature dies',
      'you cast ~, and whenever ~ attacks',
      'you cast ~ or whenever ~ attacks',
      'you cast ~ and when ~ attacks',
      'you cast ~ and whenever a creature you control attacks',
      'you cast ~ and whenever ~ blocks',
      'you cast a spell and whenever ~ attacks',
      'you cast ~ and whenever ~ attacks you',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        family<IrTrigger>('trigger', { only: ['trigger.cast-self'] }),
        literal(' and whenever '),
        satisfy(
          family<IrTrigger>('trigger', { only: ['trigger.attacks'] }),
          (t) => t.subject?.det === 'self',
        ),
      )(ctx, pos);
      if (!r.ok) return r;
      const [cast, , attacks] = r.value;
      return {
        ok: true,
        value: {
          ...cast,
          span: { start: pos, end: r.pos },
          rule: 'trigger.cast-self-and-attacks',
          alternatives: [attacks],
        },
        pos: r.pos,
      };
    },
  }),
);

export const ENTERS_AND_ATTACKS_TRIGGER_RULES = [
  TRIGGER_ENTERS_AND_ATTACKS,
  TRIGGER_CAST_SELF_AND_ATTACKS,
];
