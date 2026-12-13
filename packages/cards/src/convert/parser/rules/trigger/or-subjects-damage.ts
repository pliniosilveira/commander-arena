/**
 * Trigger rule of two subjects and two events in one sentence (CR 603.2c: it triggers once for each event of each subject, and the events share the effect): "Whenever ~ or another
 * nontoken Spirit you control dies or deals combat damage to a player, ...". It starts like `trigger.or-subjects`, which stops after the first event, so it comes before it.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { makeNoun } from './subjects';

/**
 * `trigger.or-subjects-dies-or-damage`: "~ or another creature you control dies or deals combat damage to a player" (CR 700.4, 510.2, 603.2c). The "dies" trigger of
 * `trigger.or-subjects` for both subjects, and the same two subjects dealing combat damage to a player; like `trigger.or` it lowers to one engine ability for each. The player hit is
 * the antecedent of "that player" in the body. Not read: another first event, another second event, "or" after the damage, "an opponent" or "a creature" as the damaged player.
 */
export const TRIGGER_OR_SUBJECTS_DIES_OR_DAMAGE = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.or-subjects-dies-or-damage',
    family: 'trigger',
    leading: ['~'],
    cites: [
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 700.4 (Dies)',
      'CR 510.2 (Combat Damage Step)',
    ],
    examples: [
      '~ or another nontoken Spirit you control dies or deals combat damage to a player',
      '~ or another creature you control dies or deals combat damage to a player',
    ],
    rejects: [
      '~ or another creature you control dies or deals combat damage to an opponent',
      '~ or another creature you control dies or deals combat damage to a player or',
      '~ or another creature you control attacks or deals combat damage to a player',
      '~ or another creature you control dies or attacks',
      '~ or another creature you control dies',
      '~ or a creature you control dies or deals combat damage to a player',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        family<IrTrigger>('trigger', { only: ['trigger.or-subjects'] }),
        pattern(/ or deals combat damage to a player(?![\p{L}\p{N}])(?!\s+or(?![\p{L}\p{N}]))/iu),
      )(ctx, pos);
      if (!r.ok) return r;
      const [dies] = r.value;
      if (dies.event !== 'dies' || dies.alternatives?.length !== 1) {
        return fail(ctx, pos);
      }
      const span = { start: pos, end: r.pos };
      const recipient = makeNoun(
        'trigger.or-subjects-dies-or-damage',
        { start: r.pos - 'a player'.length, end: r.pos },
        'eachPlayer',
        { raw: 'a player' },
      );
      const damage = (subject: IrTrigger['subject']): IrTrigger => ({
        kind: 'trigger',
        event: 'dealsCombatDamage',
        damaged: 'player',
        args: {},
        ...(subject === undefined ? {} : { subject }),
        recipient,
        span,
        rule: 'trigger.or-subjects-dies-or-damage',
      });
      const [other] = dies.alternatives;
      return {
        ok: true,
        value: {
          ...dies,
          span,
          rule: 'trigger.or-subjects-dies-or-damage',
          alternatives: [other as IrTrigger, damage(dies.subject), damage(other?.subject)],
        },
        pos: r.pos,
      };
    },
  }),
);

export const OR_SUBJECTS_DAMAGE_TRIGGER_RULES = [TRIGGER_OR_SUBJECTS_DIES_OR_DAMAGE] as const;
