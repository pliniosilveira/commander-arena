/**
 * Effect rules of protection from a player the text names (Eon Frolicker):
 *
 * - `effect.you-and-permanents-gain-protection-from-that-player`: "Until your next turn, you and planeswalkers you control gain protection from that player." (CR 702.16k).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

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

export const PROTECTION_FROM_PLAYER_EFFECT_RULES = [
  EFFECT_YOU_AND_PERMANENTS_PROTECTION_FROM_THAT_PLAYER,
];
