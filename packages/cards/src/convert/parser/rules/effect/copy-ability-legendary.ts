/**
 * Effect rule of The Peregrine Dynamo: "copy target activated or triggered ability you control from another legendary source that's not a commander" (CR 707.10, 707.10c, 113.7a, 605.3b, 903.3).
 */
import { literal, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copy-ability-legendary-source';

/** ". You may choose new targets for the copy": the next sentence, taken with the clause. */
const NEW_TARGETS = quiet(
  pattern(/\. you may choose new targets for the copy(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
);

/**
 * `effect.copy-ability-legendary-source`: "copy target activated or triggered ability you control from another legendary source that's not a commander", with or without "You may choose
 * new targets for the copy." (CR 707.10, 707.10c, 113.7a, 903.3). The engine's `copySpell` of a target slot of the stack filter `stackKind: 'ability'` (an activated or a triggered ability; a
 * mana ability never uses the stack, CR 605.3b) controlled by the player, whose source is another object (not the permanent with this ability) that is legendary and is not a commander, in
 * any zone (CR 113.7a: a source may be a card in a hand or a graveyard, as for cycling), as it is or as it last was. Not read: a plural, another order, "a legendary source" without
 * "another", another supertype, "that's a commander", a spell as well.
 */
export const EFFECT_COPY_ABILITY_LEGENDARY_SOURCE = defineRule<Clauses>({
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
    'CR 903.3 (Commander)',
  ],
  examples: [
    "copy target activated or triggered ability you control from another legendary source that's not a commander. you may choose new targets for the copy",
    "copy target activated or triggered ability you control from another legendary source that's not a commander",
    'copy target activated or triggered ability you control from another legendary source that is not a commander',
  ],
  rejects: [
    "copy target activated or triggered abilities you control from another legendary source that's not a commander",
    "copy target activated or triggered ability from another legendary source that's not a commander",
    "copy target activated or triggered ability you control from a legendary source that's not a commander",
    'copy target activated or triggered ability you control from another legendary source',
    "copy target activated or triggered ability you control from another legendary permanent that's not a commander",
    "copy target activated or triggered ability you control from another snow source that's not a commander",
    "copy target activated or triggered ability you control from another legendary source that's a commander",
    "copy target triggered or activated ability you control from another legendary source that's not a commander",
    "copy target activated or triggered ability you control from another legendary source that's not a commander and draw a card",
    "copy target activated or triggered ability you control from another legendary source that's not a commander. you may choose new targets for the copies",
    "copy target activated or triggered ability you control from another legendary source that's not a commander, then draw a card",
    "copy target activated ability you control from another legendary source that's not a commander",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('copy '),
        spanned(
          pattern(
            new RegExp(
              `target activated or triggered ability you control from another legendary source that(?:['’]s| is) not a commander${BOUNDARY}`,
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
        abilitySource: {
          supertypes: ['legendary'],
          other: true,
          notCommander: true,
          anyZone: true,
          raw: 'another legendary source that is not a commander',
        },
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

export const COPY_ABILITY_LEGENDARY_EFFECT_RULES = [EFFECT_COPY_ABILITY_LEGENDARY_SOURCE].map(
  quietly,
);
