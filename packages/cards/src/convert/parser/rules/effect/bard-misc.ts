/**
 * Effect rules of the Bard deck support issue (issue 937): Tasha's Hideous Laughter, Court of Cunning, The Eagles Are Coming!, Nerd Rage and Echo, Perceptive Prodigy. The lowerings are
 * in `lower/bard-misc.ts`.
 *
 * - `effect.each-player-exiles-until-total-mana-value`: "Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater."
 *   (CR 701.13, 202.3, 101.4). The engine's `exileUntilFound` with `totalManaValue`.
 *
 * - `effect.copy-ability-creature-source`: "Copy target activated or triggered ability you control from a creature source. You may choose new targets for the copy." (Echo, Perceptive Prodigy;
 *   CR 707.10, 707.10c, 113.7a, 605.3b). The engine's `copySpell` of an ability on the stack whose source is a creature.
 *
 * Quiet, like the effect rules that share their first words with them ("each"): a line these rules do not read stops where it always did. Their matches are recorded as usual.
 */
import { literal, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrClause, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { flag, number } from './dragons';
import { type Clauses, makeClause } from './operands';

const TOTAL_ID = 'effect.each-player-exiles-until-total-mana-value';

/**
 * `effect.each-player-exiles-until-total-mana-value`: "each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater"
 * (Tasha's Hideous Laughter; CR 701.13, 202.3, 101.4): each player the text names exiles from their own library, one card at a time, until the mana values of the cards they exiled
 * add up to the number or more, or until the library is empty. Not read: another player ("target opponent"), another comparison ("or less"), a number that is not written in digits,
 * a trailing instruction in the same clause ("and ...").
 */
export const EFFECT_EACH_PLAYER_EXILES_UNTIL_TOTAL_MANA_VALUE = defineRule<Clauses>({
  id: TOTAL_ID,
  family: 'effect',
  leading: ['each'],
  cites: ['CR 701.13 (Exile)', 'CR 202.3 (Mana Value)', 'CR 101.4 (Golden Rules)'],
  examples: [
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater',
    'Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater',
    'each player exiles cards from the top of their library until that player has exiled cards with total mana value 7 or greater',
  ],
  rejects: [
    'target opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater',
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or less',
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 0 or greater',
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value X or greater',
    'each opponent exiles cards from the top of their library until they exile a nonland card',
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater and draws a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each (player|opponent) exiles cards from the top of their library until that player has exiled cards with total mana value ([1-9]\d*) or greater(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const clause: IrClause = makeClause(
      TOTAL_ID,
      'exileUntilTotalManaValue',
      {
        total: number(Number(r.value[2]), span),
        ...(r.value[1]?.toLowerCase() === 'opponent'
          ? { opponents: flag(TOTAL_ID, true, span) }
          : {}),
      },
      span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

const SELF_TOTAL_ID = 'effect.you-exile-until-total-mana-value';

/**
 * `effect.you-exile-until-total-mana-value`: "exile cards from the top of your library until you exile cards with total mana value 4 or greater" (Improvisation Capstone; CR 701.13,
 * 202.3): the same engine instruction as the rule above for the controller alone. Not read: another comparison ("or less"), a number that is not written in digits, 0, a trailing
 * instruction in the same clause ("and ...", "then ..."); the next sentence is read by its own rule.
 */
export const EFFECT_YOU_EXILE_UNTIL_TOTAL_MANA_VALUE = defineRule<Clauses>({
  id: SELF_TOTAL_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 202.3 (Mana Value)'],
  examples: [
    'exile cards from the top of your library until you exile cards with total mana value 4 or greater',
    'Exile cards from the top of your library until you exile cards with total mana value 10 or greater',
  ],
  rejects: [
    'exile cards from the top of your library until you exile cards with total mana value 4 or less',
    'exile cards from the top of your library until you exile cards with total mana value 0 or greater',
    'exile cards from the top of your library until you exile cards with total mana value X or greater',
    'exile cards from the top of your library until you exile a nonland card',
    'exile cards from the top of your library until you exile cards with total mana value 4 or greater and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /exile cards from the top of your library until you exile cards with total mana value ([1-9]\d*) or greater(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const clause: IrClause = makeClause(
      SELF_TOTAL_ID,
      'exileUntilTotalManaValue',
      { total: number(Number(r.value[1]), span), self: flag(SELF_TOTAL_ID, true, span) },
      span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

const COPY_ID = 'effect.copy-ability-creature-source';

/** ". You may choose new targets for the copy": the next sentence, taken with the clause. */
const NEW_TARGETS = quiet(
  pattern(/\. you may choose new targets for the copy(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
);

/**
 * `effect.copy-ability-creature-source`: "copy target activated or triggered ability you control from a creature source", with or without "You may choose new targets for the copy."
 * (Echo, Perceptive Prodigy; CR 707.10, 707.10c, 113.7a). The engine's `copySpell` of a target slot of the stack filter `stackKind: 'ability'` (an activated or a triggered ability; a mana
 * ability never uses the stack, CR 605.3b) controlled by the player, whose source is a creature (`abilitySource` of the creature type, as it is or as it last was). Not read: a plural, another
 * order, another kind of source, "you don't control", a spell as well.
 */
export const EFFECT_COPY_ABILITY_CREATURE_SOURCE = defineRule<Clauses>({
  id: COPY_ID,
  family: 'effect',
  leading: ['copy'],
  cites: [
    'CR 707.10 (Copying Objects)',
    'CR 707.10c (Copying Objects)',
    'CR 113.7a (Abilities)',
    'CR 605.3b (Mana Abilities)',
  ],
  examples: [
    'copy target activated or triggered ability you control from a creature source. you may choose new targets for the copy',
    'copy target activated or triggered ability you control from a creature source',
  ],
  rejects: [
    'copy target activated or triggered abilities you control from a creature source',
    'copy target activated or triggered ability from a creature source',
    'copy target activated or triggered ability you control from a creature spell',
    'copy target activated or triggered ability you control from a creature permanent',
    'copy target activated or triggered ability you control from an artifact source',
    'copy target triggered or activated ability you control from a creature source',
    'copy target activated or triggered ability you control from a creature source and draw a card',
    'copy target activated or triggered ability you control from a creature source. you may choose new targets for the copies',
    'copy target activated or triggered ability you control from a creature source, then draw a card',
    'copy target activated ability you control from a creature source',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('copy '),
        spanned(
          pattern(
            new RegExp(
              `target activated or triggered ability you control from a creature source${BOUNDARY}`,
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
        abilitySource: { types: ['creature'], raw: 'creature' },
        raw: word.value[0],
      },
      upTo: false,
      plural: false,
      other: false,
      span: word.span,
      rule: COPY_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          COPY_ID,
          'copySpell',
          {
            spell: noun,
            newTargets: { kind: 'flag', value: newTargets !== null, span, rule: COPY_ID },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const BARD_MISC_EFFECT_RULES = [
  quietly(EFFECT_EACH_PLAYER_EXILES_UNTIL_TOTAL_MANA_VALUE),
  quietly(EFFECT_YOU_EXILE_UNTIL_TOTAL_MANA_VALUE),
  quietly(EFFECT_COPY_ABILITY_CREATURE_SOURCE),
];
