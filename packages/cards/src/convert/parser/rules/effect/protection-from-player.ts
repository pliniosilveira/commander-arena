/**
 * Effect rules of protection from a player the text names (Eon Frolicker):
 *
 * - `effect.you-and-permanents-gain-protection-from-that-player`: "Until your next turn, you and planeswalkers you control gain protection from that player." (CR 702.16k).
 * - `effect.gains-protection-from-each-opponent`: "Target permanent you control gains protection from each of your opponents until end of turn." (Cliffside Rescuer, CR 702.16i, 702.16k).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';
import { GAIN_SUBJECTS } from './pump';

const ID = 'effect.you-and-permanents-gain-protection-from-that-player';

/**
 * `effect.you-and-permanents-gain-protection-from-that-player`: "Until your next turn, you and planeswalkers you control gain protection from that player." (CR 702.16k: protection from a
 * player is protection from each object that player controls; CR 702.16b, 702.16e: no targeting by them, damage from them prevented; CR 611.2a, 611.2c: the permanents are the ones there as
 * the effect resolves; CR 500.1: "your next turn" begins after the turn it resolves in). "That player" is the player the text named before (the target opponent of the sentence before it).
 * The duration comes first, "until your next turn" or "until end of turn", and the group is a plural group of permanents you control ("planeswalkers", "creatures"). The engine's
 * `grantProtectionFromPlayer`. Not read: a group of another controller or one permanent ("target creature you control"), "gains" with the singular, another player word ("an opponent",
 * "each opponent", "the chosen player", "target player"), another duration, no duration, a trailing duration, a quality that is not a player ("protection from red").
 */
export const EFFECT_YOU_AND_PERMANENTS_PROTECTION_FROM_THAT_PLAYER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 702.16k (Protection)',
    'CR 702.16b (Protection)',
    'CR 702.16e (Protection)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 500.1 (Beginning Phase)',
  ],
  examples: [
    'Until your next turn, you and planeswalkers you control gain protection from that player',
    'until your next turn, you and planeswalkers you control gain protection from that player',
    'Until end of turn, you and creatures you control gain protection from that opponent',
  ],
  rejects: [
    'you and planeswalkers you control gain protection from that player',
    'Until your next turn, you and planeswalkers you control gain protection from an opponent',
    'Until your next turn, you and planeswalkers you control gain protection from each opponent',
    'Until your next turn, you and planeswalkers you control gain protection from the chosen player',
    'Until your next turn, you and planeswalkers you control gain protection from red',
    'Until your next turn, you and planeswalkers you control gain protection from that player until end of turn',
    'Until your next turn, you and planeswalkers you control gain protection from that players',
    'Until your next turn, you and target planeswalker you control gain protection from that player',
    'Until your next turn, you and planeswalkers your opponents control gain protection from that player',
    'Until your next turn, you and planeswalkers you control gains protection from that player',
    'Until your next turn, planeswalkers you control gain protection from that player',
    'Until your next turn, you and planeswalkers you control gain protection from that player and draw a card',
    'Until the end of your next turn, you and planeswalkers you control gain protection from that player',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      spanned(pattern(/until (?:your next turn|end of turn), /iu)),
      literal('you and '),
      family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
      pattern(/ gain protection from /iu),
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
    )(ctx, pos);
    if (!head.ok) return head;
    const [lead, , group, , player] = head.value;
    const f = group.filter;
    const plainGroup =
      group.plural &&
      group.det === 'each' &&
      !group.other &&
      f.controller === 'you' &&
      f.anyOf === undefined &&
      f.subtypes === undefined;
    if (!plainGroup) return fail(ctx, pos);
    const span = { start: pos, end: head.pos };
    const duration: IrDuration = {
      kind: 'duration',
      scope: /next turn/iu.test(lead.value[0]) ? 'untilYourNextTurn' : 'untilEndOfTurn',
      span: lead.span,
      rule: ID,
    };
    return {
      ok: true,
      value: [
        {
          ...makeClause(ID, 'protectionFromThatPlayer', { objects: group, player }, span),
          duration,
        },
      ],
      pos: head.pos,
    };
  },
});

const EACH_OPPONENT = 'effect.gains-protection-from-each-opponent';

/**
 * `effect.gains-protection-from-each-opponent`: "Target permanent you control gains protection from each of your opponents until end of turn." (Cliffside Rescuer; CR 702.16i: protection from each
 * of a set of players is one protection from each of them; CR 702.16k: from each object that player controls; CR 611.2a, 611.2c: the permanent is the one named as it resolves). The opponents are
 * those of the controller as the effect resolves (the 2019-08-23 ruling: a later controller among them is still stopped). One permanent ("gains"), the subjects of a keyword gained for the turn.
 * The engine's `grantProtectionFromPlayer` with no player, from each opponent. Not read: a group ("creatures you control gain ..."), "from each opponent" said otherwise, another duration, no
 * duration, another quality or more keywords with it.
 */
export const EFFECT_GAINS_PROTECTION_FROM_EACH_OPPONENT = defineRule<Clauses>({
  id: EACH_OPPONENT,
  family: 'effect',
  leading: ['~', 'target', 'another', 'it', 'enchanted', 'equipped', 'that'],
  cites: [
    'CR 702.16i (Protection)',
    'CR 702.16k (Protection)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'Target permanent you control gains protection from each of your opponents until end of turn',
    'target creature you control gains protection from each of your opponents until end of turn',
    '~ gains protection from each of your opponents until end of turn',
  ],
  rejects: [
    'Target permanent you control gains protection from each of your opponents',
    'Target permanent you control gains protection from each of your opponents until your next turn',
    'Target permanent you control gains protection from each opponent until end of turn',
    'Target permanent you control gains protection from your opponents until end of turn',
    'Creatures you control gain protection from each of your opponents until end of turn',
    'Target permanent you control gains flying and protection from each of your opponents until end of turn',
    'Target permanent you control gain protection from each of your opponents until end of turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: GAIN_SUBJECTS }),
      spanned(pattern(/ gains protection from each of your opponents /iu)),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, words, duration] = r.value;
    if (subject.plural || duration.scope !== 'untilEndOfTurn') return fail(ctx, pos);
    const clause = makeClause(
      EACH_OPPONENT,
      'protectionFromOpponents',
      { objects: subject },
      words.span,
    );
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

export const PROTECTION_FROM_PLAYER_EFFECT_RULES = [
  EFFECT_YOU_AND_PERMANENTS_PROTECTION_FROM_THAT_PLAYER,
  EFFECT_GAINS_PROTECTION_FROM_EACH_OPPONENT,
];
