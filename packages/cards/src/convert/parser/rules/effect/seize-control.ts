/**
 * Effect rules of the Seize Control deck (group A): "Gain control of target spell. You may choose new targets for it." (Aethersnatch), "For each opponent, gain control of target
 * permanent that player controls." (Blatant Thievery), "it deals 10 damage to that permanent or player and the damage can't be prevented" (Urza's Rage) and "put the cards in your
 * hand on the bottom of your library in any order, then draw that many cards" (Arjun, the Shifting Flame). The lowerings are in `lower/seize-control.ts`.
 */
import { literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg, IrFlag, IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { perOpponentNoun } from './angels';
import { type Clauses, makeClause, single } from './operands';

const SPELL_ID = 'effect.gain-control-spell-retarget';
const EACH_ID = 'effect.gain-control-per-opponent-each';
const DAMAGE_ID = 'effect.damage-unpreventable-instead';
const WHEEL_ID = 'effect.hand-bottom-all-draw-that-many';

/**
 * `effect.gain-control-spell-retarget`: "gain control of target [noncreature] spell. you may choose new targets for it" (CR 112.2, 115.7d, 110.2b). Not read: another kind of spell, "up to one",
 * no second sentence, "new target", anything after it.
 */
export const EFFECT_GAIN_CONTROL_SPELL_RETARGET = defineRule<Clauses>({
  id: SPELL_ID,
  family: 'effect',
  leading: ['gain'],
  cites: [
    'CR 112.2 (Spells)',
    'CR 115.7d (Targets)',
    'CR 110.2b (Permanent Spells)',
    'CR 613.1b (Interaction of Continuous Effects)',
  ],
  examples: [
    'gain control of target spell. you may choose new targets for it',
    'Gain control of target spell. You may choose new targets for it',
    'gain control of target noncreature spell. you may choose new targets for it',
  ],
  rejects: [
    'gain control of target spell',
    'gain control of target creature spell. you may choose new targets for it',
    'gain control of target instant spell. you may choose new targets for it',
    'gain control of up to one target spell. you may choose new targets for it',
    'gain control of target spell. you may choose a new target for it',
    'gain control of target spell. you choose new targets for it',
    'gain control of target spell. you may choose new targets for it and draw a card',
    'gain control of target spell until end of turn. you may choose new targets for it',
  ],
  parse: single(
    SPELL_ID,
    sequence(
      literal('gain control of '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-spell'] }),
        (n) =>
          !n.plural &&
          !n.upTo &&
          n.filter.types === undefined &&
          // Commandeer: "noncreature spell" is read too; no other kind of spell.
          (n.filter.notTypes === undefined || n.filter.notTypes.join() === 'creature') &&
          n.filter.controller === undefined,
      ),
      pattern(/\. you may choose new targets for it(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
    ),
    ([, spell]) => ({ verb: 'gainControlSpellRetarget', args: { spell } }),
  ),
});

/**
 * `effect.gain-control-per-opponent-each`: "for each opponent, gain control of target permanent that player controls" (CR 115.1, 601.2c, 613.1b): one target for every opponent who has
 * a legal one, then control of each for good. Not read: "up to one" (`effect.gain-control-per-opponent`), a duration, another controller.
 */
export const EFFECT_GAIN_CONTROL_PER_OPPONENT_EACH = defineRule<Clauses>({
  id: EACH_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 608.2b (Resolving Spells and Abilities)',
    'CR 613.1b (Interaction of Continuous Effects)',
  ],
  examples: [
    'for each opponent, gain control of target permanent that player controls',
    'for each opponent, gain control of target creature that player controls',
  ],
  rejects: [
    'for each opponent, gain control of up to one target creature that player controls',
    'for each opponent, gain control of target permanent that player controls until end of turn',
    'for each opponent, gain control of target permanent',
    'for each player, gain control of target permanent that player controls',
    'for each opponent, gain control of target permanent that player controls and draw a card',
  ],
  parse: (ctx, pos) => {
    const head = literal('for each opponent, gain control of target ')(ctx, pos);
    if (!head.ok) return head;
    const noun = perOpponentNoun(ctx, pos, 'gain control of', head.pos, EACH_ID);
    if (!noun.ok) return noun;
    const end = pattern(/(?![\p{L}\p{N}])(?! until\b| and\b| then\b| for\b|,)/iu)(ctx, noun.pos);
    if (!end.ok) return end;
    const objects: IrNoun = { ...noun.value, upTo: false, plural: true, everyController: true };
    return {
      ok: true,
      value: [makeClause(EACH_ID, 'gainControl', { objects }, { start: pos, end: noun.pos })],
      pos: noun.pos,
    };
  },
});

/**
 * `effect.damage-unpreventable-instead`: "it deals 10 damage to that permanent or player and the damage can't be prevented" (CR 615.12, 614.1a): read only as the "instead" of a damage
 * sentence that dealt damage to one target, which "that permanent or player" names (`ellipticalDamage`). Anywhere else the clause has no recipient and cannot be run.
 */
export const EFFECT_DAMAGE_UNPREVENTABLE_INSTEAD = defineRule<Clauses>({
  id: DAMAGE_ID,
  family: 'effect',
  leading: ['it'],
  cites: ['CR 615.12 (Prevention Effects)', 'CR 614.1a (Replacement Effects)'],
  examples: ["it deals 10 damage to that permanent or player and the damage can't be prevented"],
  rejects: [
    'it deals 10 damage to that permanent or player',
    "it deals 10 damage and the damage can't be prevented",
    "it deals X damage to that permanent or player and the damage can't be prevented",
    "it deals 10 damage to that creature or player and the damage can't be prevented",
  ],
  parse: single(
    DAMAGE_ID,
    map(
      sequence(
        literal('it deals '),
        family<IrArg>('amount', { only: ['amount.number'] }),
        pattern(
          / damage to that permanent or player and the damage can['’]t be prevented(?![\p{L}\p{N}])/iu,
        ),
      ),
      ([, amount]) => amount,
    ),
    (amount: IrArg) => {
      const unpreventable: IrFlag = {
        kind: 'flag',
        value: true,
        span: amount.span,
        rule: DAMAGE_ID,
      };
      return { verb: 'dealDamage', args: { amount, unpreventable } };
    },
  ),
});

/**
 * `effect.hand-bottom-all-draw-that-many`: "put the cards in your hand on the bottom of your library in any order, then draw that many cards" (CR 401.4, 121.1). Not read: "any number
 * of cards", a shuffle, another number drawn, another player's hand.
 */
export const EFFECT_HAND_BOTTOM_ALL_DRAW = defineRule<Clauses>({
  id: WHEEL_ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 401.4 (Library)',
    'CR 121.1 (Drawing a Card)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'put the cards in your hand on the bottom of your library in any order, then draw that many cards',
  ],
  rejects: [
    'put the cards in your hand on the bottom of your library, then draw that many cards',
    'put the cards in your hand on the bottom of your library in any order',
    'put the cards in your hand on top of your library in any order, then draw that many cards',
    'put the cards in your hand on the bottom of your library in any order, then draw that many cards plus one',
  ],
  parse: single(
    WHEEL_ID,
    pattern(
      /put the cards in your hand on the bottom of your library in any order, then draw that many cards(?![\p{L}\p{N}])(?! plus\b)/iu,
    ),
    () => ({ verb: 'putHandBottomAllDrawThatMany', args: {} }),
  ),
});

const THEIR_WHEEL_ID = 'effect.that-player-hand-bottom-draw-that-many';

/**
 * `effect.that-player-hand-bottom-draw-that-many`: "that player puts the cards in their hand on the bottom of their library in any order, then draws that many cards" (Teferi's Puzzle
 * Box; CR 401.4: their owner orders them, 121.1): the same as the controller's, for the player the trigger is about. Not read: another player, a shuffle, another number drawn.
 */
export const EFFECT_THAT_PLAYER_HAND_BOTTOM_DRAW = defineRule<Clauses>({
  id: THEIR_WHEEL_ID,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 401.4 (Library)',
    'CR 121.1 (Drawing a Card)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'that player puts the cards in their hand on the bottom of their library in any order, then draws that many cards',
  ],
  rejects: [
    'that player puts the cards in their hand on the bottom of their library, then draws that many cards',
    'that player puts the cards in their hand on the bottom of their library in any order',
    'that player puts the cards in their hand on the bottom of your library in any order, then draws that many cards',
    'that player puts the cards in their hand on the bottom of their library in any order, then draws that many cards plus one',
  ],
  parse: single(
    THEIR_WHEEL_ID,
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
      pattern(
        / puts the cards in their hand on the bottom of their library in any order, then draws that many cards(?![\p{L}\p{N}])(?! plus\b)/iu,
      ),
    ),
    ([player]) => ({ verb: 'thatPlayerHandBottomAllDrawThatMany', args: { player } }),
  ),
});

/** Quiet: other lines that start this way keep the diagnostic they had. */
export const SEIZE_CONTROL_EFFECT_RULES = [
  EFFECT_GAIN_CONTROL_SPELL_RETARGET,
  EFFECT_GAIN_CONTROL_PER_OPPONENT_EACH,
  EFFECT_DAMAGE_UNPREVENTABLE_INSTEAD,
  EFFECT_HAND_BOTTOM_ALL_DRAW,
  EFFECT_THAT_PLAYER_HAND_BOTTOM_DRAW,
].map(quietly);
