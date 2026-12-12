/**
 * Noun rule of the Quandrix deck (Secrets of Strixhaven Commander): "all creature tokens", the permanents of a type that are tokens.
 */
import {
  choice,
  fail,
  literal,
  many,
  map,
  optional,
  type Parser,
  pattern,
  sequence,
} from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node, quietly } from '../registry';
import { CREATURE_TYPES } from './creature-types';
import {
  BOUNDARY,
  CONTROL_SUFFIX,
  type FilterParts,
  MODIFIER,
  NO_PARTS,
  PERMANENT_TYPES,
  toFilter,
  typeWords,
} from './phrases';

const ID = 'noun.all-tokens';

/**
 * `noun.all-tokens`: "all creature tokens", "all nonblack creature tokens you control" (CR 111.1, 110.1, 205.2a: a token is a permanent with the card types its
 * description gives it, so "creature tokens" are the creatures that are tokens). One or more permanent types in the singular, then "tokens" (or "tokens" alone, Aether Snap: every token); the modifiers of a
 * permanent phrase come before and the controller after. A creature type ("Goblin tokens"), "all" with a count and "other" are other phrases and stay unread.
 */
export const NOUN_ALL_TOKENS = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['all'],
  cites: ['CR 111.1 (Tokens)', 'CR 110.1 (Permanents)', 'CR 205.2a (Card Types)'],
  examples: [
    'all creature tokens',
    'all artifact tokens',
    'all tokens',
    'all nonblack tokens',
    'all tokens you control',
    'all nonblack creature tokens',
    'all creature tokens you control',
    'all artifact creature tokens an opponent controls',
  ],
  rejects: [
    'all creature token',
    'all creatures tokens',
    'all tokenss',
    'all token',
    'all Goblin tokens',
    'all other creature tokens',
    'all nontoken creatures',
    'each creature token',
    'all creature tokens you control.',
  ],
  parse: node<IrFilter, IrNoun>(
    ID,
    ((ctx, pos) => {
      const r = sequence(
        literal('all '),
        many(MODIFIER),
        // Aether Snap: "all tokens", every token on the battlefield whatever its types (no type word).
        choice(
          map(sequence(typeWords(PERMANENT_TYPES, false), literal(' tokens')), ([t]) => t),
          map(pattern(new RegExp(`tokens${BOUNDARY}`, 'iu')), (): string[] => []),
        ),
        optional(CONTROL_SUFFIX, undefined),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, modifiers, types, controller] = r.value;
      const parts = modifiers.reduce<FilterParts>((acc, m) => m(acc), {
        ...NO_PARTS,
        types,
        controller,
        token: true,
      });
      return {
        ok: true,
        value: toFilter('battlefield', parts, ctx.text.slice(pos, r.pos)),
        pos: r.pos,
      };
    }) satisfies Parser<IrFilter>,
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

const SUBTYPE_TOKENS_ID = 'noun.all-subtype-tokens';

/**
 * `noun.all-subtype-tokens`: "all Synth tokens you control" (Shaun, Father of Synths; CR 111.1, 205.3m, 110.1: a token that has the creature type, whatever else it is). One or more
 * creature types as printed (capitalized, each one a creature type), then "tokens", and the controller; the tokens of the battlefield that have the type at the moment. Not read: a word
 * that is not a creature type, a lower case type, the singular "token", "other", "each", a type and a card type ("all Goblin creature tokens"), no "all", a count.
 */
export const NOUN_ALL_SUBTYPE_TOKENS = defineRule<IrNoun>({
  id: SUBTYPE_TOKENS_ID,
  family: 'noun',
  leading: ['all'],
  cites: ['CR 111.1 (Tokens)', 'CR 205.3m (Subtypes)', 'CR 110.1 (Permanents)'],
  examples: [
    'all Synth tokens you control',
    'all Goblin tokens',
    'all Elf Warrior tokens an opponent controls',
  ],
  rejects: [
    'all Synth token you control',
    'all synth tokens you control',
    'all Banana tokens you control',
    'all other Synth tokens you control',
    'each Synth token you control',
    'all Synth creature tokens you control',
    'Synth tokens you control',
    'all two Synth tokens you control',
    'all Synth tokens you control.',
  ],
  parse: node<IrFilter, IrNoun>(
    SUBTYPE_TOKENS_ID,
    ((ctx, pos) => {
      const r = sequence(
        literal('all '),
        pattern(/[A-Z][a-z]+(?: [A-Z][a-z]+)*(?= tokens(?![\p{L}\p{N}]))/u),
        literal(' tokens'),
        optional(CONTROL_SUFFIX, undefined),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, words, , controller] = r.value;
      const subtypes = (words[0] ?? '').split(' ');
      if (!subtypes.every((t) => CREATURE_TYPES.has(t))) return fail(ctx, pos);
      return {
        ok: true,
        value: {
          ...toFilter(
            'battlefield',
            { ...NO_PARTS, controller, token: true },
            ctx.text.slice(pos, r.pos),
          ),
          subtypes,
        },
        pos: r.pos,
      };
    }) satisfies Parser<IrFilter>,
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

export const QUANDRIX_NOUN_RULES = [NOUN_ALL_TOKENS, NOUN_ALL_SUBTYPE_TOKENS].map(quietly);
