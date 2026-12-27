/**
 * Effect rule of Tawnos, Urza's Apprentice: "copy target activated or triggered ability you control from an artifact source" (CR 707.10, 707.10c, 113.7a, 605.3b).
 */
import { literal, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copy-ability-artifact-source';

/** ". You may choose new targets for the copy": the next sentence, taken with the clause. */
const NEW_TARGETS = quiet(
  pattern(/\. you may choose new targets for the copy(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
);

/**
 * `effect.copy-ability-artifact-source`: "copy target activated or triggered ability you control from an artifact source" or "from an enchantment source" (Weaver of Harmony), with or without "You may choose new targets for the copy."
 * (CR 707.10, 707.10c, 113.7a). The engine's `copySpell` of a target slot of the stack filter `stackKind: 'ability'` (a mana ability never uses the stack, CR 605.3b) controlled by the
 * player, whose source is an artifact or an enchantment (a permanent, a spell or a card in any zone, so a channel ability counts, CR 113.7a), as it is or as it last was. Not read: a plural, another order, another card type, a
 * spell as well.
 */
export const EFFECT_COPY_ABILITY_ARTIFACT_SOURCE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['copy'],
  cites: [
    'CR 707.10 (Copying Objects)',
    'CR 707.10c (Copying Objects)',
    'CR 113.7a (Abilities)',
    'CR 113.3b (Abilities)',
    'CR 113.3c (Abilities)',
    'CR 605.3b (Mana Abilities)',
  ],
  examples: [
    'copy target activated or triggered ability you control from an artifact source. you may choose new targets for the copy',
    'copy target activated or triggered ability you control from an artifact source',
    'copy target activated or triggered ability you control from an enchantment source. you may choose new targets for the copy',
  ],
  rejects: [
    'copy target activated or triggered abilities you control from an artifact source',
    'copy target activated or triggered ability from an artifact source',
    'copy target activated or triggered ability you control from a creature source',
    'copy target activated or triggered ability you control from an artifact permanent',
    'copy target triggered or activated ability you control from an artifact source',
    'copy target activated or triggered ability you control from an artifact source and draw a card',
    'copy target activated or triggered ability you control from an artifact source. you may choose new targets for the copies',
    'copy target activated or triggered ability you control from an artifact source, then draw a card',
    'copy target activated ability you control from an artifact source',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('copy '),
        spanned(
          pattern(
            new RegExp(
              `target activated or triggered ability you control from an (?:artifact|enchantment) source${BOUNDARY}`,
              'iu',
            ),
          ),
        ),
        pattern(/(?=\.|$)/u),
        optional(NEW_TARGETS, null),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, word, , newTargets] = r.value.value;
    const span = r.value.span;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        zone: 'stack',
        stackKind: 'ability',
        controller: 'you',
        abilitySource: / enchantment source$/iu.test(word.value[0])
          ? { types: ['enchantment'], anyZone: true, raw: 'enchantment' }
          : { types: ['artifact'], anyZone: true, raw: 'artifact' },
        raw: word.value[0],
      },
      upTo: false,
      plural: false,
      other: false,
      span: word.span,
      rule: ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'copySpell',
          {
            spell: noun,
            newTargets: { kind: 'flag', value: newTargets !== null, span, rule: ID },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const COPY_ABILITY_ARTIFACT_EFFECT_RULES = [EFFECT_COPY_ABILITY_ARTIFACT_SOURCE].map(
  quietly,
);
