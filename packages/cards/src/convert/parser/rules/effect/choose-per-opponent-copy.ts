/**
 * Effect rule of Benthic Anomaly (Eldrazi Incursion deck, issue 115): "for each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures,
 * except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures, and it's a colorless Eldrazi creature." Two sentences
 * that are one instruction: the second copies one of the creatures the first chose and reads their total power and toughness (`segment.ts` keeps them together).
 */
import { pattern } from '../../combinators';
import type { IrNameArg, Span } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.choose-per-opponent-copy-total';

/** Creature types as printed: capitalized words ("Eldrazi", "Elf Warrior"). */
const SUBTYPES = '([A-Z][a-z]+(?: [A-Z][a-z]+)*)';

const nameArg = (name: string, span: Span): IrNameArg => ({ kind: 'name', name, span, rule: RULE });

/**
 * `effect.choose-per-opponent-copy-total`: the two sentences above (CR 101.4, 608.2d: the controller chooses one creature of each opponent, in turn order, without targeting; CR 707.2,
 * 707.9b, 707.9d: the copy of one of them has the exceptions as copiable values, its power and toughness the totals read as it is created; CR 205.1a: "it's a colorless Eldrazi creature"
 * replaces the card types, creature types and colors, and the supertypes stay, as the ruling says). The engine's `chooseObjects` with `perOpponent`, then with `fromChosen`, and a
 * `createToken` of a `copyOf` with `ptAmounts` (`aggregate` totals of the chosen), `setColors`, `setTypes` and `setCreatureTypes`. Not read: another kind of permanent, "target", a color,
 * another total, "in addition to its other types".
 */
export const EFFECT_CHOOSE_PER_OPPONENT_COPY_TOTAL = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 101.4 (The Magic Golden Rules)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 707.9d (Copying Objects)',
  ],
  examples: [
    "for each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures, except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures, and it's a colorless Eldrazi creature",
  ],
  rejects: [
    "for each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures",
    "for each opponent, choose target creature that player controls. Create a token that's a copy of one of those creatures, except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures, and it's a colorless Eldrazi creature",
    "for each opponent, choose an artifact that player controls. Create a token that's a copy of one of those artifacts, except its power is equal to the total power of those artifacts, its toughness is equal to the total toughness of those artifacts, and it's a colorless Eldrazi creature",
    "for each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures, except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures, and it's a blue Eldrazi creature",
    "for each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures, except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures, and it's a colorless Eldrazi creature in addition to its other types",
    "for each player, choose a creature that player controls. Create a token that's a copy of one of those creatures, except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures, and it's a colorless Eldrazi creature",
    "for each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures, except its power is equal to the greatest power among those creatures, its toughness is equal to the total toughness of those creatures, and it's a colorless Eldrazi creature",
  ],
  parse: single(
    RULE,
    spanned(
      pattern(
        new RegExp(
          `for each opponent, choose a creature that player controls\\. create a token that['’]s a copy of one of those creatures, except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures, and it['’]s a colorless ${SUBTYPES} creature(?! in addition)(?![\\p{L}\\p{N}])`,
          'iu',
        ),
      ),
    ),
    ({ value: m, span }) => ({
      verb: 'choosePerOpponentCopyTotal',
      args: { subtypes: nameArg(m[1] ?? '', span) },
    }),
  ),
});

export const CHOOSE_PER_OPPONENT_COPY_EFFECT_RULES = [EFFECT_CHOOSE_PER_OPPONENT_COPY_TOTAL];
