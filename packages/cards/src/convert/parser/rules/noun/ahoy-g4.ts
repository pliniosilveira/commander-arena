/**
 * Noun rules of the Ahoy Mateys deck, group 4: "each other creature you control that's a Skeleton or Pirate" (Skeleton Crew) and "each creature you control but don't own"
 * (Don Andres, the Renegade): the subjects of a static ability, whatever matches at any moment (CR 611.3a), read from the types the creatures have and from their owners.
 */
import { fail, pattern } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { CREATURE_TYPES } from './creature-types';
import { OTHER_SUBTYPES } from './subtypes';

/**
 * `noun.each-creature-that-is-subtype-or-subtype`: "each other creature you control that's a Skeleton or Pirate": the creatures the controller has that have one creature
 * type or the other (CR 205.3m), the engine's `anyOf` of two subtypes under the card type and the controller; "other" leaves out the permanent with the ability. Not read: another
 * controller, one type or three, a word that is neither a creature type nor an artifact, enchantment or land type (or one not written with a capital), the same type twice, a card type other than creatures.
 */
export const NOUN_EACH_CREATURE_THAT_IS_SUBTYPES = defineRule<IrNoun>({
  id: 'noun.each-creature-that-is-subtype-or-subtype',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 205.3m (Subtypes)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    "each other creature you control that's a Skeleton or Pirate",
    'each creature you control that’s a Zombie or Vampire',
    // Brenard, Ginger Sculptor (CR 205.3g, 205.3m): each type with its article, one of them an artifact type.
    "each creature you control that's a Food or a Golem",
  ],
  rejects: [
    "each creature that's a Skeleton or Pirate",
    "each creature an opponent controls that's a Skeleton or Pirate",
    "each creature you control that's a Skeleton",
    "each creature you control that's a Skeleton or Pirate or Elf",
    "each creature you control that's a Skeleton or Skeleton",
    "each creature you control that's a Skeleton or pirate",
    "each creature you control that's a Skeleton or Banana",
    "each creature you control that's a Food or a Banana",
    "each creature you control that's a Food or a food",
    "each artifact you control that's a Skeleton or Pirate",
    "each creatures you control that's a Skeleton or Pirate",
  ],
  parse: node<{ filter: IrFilter; other: boolean }, IrNoun>(
    'noun.each-creature-that-is-subtype-or-subtype',
    (ctx, pos) => {
      const r = pattern(
        /each (other )?creature you control that['’]s an? ([A-Z][\p{L}'’-]*) or (?:an? )?([A-Z][\p{L}'’-]*)(?![\p{L}\p{N}'’-])(?! or )/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      const first = r.value[2] ?? '';
      const second = r.value[3] ?? '';
      if (!/^[A-Z]/u.test(first) || !/^[A-Z]/u.test(second)) return fail(ctx, pos);
      const known = (w: string): boolean => CREATURE_TYPES.has(w) || OTHER_SUBTYPES.has(w);
      if (first === second || !known(first) || !known(second)) {
        return fail(ctx, pos);
      }
      const raw = r.value[0] ?? '';
      return {
        ok: true,
        value: {
          filter: {
            zone: 'battlefield',
            types: ['creature'],
            controller: 'you',
            anyOf: [
              { subtypes: [first], raw: first },
              { subtypes: [second], raw: second },
            ],
            raw,
          },
          other: r.value[1] !== undefined,
        },
        pos: r.pos,
      };
    },
    ({ filter, other }) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other,
    }),
  ),
});

/**
 * `noun.each-creature-that-is-card-type-or-subtype`: "each creature you control that's an artifact or Human" (Paladin Danse, Steel Maverick): the creatures the controller has that are of
 * the card type or have the creature type, either way round (CR 205.2, 205.3m), the engine's `anyOf` of the two kinds under the card type and the controller; "other" leaves out the
 * permanent with the ability. Exactly one of the two words is a card type (artifact, enchantment or land, in lower case) or "token" (CR 111.1) and the other a creature type with a capital. Not read: another
 * controller, two card types or two creature types (the other rule reads the latter), a word that is neither, a type with a wrong case, one or three kinds, a card type other than creatures.
 */
