/**
 * Trigger rule of Brimaz, Blight of Oreskos: "you cast a Phyrexian creature or artifact creature spell" (CR 601.2i), a spell that is a Phyrexian creature, or an artifact creature
 * of any creature type. The engine's `castSpell` with a choice of the two kinds in its filter.
 */
import { fail, pattern } from '../../combinators';
import type { IrFilter, IrTrigger } from '../../ir/types';
import { readCreatureType } from '../noun/creature-types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.cast-subtype-or-artifact-creature';

/**
 * `trigger.cast-subtype-or-artifact-creature`: "you cast a Phyrexian creature or artifact creature spell" (CR 601.2i: the ability triggers as the spell becomes cast; CR 205.3: the
 * creature type). One spell that is both triggers it once, since it is one spell. Not read: another caster, a creature type in the plural or of two words, another pair of kinds,
 * "each turn".
 */
export const TRIGGER_CAST_SUBTYPE_OR_ARTIFACT_CREATURE = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 601.2i (Casting Spells)',
    'CR 205.3 (Subtypes)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    'you cast a Phyrexian creature or artifact creature spell',
    'you cast a Goblin creature or artifact creature spell',
  ],
  rejects: [
    'an opponent casts a Phyrexian creature or artifact creature spell',
    'you cast a Phyrexians creature or artifact creature spell',
    'you cast a creature or artifact creature spell',
    'you cast a Phyrexian creature or artifact spell',
    'you cast a Phyrexian creature or enchantment creature spell',
    'you cast a Phyrexian creature spell or artifact creature spell',
    'you cast a Phyrexian creature or artifact creature spell each turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `you cast an? ([A-Z][\\p{L}'’-]*) creature or artifact creature spell${BOUNDARY}(?! (?:each|that|or|and)\\b)`,
        'u',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const reading = readCreatureType(r.value[1] ?? '');
    if (reading === undefined || reading.plural === true) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const raw = ctx.text.slice(pos, r.pos);
    const filter: IrFilter = {
      zone: 'stack',
      stackKind: 'spell',
      anyOf: [
        { types: ['creature'], subtypes: [reading.type], raw },
        { types: ['artifact', 'creature'], raw },
      ],
      raw,
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'cast',
        subject: makeNoun(ID, span, 'a', filter),
        actor: makeNoun(ID, { start: pos, end: pos + 3 }, 'you', { raw: 'you' }),
        args: {},
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const TEN_MOM_TRIGGER_RULES = [TRIGGER_CAST_SUBTYPE_OR_ARTIFACT_CREATURE];
