/**
 * Effect rules of Valki, God of Lies (issue 143): the two instructions of two sentences each that read the cards a permanent exiled with its linked ability (CR 607.2a). Each pair is one
 * instruction that `splitSentences` keeps together (`segment.ts`).
 */
import { pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const REVEAL_ID = 'effect.reveal-hands-exile-creature-until-leaves';

/**
 * `effect.reveal-hands-exile-creature-until-leaves`: "Each opponent reveals their hand. For each opponent, exile a creature card they revealed this way until ~ leaves the battlefield."
 * (Valki, God of Lies; CR 701.20a, 402.3, 608.2d, 610.3, 607.2a, unchecked: the CR text was not at hand): the hand of each opponent is revealed to every player, the controller (not the owner)
 * chooses a creature card from each of them, and the cards exiled return when the permanent leaves the battlefield. The engine's `moveToZone` to exile of a `choose` selector over the
 * creature cards in the hands of the opponents (`fromHandOf`, `revealHand`), `linked` and `untilSourceLeaves`. Not read: "target opponent", another kind of card, "you reveal", a card that is
 * not exiled until the permanent leaves, "each player", one sentence without the other, a trailing instruction.
 */
export const EFFECT_REVEAL_HANDS_EXILE_CREATURE_UNTIL_LEAVES = defineRule<Clauses>({
  id: REVEAL_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 402.3 (Hand)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 610.3 (Continuous Effects)',
    'CR 607.2a (Linked Abilities)',
  ],
  examples: [
    'each opponent reveals their hand. For each opponent, exile a creature card they revealed this way until ~ leaves the battlefield',
  ],
  rejects: [
    'each opponent reveals their hand',
    'each opponent reveals their hand. For each opponent, exile a creature card they revealed this way',
    'each opponent reveals their hand. For each opponent, exile a creature card they revealed this way until ~ leaves the battlefield and draw a card',
    'target opponent reveals their hand. For each opponent, exile a creature card they revealed this way until ~ leaves the battlefield',
    'each opponent reveals their hand. For each opponent, exile a nonland card they revealed this way until ~ leaves the battlefield',
    'each player reveals their hand. For each player, exile a creature card they revealed this way until ~ leaves the battlefield',
    'each opponent reveals their hand. For each opponent, exile two creature cards they revealed this way until ~ leaves the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /each opponent reveals their hand\. for each opponent, exile a creature card they revealed this way until ~ leaves the battlefield(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(REVEAL_ID, 'revealHandsExileCreatureUntilLeaves', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const COPY_ID = 'effect.choose-linked-exile-become-copy';

/**
 * `effect.choose-linked-exile-become-copy`: "Choose a creature card exiled with ~ with mana value X. ~ becomes a copy of that card." (Valki, God of Lies; CR 607.2a, 608.2d, 202.3, 107.3a,
 * 707.2, 613.2a, unchecked: the CR text was not at hand): the controller chooses, among the creature cards the permanent exiled with its linked ability that have the X of the ability as
 * their mana value, the card the permanent becomes a copy of, for good (nothing is chosen, and nothing happens, when no card has that mana value). The engine's `opponentChoosesCard` over
 * the `linkedExile` cards (`byController`, `keepChosen`) and a permanent `becomeCopy` of what it kept. Not read: another kind of card, another mana value, a duration, "target creature",
 * an exception to the copy, a card exiled with another permanent, one sentence without the other.
 */
export const EFFECT_CHOOSE_LINKED_EXILE_BECOME_COPY = defineRule<Clauses>({
  id: COPY_ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 202.3 (Mana Value)',
    'CR 107.3a (Numbers and Symbols)',
    'CR 707.2 (Copying Objects)',
  ],
  examples: [
    'choose a creature card exiled with ~ with mana value X. ~ becomes a copy of that card',
  ],
  rejects: [
    'choose a creature card exiled with ~ with mana value X',
    'choose a creature card exiled with ~ with mana value X. ~ becomes a copy of that card until end of turn',
    'choose a creature card exiled with ~ with mana value X. ~ becomes a copy of that card, except it has haste',
    'choose a creature card exiled with ~ with mana value 2. ~ becomes a copy of that card',
    'choose a card exiled with ~ with mana value X. ~ becomes a copy of that card',
    'choose a creature card exiled with target creature with mana value X. ~ becomes a copy of that card',
    'choose a creature card exiled with ~ with mana value X. Target creature becomes a copy of that card',
    'choose a creature card exiled with ~ with mana value X. ~ becomes a copy of that card and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /choose a creature card exiled with ~ with mana value X\. ~ becomes a copy of that card(?![\p{L}\p{N}])(?!,| and\b| then\b| until\b| except\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(COPY_ID, 'chooseLinkedExileBecomeCopy', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const VALKI_EFFECT_RULES = [
  EFFECT_REVEAL_HANDS_EXILE_CREATURE_UNTIL_LEAVES,
  EFFECT_CHOOSE_LINKED_EXILE_BECOME_COPY,
].map(quietly);
