/**
 * Trigger rule of the Doom Prevails deck (Puppet Master, String Puller): "one or more goaded creatures deal combat damage to one of your opponents" (CR 701.15b: a goaded
 * creature is one a goad effect still holds, whoever controls it; CR 603.2c, 510.2: one trigger for the whole event). The engine's `combatDamageBatch` of a filter with `goaded`.
 */
import { literal, map, pattern, quiet, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrTrigger } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.combat-damage-batch-goaded';

/**
 * `trigger.combat-damage-batch-goaded`: "one or more goaded creatures deal combat damage to one of your opponents" or "to a player" (CR 701.15b, 603.2c, 510.2). The creatures are any
 * player's (no controller in the filter); the damaged player is the one the trigger is about. Not read: "two or more", a controller or a kind besides "creatures", "deals" for a
 * group, other recipients ("you", "a creature", "one or more players").
 */
export const TRIGGER_COMBAT_DAMAGE_BATCH_GOADED = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['one'],
  cites: [
    'CR 701.15b (Goad)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 510.2 (Combat Damage Step)',
    'CR 120.2a (Damage)',
  ],
  examples: [
    'one or more goaded creatures deal combat damage to one of your opponents',
    'one or more goaded creatures deal combat damage to a player',
    'one or more goaded creatures deal combat damage to an opponent',
  ],
  rejects: [
    'one or more creatures deal combat damage to one of your opponents',
    'one or more goaded creatures you control deal combat damage to one of your opponents',
    'one or more goaded creatures deals combat damage to one of your opponents',
    'one or more goaded creatures deal combat damage to you',
    'one or more goaded creatures deal combat damage to a creature',
    'one or more goaded creatures deal damage to one of your opponents',
    'one or more goaded Zombies deal combat damage to one of your opponents',
    'two or more goaded creatures deal combat damage to one of your opponents',
    'one or more goaded creatures deal combat damage to one or more players',
  ],
  parse: (ctx, pos) => {
    // Quiet: a line this rule does not read stops where it always did.
    const r = quiet(
      sequence(
        literal('one or more '),
        spanned(
          satisfy(
            map(permanentPhrase(true, 'all'), withoutZone),
            (filter) =>
              filter.goaded === true &&
              filter.controller === undefined &&
              (filter.types ?? []).join() === 'creature' &&
              (filter.subtypes ?? []).length === 0,
          ),
        ),
        spanned(
          pattern(
            /\sdeal combat damage to (one of your opponents|an opponent|a player)(?![\p{L}\p{N}])/iu,
          ),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, group, words] = r.value;
    const said = (words.value[1] ?? '').toLowerCase();
    const opponent = said !== 'a player';
    const subject: IrNoun = {
      ...makeNoun(ID, group.span, 'a', group.value),
      plural: true,
    };
    const recipient = makeNoun(
      ID,
      { start: words.span.end - said.length, end: words.span.end },
      opponent ? 'eachOpponent' : 'eachPlayer',
      { raw: said },
    );
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'combatDamageBatch',
        subject,
        damaged: opponent ? 'opponent' : 'player',
        recipient,
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const GOADED_BATCH_TRIGGER_RULES = [TRIGGER_COMBAT_DAMAGE_BATCH_GOADED];
