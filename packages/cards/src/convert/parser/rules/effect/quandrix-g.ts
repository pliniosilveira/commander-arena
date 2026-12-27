/**
 * Effect rules of the Quandrix Unlimited deck, group G: "Distribute X +1/+1 counters among any number of target creatures you control" (CR 601.2d, 122.6).
 */
import { choice, literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrCounterSpec, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, operands, single } from './operands';

const COUNTER_NAME = /[+-]\d+\/[+-]\d+|[a-z]+/i;

/**
 * `effect.distribute-counters`: "Distribute X +1/+1 counters among any number of target creatures you control" (CR 601.2d: the caster divides the counters among the targets as the
 * spell is cast, each target getting at least 1; CR 122.6: counters put on an object). The count is a number or the X the spell announces (CR 107.3a); the targets are "any number of
 * target ..." (no fewest, at most as many as the counters), "up to two/three target" creatures (a number of counters only). Not read: "up to" with X, "target creature" (one target), a missing "among", the singular "counter", "that many",
 * "divided as you choose", counters put on each of the targets, or anything after the sentence.
 */
export const EFFECT_DISTRIBUTE_COUNTERS = defineRule<Clauses>({
  id: 'effect.distribute-counters',
  family: 'effect',
  leading: ['distribute'],
  cites: [
    'CR 601.2d (Casting Spells)',
    'CR 122.6 (Counters)',
    'CR 115.1 (Targets)',
    'CR 107.3a (Numbers and Symbols)',
  ],
  examples: [
    'distribute X +1/+1 counters among any number of target creatures you control',
    'distribute three +1/+1 counters among any number of target creatures',
    'distribute 4 -1/-1 counters among any number of target creatures you don’t control',
    // Abzan Charm (CR 601.2d, 115.1): one or two targets, each getting at least 1.
    'distribute two +1/+1 counters among one or two target creatures',
    // Ajani, Sleeper Agent (CR 601.2d): none to three targets, each chosen one getting at least 1.
    'distribute three +1/+1 counters among up to three target creatures',
    // Biogenic Upgrade (CR 601.2d, 701.10): one to three targets, then each of those creatures doubles its counters of the kind.
    'distribute three +1/+1 counters among one, two, or three target creatures, then double the number of +1/+1 counters on each of those creatures',
  ],
  rejects: [
    'distribute three +1/+1 counters among one, two, or three target creatures, then double the number of +1/+1 counters on those creatures',
    'distribute three +1/+1 counters among one, two, or three target creatures, then draw a card',
    'distribute three +1/+1 counters among one, two, or three target creatures, then double the number of +1/+1 counters on each of those creatures and draw a card',
    'distribute X +1/+1 counters among target creatures you control',
    'distribute two +1/+1 counters among one or three target creatures',
    'distribute two +1/+1 counters among one or two target creature',
    'distribute X +1/+1 counters among up to three target creatures you control',
    'distribute three +1/+1 counters among up to four target creatures',
    'distribute X +1/+1 counter among any number of target creatures you control',
    'distribute X +1/+1 counters among any number of creatures you control',
    'distribute X +1/+1 counters any number of target creatures you control',
    'distribute that many +1/+1 counters among any number of target creatures you control',
    'distribute X counters among any number of target creatures you control',
    'distribute X +1/+1 counters among any number of target creatures you control and draw a card',
    'distribute X +1/+1 counters as you choose among any number of target creatures',
  ],
  parse: single(
    'effect.distribute-counters',
    satisfy(
      sequence(
        literal('distribute '),
        family<IrAmount>('amount', { only: ['amount.number', 'amount.x'] }),
        literal(' '),
        map(
          spanned(pattern(COUNTER_NAME)),
          ({ value, span }): IrCounterSpec => ({
            kind: 'counterSpec',
            name: value[0].toLowerCase(),
            span,
            rule: 'effect.distribute-counters',
          }),
        ),
        literal(' counters among '),
        choice(
          family<IrNoun>('noun', { only: ['noun.any-number-targets'] }),
          // "one or two target creatures": at least one target, at most two (the noun's `minTargets` and count).
          satisfy(
            family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
            (n) =>
              (n.minTargets === 1 || n.upTo === true) &&
              n.count?.kind === 'number' &&
              (n.count.value === 2 || n.count.value === 3),
          ),
        ),
        optional(
          map(
            sequence(
              literal(', then double the number of '),
              map(
                spanned(pattern(COUNTER_NAME)),
                ({ value, span }): IrCounterSpec => ({
                  kind: 'counterSpec',
                  name: value[0].toLowerCase(),
                  span,
                  rule: 'effect.distribute-counters',
                }),
              ),
              literal(' counters on each of those creatures'),
            ),
            ([, doubled]) => doubled,
          ),
          null,
        ),
      ),
      // "up to N" targets is read with a number to divide only, not with X.
      ([, count, , , , to]) => count.kind === 'number' || to.upTo !== true,
    ),
    ([, count, , counter, , to, doubled]) => ({
      verb: 'distributeCounters',
      args: doubled === null ? { count, counter, to } : { count, counter, to, doubled },
    }),
  ),
});

