/**
 * Trigger rule of Talion, the Kindly Lord: "an opponent casts a spell with mana value, power, or toughness equal to the chosen number" (CR 601.2i, 603.2, 607.2d, 202.3): the
 * engine's `castSpell` of an opponent, the filter `statIsChosenNumber` reading the number the permanent chose as it entered. Read before `trigger.cast`, which stops at "with".
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

export const TRIGGER_CAST_CHOSEN_NUMBER = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.cast-chosen-number',
    family: 'trigger',
    leading: ['an'],
    cites: [
      'CR 601.2i (Casting Spells)',
      'CR 603.2 (Handling Triggered Abilities)',
      'CR 607.2d (Linked Abilities)',
      'CR 202.3 (Mana Value)',
    ],
    examples: [
      'an opponent casts a spell with mana value, power, or toughness equal to the chosen number',
    ],
    rejects: [
      'an opponent casts a spell with mana value equal to the chosen number',
      'an opponent casts a spell with power or toughness equal to the chosen number',
      'a player casts a spell with mana value, power, or toughness equal to the chosen number',
      'an opponent casts a creature spell with mana value, power, or toughness equal to the chosen number',
      'an opponent casts a spell with mana value, power, or toughness equal to the chosen number or less',
      'an opponent casts a spell',
    ],
    parse: (ctx, pos) => {
      const id = 'trigger.cast-chosen-number';
      const r = pattern(
        /an opponent casts a spell with mana value, power, or toughness equal to the chosen number(?![\p{L}\p{N}])(?!\s+or(?![\p{L}\p{N}]))/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      const actor = makeNoun(id, { start: pos, end: pos + 'an opponent'.length }, 'eachOpponent', {
        raw: 'an opponent',
      });
      const spell = makeNoun(id, { start: pos, end: r.pos }, 'a', {
        raw: 'spell',
        zone: 'stack',
        stackKind: 'spell',
        chosen: 'number',
      });
      return {
        ok: true,
        value: {
          kind: 'trigger',
          event: 'cast',
          subject: spell,
          actor,
          args: {},
          span: { start: pos, end: r.pos },
          rule: id,
        },
        pos: r.pos,
      };
    },
  }),
);

export const CAST_CHOSEN_NUMBER_TRIGGER_RULES = [TRIGGER_CAST_CHOSEN_NUMBER];