export const NOUN_EACH_CREATURE_THAT_IS_CARD_TYPE_OR_SUBTYPE = defineRule<IrNoun>({
  id: 'noun.each-creature-that-is-card-type-or-subtype',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 205.2 (Card Types)', 'CR 205.3m (Subtypes)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    "each creature you control that's an artifact or Human",
    'each other creature you control that’s a Human or an artifact',
    "each creature you control that's an enchantment or a Zombie",
    // Finneas, Ace Archer (issue 1207): a token or a creature type.
    "each other creature you control that's a token or a Rabbit",
  ],
  rejects: [
    "each creature that's an artifact or Human",
    "each creature an opponent controls that's an artifact or Human",
    "each creature you control that's an artifact",
    "each creature you control that's an artifact or Human or Elf",
    "each creature you control that's a token or an artifact",
    "each creature you control that's a Token or a Rabbit",
    "each creature you control that's an artifact or enchantment",
    "each creature you control that's a Human or Elf",
    "each creature you control that's an artifact or human",
    "each creature you control that's an Artifact or Human",
    "each creature you control that's an artifact or Banana",
    "each artifact you control that's an artifact or Human",
    "each creatures you control that's an artifact or Human",
  ],
  parse: node<{ filter: IrFilter; other: boolean }, IrNoun>(
    'noun.each-creature-that-is-card-type-or-subtype',
    (ctx, pos) => {
      const r = pattern(
        /each (other )?creature you control that['’]s an? ([A-Za-z][\p{L}'’-]*) or (?:an? )?([A-Za-z][\p{L}'’-]*)(?![\p{L}\p{N}'’-])(?! or )/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      const kinds = [r.value[2] ?? '', r.value[3] ?? ''].map((word): IrFilter | null => {
        if (/^(?:artifact|enchantment|land)$/u.test(word)) {
          return { types: [word], raw: word };
        }
        // Finneas, Ace Archer (CR 111.1): "that's a token or a Rabbit", a token in place of the card type.
        if (word === 'token') return { token: true, raw: word };
        return /^[A-Z]/u.test(word) && CREATURE_TYPES.has(word)
          ? { subtypes: [word], raw: word }
          : null;
      });
      const [first, second] = kinds;
      if (first === null || second === null || first === undefined || second === undefined) {
        return fail(ctx, pos);
      }
      // Exactly one card type (or "token"): two creature types are the other rule's, two card types another statement.
      if ((first.subtypes === undefined) === (second.subtypes === undefined)) return fail(ctx, pos);
      return {
        ok: true,
        value: {
          filter: {
            zone: 'battlefield',
            types: ['creature'],
            controller: 'you',
            anyOf: [first, second],
            raw: r.value[0] ?? '',
          },
          other: r.value[1] !== undefined,
        },
        pos: r.pos,
      };
    },
    ({ filter, other }) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other,
    }),
  ),
});

/**
 * `noun.each-creature-you-control-but-dont-own`: "each creature you control but don't own": the creatures the controller controls whose owner is another player (CR 108.3,
 * 110.2: a creature under a player's control by an effect; a token is owned by the player who created it), the engine's `notOwnedByYou` under the card type and the controller.
 * Not read: another controller, "other", "do not own", another card type, the plain "each creature you control".
 */
export const NOUN_EACH_CREATURE_NOT_OWNED = defineRule<IrNoun>({
  id: 'noun.each-creature-you-control-but-dont-own',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 108.3 (Owner)', 'CR 611.3a (Continuous Effects)'],
  examples: ["each creature you control but don't own", 'each creature you control but don’t own'],
  rejects: [
    'each creature you control',
    "each creature but don't own",
    "each creature an opponent controls but don't own",
    "each other creature you control but don't own",
    "each creature you control but you don't own",
    "each creature you control but doesn't own",
    "each artifact you control but don't own",
    "each creatures you control but don't own",
  ],
  parse: node<{ filter: IrFilter }, IrNoun>(
    'noun.each-creature-you-control-but-dont-own',
    (ctx, pos) => {
      const r = pattern(/each creature you control but don['’]t own(?![\p{L}\p{N}'’])/iu)(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: {
          filter: {
            zone: 'battlefield',
            types: ['creature'],
            controller: 'you',
            notOwnedByYou: true,
            raw: r.value[0] ?? '',
          },
        },
        pos: r.pos,
      };
    },
    ({ filter }) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

/**
 * `noun.creatures-you-control-but-dont-own`: "creatures you control but don't own" (Laughing Jasper Flint, issue 685): the same group in the plural, with no "each" (CR 108.3, 110.2). The
 * engine's `notOwnedByYou` under the card type and the controller. Not read: another controller, "other", "do not own", another card type, "each", the singular.
 */
export const NOUN_CREATURES_NOT_OWNED = defineRule<IrNoun>({
  id: 'noun.creatures-you-control-but-dont-own',
  family: 'noun',
  leading: ['creatures'],
  cites: ['CR 108.3 (Owner)', 'CR 611.3a (Continuous Effects)'],
  examples: ["creatures you control but don't own", 'Creatures you control but don’t own'],
  rejects: [
    'creatures you control',
    "creatures but don't own",
    "creatures an opponent controls but don't own",
    "other creatures you control but don't own",
    "creatures you control but you don't own",
    'creatures you control but do not own',
    "artifacts you control but don't own",
    "creature you control but don't own",
    "each creatures you control but don't own",
  ],
  parse: node<{ filter: IrFilter }, IrNoun>(
    'noun.creatures-you-control-but-dont-own',
    (ctx, pos) => {
      const r = pattern(/creatures you control but don['’]t own(?![\p{L}\p{N}'’])/iu)(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: {
          filter: {
            zone: 'battlefield',
            types: ['creature'],
            controller: 'you',
            notOwnedByYou: true,
            raw: r.value[0] ?? '',
          },
        },
        pos: r.pos,
      };
    },
    ({ filter }) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

export const AHOY_G4_NOUN_RULES = [
  NOUN_EACH_CREATURE_THAT_IS_CARD_TYPE_OR_SUBTYPE,
  NOUN_CREATURES_NOT_OWNED,
  NOUN_EACH_CREATURE_THAT_IS_SUBTYPES,
  NOUN_EACH_CREATURE_NOT_OWNED,
];
