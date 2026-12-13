/**
 * Effect rule of the Limit Break deck (Ultimate Magic: Meteor): "for each opponent, choose an artifact or land that player controls. Destroy the chosen permanents."
 */
import { fail, pattern } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.for-each-opponent-choose-destroy`: "for each opponent, choose an artifact or land that player controls. Destroy the chosen permanents" (CR 608.2d, 701.8, 102.2): the
 * controller chooses, for each opponent, one permanent of that opponent's the words name, and all the permanents chosen are destroyed together. Two sentences that `splitSentences`
 * keeps together (the first may follow the comma of a condition). The engine's `chooseOnePerOpponentDestroy`. Not read: "each player", another number or kind of choice, a verb
 * other than destroy, "they" for the opponent, a controller other than "that player".
 */
export const EFFECT_FOR_EACH_OPPONENT_CHOOSE_DESTROY = defineRule<Clauses>({
  id: 'effect.for-each-opponent-choose-destroy',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 701.8 (Destroy)', 'CR 102.2 (Players)'],
  examples: [
    'for each opponent, choose an artifact or land that player controls. Destroy the chosen permanents',
    'for each opponent, choose an artifact that player controls. Destroy the chosen permanents',
    'for each opponent, choose a creature or planeswalker that player controls. Destroy the chosen permanents',
  ],
  rejects: [
    'for each opponent, choose an artifact or land that player controls',
    'for each opponent, choose an artifact or land that player controls. Destroy the chosen permanents.',
    'for each player, choose an artifact or land that player controls. Destroy the chosen permanents',
    'for each opponent, choose two artifacts that player controls. Destroy the chosen permanents',
    'for each opponent, choose an artifact or land that player controls. Exile the chosen permanents',
    'for each opponent, choose an artifact or land they control. Destroy the chosen permanents',
    'for each opponent, choose an artifact or land you control. Destroy the chosen permanents',
    'for each opponent, choose a permanent that player controls. Destroy the chosen permanents and draw a card',
    'for each opponent, choose an artifact or a land that player controls. Destroy the chosen permanents',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.for-each-opponent-choose-destroy';
    const r = pattern(
      /for each opponent, choose an? (artifact|creature|enchantment|land|planeswalker|permanent)(?: or (artifact|creature|enchantment|land|planeswalker))? that player controls\. destroy the chosen permanents(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const m = r.value;
    const kinds = [m[1], m[2]]
      .filter((k): k is string => k !== undefined)
      .map((k) => k.toLowerCase());
    const named = kinds.filter((k) => k !== 'permanent');
    // "a permanent or land" would name the same objects twice: only one word may be "permanent", and it stands alone.
    if (named.length !== kinds.length && kinds.length > 1) return fail(ctx, pos);
    const members: IrFilter[] = named.map((k) => ({ types: [k], raw: k }));
    const span = { start: pos, end: r.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        raw: m[0],
        ...(named.length === 1 ? { types: named } : {}),
        ...(members.length > 1 ? { anyOf: members } : {}),
      },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'chooseOnePerOpponentDestroy', { what }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.for-each-opponent-choose-greatest-destroy`: "for each opponent, choose a creature with the greatest power among creatures that player controls. Destroy those creatures"
 * (Highcliff Felidar; CR 608.2d, 701.8, 208.1): the controller chooses, for each opponent, one of that opponent's creatures that have the greatest power among them (a tie is the
 * controller's to break), and the creatures chosen are destroyed together. The engine's `chooseOnePerOpponentDestroy` with `greatest`. Not read: "each player", another stat, "least",
 * another kind than creature, a verb other than destroy, a controller other than "that player".
 */
