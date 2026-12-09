/**
 * Effect rules of the Doom Prevails deck, group "misc1" (Tri-Sentinel, Act of Vengeance): damage dealt to a target for each opponent. The engine's `dealDamage` to a target slot with
 * `onePerOpponent`; only the words are new.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { perOpponentNoun } from './angels';
import { DAMAGE_AMOUNT } from './bite';
import { type Clauses, makeClause } from './operands';

const DAMAGE_ID = 'effect.damage-per-opponent';

/**
 * `effect.damage-per-opponent`: "for each opponent, ~ deals 3 damage to up to one target creature that player controls" (CR 115.1, 601.2c, 603.3d: one slot that takes at most one target of each
 * opponent; CR 120.3: the damage is dealt by the source). The same slot as the exile, destroy and tap of "for each opponent" (`TargetSpec.onePerOpponent`), read for damage. "Up to one" only:
 * an opponent who controls no creature could not otherwise be chosen. Not read: a count of targets other than one, a missing "up to", another subject than `~`, "each player", a stated
 * controller, a trailing instruction.
 */
export const EFFECT_DAMAGE_PER_OPPONENT = defineRule<Clauses>({
  id: DAMAGE_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 603.3d (Handling Triggered Abilities)',
    'CR 120.3 (Damage)',
  ],
  examples: [
    'for each opponent, ~ deals 3 damage to up to one target creature that player controls',
    'for each opponent, ~ deals 2 damage to up to one target creature or planeswalker that player controls',
    'for each opponent, ~ deals X damage to up to one target creature that player controls',
  ],
  rejects: [
    'for each opponent, ~ deals 3 damage to target creature that player controls',
    'for each opponent, ~ deals 3 damage to up to two target creatures that player controls',
    'for each opponent, ~ deals 3 damage to up to one target creature',
    'for each opponent, ~ deals 3 damage to up to one target creature you control',
    'for each opponent, ~ deals 3 damage to up to one target creature an opponent controls',
    'for each opponent, ~ deals 3 damage to up to one target creature that player controls and you draw a card',
    'for each player, ~ deals 3 damage to up to one target creature that player controls',
    'for each opponent, it deals 3 damage to up to one target creature that player controls',
    'for each opponent, ~ deals 3 damage to up to one target creature that player owns',
    '~ deals 3 damage to up to one target creature that player controls',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      literal('for each opponent, ~ deals '),
      DAMAGE_AMOUNT,
      pattern(/ to up to one target /u),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, amount] = head.value;
    // `perOpponentNoun` places the span of the noun after "for each opponent, tap " from the start it is given (only the spans of the clause depend on it).
    const noun = perOpponentNoun(
      ctx,
      head.pos - 'for each opponent, tap up to one target '.length,
      'tap',
      head.pos,
      DAMAGE_ID,
    );
    if (!noun.ok) return noun;
    const span = { start: pos, end: noun.pos };
    return {
      ok: true,
      value: [makeClause(DAMAGE_ID, 'dealDamage', { amount, to: noun.value }, span)],
      pos: noun.pos,
    };
  },
});

const SPELL_UNTIL_ID = 'effect.exile-spell-until-damage-cast';

/**
 * `effect.exile-spell-until-damage-cast`: "exile it, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between
 * that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost" (Lady Loki; CR 601.2i, 406.1, 701.13, 202.3, 120.3, 608.2g, 118.9): "it" is the spell that
 * caused the cast trigger, which is exiled from the stack (it never resolves and is not countered, CR 608.2b); the cards before the nonland card stay exiled; the damage is the gap between the two
 * mana values (never below 0), dealt by the permanent to each opponent; the card found may then be cast for no mana. The three sentences are one instruction that the segmenter keeps together. The
 * engine's `exile` of the `triggerSubject`, `exileUntilFound` of the controller's library, `dealDamage` with `difference` and `castFree` of the card found. Not read: another place, another kind of
 * card, another recipient, "may" before the damage, "it" for the card, a trailing instruction.
 */
export const EFFECT_EXILE_SPELL_UNTIL_DAMAGE_CAST = defineRule<Clauses>({
  id: SPELL_UNTIL_ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 601.2i (Casting Spells)',
    'CR 406.1 (Exile)',
    'CR 701.13 (Exile)',
    'CR 202.3 (Mana Value)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: [
    "exile it, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost",
    'exile it, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between that spell’s mana value and that nonland card’s mana value. You may cast that card without paying its mana cost',
  ],
  rejects: [
    "exile it, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's mana value",
    "exile it, then exile cards from the top of your library until you exile a land card. ~ deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost",
    "exile it, then exile cards from the top of target player's library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost",
    "exile it, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to target opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost",
    "exile it, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's power. You may cast that card without paying its mana cost",
    "exile it, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast it without paying its mana cost",
    "exile it, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost and draw a card",
    "exile that spell, then exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exile '),
      family<IrNoun>('noun', { only: ['noun.it'] }),
      literal(', then exile cards from the top of your library until you exile '),
      satisfy(family<IrNoun>('noun', { only: ['noun.library-card'] }), (n) =>
        /^nonland card$/iu.test(n.filter.raw.trim()),
      ),
      pattern(
        /\. ~ deals damage to each opponent equal to the difference between that spell['’]s mana value and that nonland card['’]s mana value\. you may cast that card without paying its mana cost(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, spell, , card] = r.value;
    const span = { start: pos, end: r.pos };
    // The nouns are told apart by where they start, as every noun of a text is (the binding pass keys them by their span).
    const who = (det: 'you' | 'eachOpponent', raw: string, at: number): IrNoun => ({
      kind: 'noun',
      det,
      filter: { raw },
      upTo: false,
      plural: false,
      other: false,
      span: { start: at, end: at },
      rule: SPELL_UNTIL_ID,
    });
    return {
      ok: true,
      value: [
        makeClause(SPELL_UNTIL_ID, 'exile', { objects: spell }, span),
        makeClause(
          SPELL_UNTIL_ID,
          'exileUntilDamageCast',
          {
            player: who('you', 'you', pos),
            card: { ...card, upTo: false, plural: false },
            to: who('eachOpponent', 'each opponent', r.pos),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const MISC1_EFFECT_RULES = [
  EFFECT_DAMAGE_PER_OPPONENT,
  EFFECT_EXILE_SPELL_UNTIL_DAMAGE_CAST,
].map(quietly);