/**
 * `effect.remove-counters-self`: "remove a +1/+1 counter from ~" (CR 122.1, 122.2: a counter comes off the permanent; with "you may" and "If you do" it is the offer the next
 * sentence reads, CR 608.2c). The permanent is the one with the ability: `~` or "it". The engine's `removeCounters`, which does something only when a counter of the kind was there.
 * "This card" is the same card, wherever it is (a suspended card in exile). Not read: "all counters" (`effect.remove-all-counters`), "any number of", a target, another kind of object, "X", or a missing kind.
 */
export const EFFECT_REMOVE_COUNTERS_SELF = defineRule<Clauses>({
  id: 'effect.remove-counters-self',
  family: 'effect',
  leading: ['remove'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 122.2 (Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'remove a +1/+1 counter from ~',
    'remove a +1/+1 counter from it',
    'remove two charge counters from ~',
    'remove a time counter from ~',
    // Nihilith (CR 702.62b): the suspended card in exile, whose time counter it is.
    'remove a time counter from this card',
  ],
  rejects: [
    'remove all +1/+1 counters from ~',
    'remove any number of +1/+1 counters from ~',
    'remove a +1/+1 counter from target creature',
    'remove a counter from ~',
    'remove X +1/+1 counters from ~',
    'remove a +1/+1 counter from each creature you control',
    'remove a +1/+1 counter from ~ and draw a card',
    'remove a +1/+1 counter',
  ],
  parse: single(
    'effect.remove-counters-self',
    sequence(
      literal('remove '),
      family<IrAmount>('amount', { only: ['amount.number', 'amount.article'] }),
      literal(' '),
      map(
        spanned(pattern(COUNTER_NAME)),
        ({ value, span }): IrCounterSpec => ({
          kind: 'counterSpec',
          name: value[0].toLowerCase(),
          span,
          rule: 'effect.remove-counters-self',
        }),
      ),
      pattern(/ counters? from /i),
      operands(['noun.self', 'noun.it', 'noun.this-card'], 'effect.remove-counters-self'),
    ),
    ([, count, , counter, , from]) => ({
      verb: 'removeCountersSelf',
      args: { count, counter, from },
    }),
  ),
});

/**
 * `effect.choose-parity-return`: "Choose odd or even. Return each creature with power of the chosen quality to its owner's hand." (CR 608.2d: the controller chooses as the instruction
 * resolves; CR 208.1: a creature's power is a number, odd or even, zero being even; CR 400.3: the owner's hand). Two sentences that `splitSentences` keeps together. The engine's
 * `chooseOne` of the two returns, each of the creatures whose power is odd or even as the instruction runs. Not read: "all creatures", another zone, a quality of toughness or mana value, "target
 * creature", a missing second sentence, "choose odd or even" alone.
 */
export const EFFECT_CHOOSE_PARITY_RETURN = defineRule<Clauses>({
  id: 'effect.choose-parity-return',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 208.1 (Power/Toughness)',
    'CR 400.3 (General)',
  ],
  examples: [
    'choose odd or even. Return each creature with power of the chosen quality to its owner’s hand',
    "choose odd or even. Return each creature with power of the chosen quality to its owner's hand",
  ],
  rejects: [
    'choose odd or even',
    'choose odd or even. Return each creature with toughness of the chosen quality to its owner’s hand',
    'choose odd or even. Return all creatures with power of the chosen quality to their owners’ hands',
    'choose odd or even. Destroy each creature with power of the chosen quality',
    'choose odd or even. Return each creature with power of the chosen quality to its owner’s library',
    'choose odd or even. Return target creature with power of the chosen quality to its owner’s hand',
    'choose a number. Return each creature with power of the chosen quality to its owner’s hand',
  ],
  parse: single(
    'effect.choose-parity-return',
    pattern(
      /choose odd or even\. return each creature with power of the chosen quality to its owner['’]s hand(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'chooseParityReturn', args: {} }),
  ),
});

/**
 * `effect.choose-parity-exile`: "Choose odd or even. Exile each creature with mana value of the chosen quality." (Extinction Event; CR 608.2d: the controller chooses as the instruction
 * resolves; CR 202.3: a mana value is odd or even, zero being even; CR 406.3: exile). Two sentences that `splitSentences` keeps together. The engine's `chooseOne` of the two exiles, each
 * of the creatures whose mana value is odd or even as the instruction runs, whoever controls them. Not read: power or toughness, "destroy", "all creatures", "target creature",
 * a missing second sentence, "choose odd or even" alone.
 */
export const EFFECT_CHOOSE_PARITY_EXILE = defineRule<Clauses>({
  id: 'effect.choose-parity-exile',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 202.3 (Mana Cost and Color)',
    'CR 406.3 (Exile)',
  ],
  examples: [
    'choose odd or even. Exile each creature with mana value of the chosen quality',
    'Choose odd or even. Exile each creature with mana value of the chosen quality',
  ],
  rejects: [
    'choose odd or even',
    'choose odd or even. Exile each creature with power of the chosen quality',
    'choose odd or even. Destroy each creature with mana value of the chosen quality',
    'choose odd or even. Exile all creatures with mana value of the chosen quality',
    'choose odd or even. Exile target creature with mana value of the chosen quality',
    'choose a number. Exile each creature with mana value of the chosen quality',
  ],
  parse: single(
    'effect.choose-parity-exile',
    pattern(
      /choose odd or even\. exile each creature with mana value of the chosen quality(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'chooseParityExile', args: {} }),
  ),
});

/**
 * `effect.choose-parity-cant-block`: "choose odd or even. Creatures with mana value of that quality can't block this turn." (Twins of Discord, issue 115; CR 608.2d: the choice is made
 * as the ability resolves; CR 202.3: a mana value is odd or even, zero being even; CR 509.1a, 611.2c: a rule change, not a change of characteristics, so a creature that has a mana
 * value of that quality at any time this turn can't block, whoever controls it, even one that arrives later). Two sentences that `splitSentences` keeps together. The engine's
 * `chooseOne` of two `restrictGroup` of `cantBlock`. Not read: power or toughness, "target creature", another restriction, another duration.
 */
export const EFFECT_CHOOSE_PARITY_CANT_BLOCK = defineRule<Clauses>({
  id: 'effect.choose-parity-cant-block',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 202.3 (Mana Cost and Color)',
    'CR 509.1a (Declare Blockers Step)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    "choose odd or even. Creatures with mana value of that quality can't block this turn",
    'choose odd or even. Creatures with mana value of that quality can’t block this turn',
  ],
  rejects: [
    'choose odd or even',
    "choose odd or even. Creatures with power of that quality can't block this turn",
    "choose odd or even. Creatures with mana value of that quality can't attack this turn",
    "choose odd or even. Creatures with mana value of that quality can't block",
    "choose odd or even. Target creature with mana value of that quality can't block this turn",
    "choose a number. Creatures with mana value of that quality can't block this turn",
  ],
  parse: single(
    'effect.choose-parity-cant-block',
    pattern(
      /choose odd or even\. creatures with mana value of that quality can['’]t block this turn(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'chooseParityCantBlock', args: {} }),
  ),
});

/**
 * `effect.remove-those-counters`: "remove those counters" (Prize Pig, CR 122.1, 122.2, 608.2c): every counter of the kind the sentence's own condition counted ("Then if there are three or more
 * ribbon counters on ~, remove those counters") comes off the permanent with the ability. The binding pass gives the clause the kind from that condition, so a sentence with no such
 * condition leaves it unbound and the lowering refuses it. The engine's `removeCounters`. Not read: "all counters", a kind named, a target, "remove those counters from" another permanent.
 */
export const EFFECT_REMOVE_THOSE_COUNTERS = defineRule<Clauses>({
  id: 'effect.remove-those-counters',
  family: 'effect',
  leading: ['remove'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 122.2 (Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['remove those counters', 'Remove those counters'],
  rejects: [
    'remove all counters',
    'remove those',
    'remove those counters from it',
    'remove those counter',
    'remove these counters',
    'remove them',
  ],
  parse: single(
    'effect.remove-those-counters',
    pattern(/remove those counters(?![\p{L}\p{N}])/iu),
    () => ({ verb: 'removeThoseCounters', args: {} }),
  ),
});

export const QUANDRIX_G_EFFECT_RULES = [
  EFFECT_DISTRIBUTE_COUNTERS,
  EFFECT_REMOVE_COUNTERS_SELF,
  EFFECT_REMOVE_THOSE_COUNTERS,
  EFFECT_CHOOSE_PARITY_RETURN,
  EFFECT_CHOOSE_PARITY_CANT_BLOCK,
  EFFECT_CHOOSE_PARITY_EXILE,
];