export const EFFECT_FOR_EACH_OPPONENT_CHOOSE_GREATEST_DESTROY = defineRule<Clauses>({
  id: 'effect.for-each-opponent-choose-greatest-destroy',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 701.8 (Destroy)',
    'CR 208.1 (Power and Toughness)',
  ],
  examples: [
    'for each opponent, choose a creature with the greatest power among creatures that player controls. Destroy those creatures',
  ],
  rejects: [
    'for each opponent, choose a creature with the greatest power among creatures that player controls',
    'for each opponent, choose a creature with the greatest power among creatures that player controls. Destroy those creatures.',
    'for each player, choose a creature with the greatest power among creatures that player controls. Destroy those creatures',
    'for each opponent, choose a creature with the least power among creatures that player controls. Destroy those creatures',
    'for each opponent, choose a creature with the greatest power among creatures you control. Destroy those creatures',
    'for each opponent, choose a creature with the greatest power among creatures that player controls. Exile those creatures',
    'for each opponent, choose a creature with the greatest toughness among creatures that player controls. Destroy those creatures',
    'for each opponent, choose a creature with the greatest power among creatures that player controls. Destroy those creatures and draw a card',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.for-each-opponent-choose-greatest-destroy';
    const r = pattern(
      /for each opponent, choose a creature with the greatest power among creatures that player controls\. destroy those creatures(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { raw: 'creature', types: ['creature'] },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'chooseOnePerOpponentDestroy',
          { what, greatestPower: flag(id, true, span) },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.for-each-opponent-choose-destroy-at-random`: "for each opponent, choose a nonland permanent that player controls. Destroy one of them chosen at random" (Chaos Defiler; CR 608.2d,
 * 701.8): the controller chooses one permanent of each opponent's, and only one of the permanents chosen is destroyed, picked by the game's generator. The engine's
 * `chooseOnePerOpponentDestroy` with `atRandom`. Not read: "each player", another number of choices, another verb, "all of them", a controller other than "that player".
 */
export const EFFECT_FOR_EACH_OPPONENT_CHOOSE_DESTROY_AT_RANDOM = defineRule<Clauses>({
  id: 'effect.for-each-opponent-choose-destroy-at-random',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 701.8 (Destroy)', 'CR 102.2 (Players)'],
  examples: [
    'for each opponent, choose a nonland permanent that player controls. Destroy one of them chosen at random',
    'for each opponent, choose a creature that player controls. Destroy one of them chosen at random',
  ],
  rejects: [
    'for each opponent, choose a nonland permanent that player controls',
    'for each opponent, choose a nonland permanent that player controls. Destroy one of them chosen at random.',
    'for each player, choose a nonland permanent that player controls. Destroy one of them chosen at random',
    'for each opponent, choose a nonland permanent that player controls. Destroy all of them chosen at random',
    'for each opponent, choose a nonland permanent that player controls. Exile one of them chosen at random',
    'for each opponent, choose a nonland permanent you control. Destroy one of them chosen at random',
    'for each opponent, choose two nonland permanents that player controls. Destroy one of them chosen at random',
    'for each opponent, choose a nonland permanent that player controls. Destroy one of them',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.for-each-opponent-choose-destroy-at-random';
    const r = pattern(
      /for each opponent, choose an? (nonland permanent|artifact|creature|enchantment|planeswalker|permanent) that player controls\. destroy one of them chosen at random(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const kind = (r.value[1] ?? '').toLowerCase();
    const span = { start: pos, end: r.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        raw: kind,
        ...(kind === 'nonland permanent'
          ? { notTypes: ['land'] }
          : kind === 'permanent'
            ? {}
            : { types: [kind] }),
      },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'chooseOnePerOpponentDestroy',
          { what, atRandom: flag(id, true, span) },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const CHOOSE_PER_OPPONENT_EFFECT_RULES = [
  EFFECT_FOR_EACH_OPPONENT_CHOOSE_DESTROY,
  EFFECT_FOR_EACH_OPPONENT_CHOOSE_GREATEST_DESTROY,
  EFFECT_FOR_EACH_OPPONENT_CHOOSE_DESTROY_AT_RANDOM,
].map(quietly);
