/**
 * Effect rule of Abstruse Archaic (issue 130): "copy target activated or triggered ability you control from a colorless source" (CR 707.10, 707.10c, 113.7a, 605.3b).
 */
import { literal, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copy-ability-colorless-source';

/** ". You may choose new targets for the copy": the next sentence, taken with the clause. */
const NEW_TARGETS = quiet(
  pattern(/\. you may choose new targets for the copy(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
);

/**
 * `effect.copy-ability-colorless-source`: "copy target activated or triggered ability you control from a colorless source", with or without "You may choose new targets for the copy."
 * (CR 707.10, 707.10c, 113.7a). The engine's `copySpell` of a target slot of the stack filter `stackKind: 'ability'` (an activated or a triggered ability; a mana ability never uses the
 * stack, CR 605.3b) controlled by the player, whose source is colorless (`abilitySource` with `colorless`, as it is or as it last was). Not read: a plural, another order, another kind
 * of source, "you don't control", a spell as well.
 */
export const EFFECT_COPY_ABILITY_COLORLESS_SOURCE = defineRule<Clauses>({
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
    'copy target activated or triggered ability you control from a colorless source. you may choose new targets for the copy',
    'copy target activated or triggered ability you control from a colorless source',
  ],
  rejects: [
    'copy target activated or triggered abilities you control from a colorless source',
    'copy target activated or triggered ability from a colorless source',
    'copy target activated or triggered ability you control from a colored source',
    'copy target activated or triggered ability you control from a colorless permanent',
    'copy target triggered or activated ability you control from a colorless source',
    'copy target activated or triggered ability you control from a colorless source and draw a card',
    'copy target activated or triggered ability you control from a colorless source. you may choose new targets for the copies',
    'copy target activated or triggered ability you control from a colorless source, then draw a card',
    'copy target activated ability you control from a colorless source',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('copy '),
        spanned(
          pattern(
            new RegExp(
              `target activated or triggered ability you control from a colorless source${BOUNDARY}`,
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
        abilitySource: { colorless: true, raw: 'colorless' },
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

export const COPY_ABILITY_COLORLESS_EFFECT_RULES = [EFFECT_COPY_ABILITY_COLORLESS_SOURCE].map(
  quietly,
);
