/**
 * Effect rules of the keyword action assimilate (We Are The Borg deck, issue 80). The reminder text of the cards is the rule ("To assimilate a card, put it onto the battlefield under your
 * control with a +1/+1 counter. It's a Borg artifact creature and loses all other creature types."); the engine runs `assimilate` (`rules/assimilate.ts`).
 *
 * - `effect.assimilate-per-opponent`: "For each opponent, assimilate up to one target creature card from that player's graveyard that was put there from the battlefield this turn."
 * - `effect.reveal-until-assimilate`: the three sentences of Gift of Perfection, kept together by the segmenter (`segment-assimilate.ts`).
 * - `effect.exile-until-assimilate`: the three sentences of the trigger of The Borg Queen.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/**
 * `effect.assimilate-per-opponent`: "for each opponent, assimilate up to one target creature card from that player's graveyard that was put there from the battlefield this turn" (CR 115.1,
 * 601.2c, 603.3d, 404.1, 700.4: one slot with at most one target in each opponent's graveyard; the cards are the ones that died or were destroyed this turn). The engine's `assimilate`
 * of a slot with `onePerOpponent`. "Up to one" only (a player with no such card cannot be chosen); not read: another count, another verb, "each player", a graveyard of your own, another
 * card kind, a card put there another way.
 */
export const EFFECT_ASSIMILATE_PER_OPPONENT = defineRule<Clauses>({
  id: 'effect.assimilate-per-opponent',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 404.1 (Graveyard)',
    'CR 700.4 (Dies)',
  ],
  examples: [
    "for each opponent, assimilate up to one target creature card from that player's graveyard that was put there from the battlefield this turn",
    'For each opponent, assimilate up to one target creature card from that player’s graveyard that was put there from the battlefield this turn',
  ],
  rejects: [
    "for each opponent, assimilate target creature card from that player's graveyard that was put there from the battlefield this turn",
    "for each opponent, assimilate up to two target creature cards from that player's graveyard that was put there from the battlefield this turn",
    "for each opponent, assimilate up to one target creature card from that player's graveyard",
    'for each opponent, assimilate up to one target creature card from your graveyard that was put there from the battlefield this turn',
    "for each opponent, assimilate up to one target artifact card from that player's graveyard that was put there from the battlefield this turn",
    "for each opponent, assimilate up to one target creature card from that player's graveyard that was put there from the battlefield this turn and draw a card",
    "for each player, assimilate up to one target creature card from that player's graveyard that was put there from the battlefield this turn",
    "for each opponent, exile up to one target creature card from that player's graveyard that was put there from the battlefield this turn",
    "assimilate up to one target creature card from that player's graveyard that was put there from the battlefield this turn",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.assimilate-per-opponent';
    const head = literal('for each opponent, assimilate up to one target ')(ctx, pos);
    if (!head.ok) return head;
    const phrase = pattern(
      new RegExp(
        `creature card from that player['’]s graveyard that was put there from the battlefield this turn${BOUNDARY}`,
        'iu',
      ),
    )(ctx, head.pos);
    if (!phrase.ok) return phrase;
    const filter: IrFilter = {
      zone: 'graveyard',
      types: ['creature'],
      controller: 'opponent',
      putFromBattlefieldThisTurn: true,
      card: true,
      raw: phrase.value[0],
    };
    const oneAt = pos + 'for each opponent, assimilate '.length + 'up to '.length;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter,
      count: { kind: 'number', value: 1, span: { start: oneAt, end: oneAt + 'one'.length } },
      upTo: true,
      plural: false,
      other: false,
      perOpponent: true,
      span: { start: head.pos - 'target '.length, end: phrase.pos },
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'assimilate', { objects: noun }, { start: pos, end: phrase.pos })],
      pos: phrase.pos,
    };
  },
});

/**
 * `effect.reveal-until-assimilate`: "each opponent reveals cards from the top of their library until they reveal a creature card. Assimilate one of the creature cards revealed this way. Then each
 * opponent puts the other cards they revealed this way on the bottom of their library in a random order." (Gift of Perfection; CR 701.20a, 101.4, 608.2d, 401.4, 401.5): every opponent
 * reveals from their own library until a creature card shows up, the controller chooses one of the creature cards revealed, of all the opponents together, and assimilates it, then every
 * other card revealed goes on the bottom of its library in a random order. The engine's `revealUntil` of each opponent that moves nothing, `opponentChoosesCard` by the controller from
 * the libraries, `assimilate` and `bottomRevealed`. Not read: another player, another kind of card, more than one card, another place for the rest, another order.
 */
export const EFFECT_REVEAL_UNTIL_ASSIMILATE = defineRule<Clauses>({
  id: 'effect.reveal-until-assimilate',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 101.4 (Handling Simultaneous Choices)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'each opponent reveals cards from the top of their library until they reveal a creature card. Assimilate one of the creature cards revealed this way. Then each opponent puts the other cards they revealed this way on the bottom of their library in a random order',
  ],
  rejects: [
    'each opponent reveals cards from the top of their library until they reveal a creature card',
    'each opponent reveals cards from the top of their library until they reveal a creature card. Assimilate one of the creature cards revealed this way',
    'each opponent reveals cards from the top of their library until they reveal a land card. Assimilate one of the land cards revealed this way. Then each opponent puts the other cards they revealed this way on the bottom of their library in a random order',
    'each player reveals cards from the top of their library until they reveal a creature card. Assimilate one of the creature cards revealed this way. Then each player puts the other cards they revealed this way on the bottom of their library in a random order',
    'each opponent reveals cards from the top of their library until they reveal a creature card. Assimilate one of the creature cards revealed this way. Then each opponent puts the other cards they revealed this way on the bottom of their library',
    'each opponent reveals cards from the top of their library until they reveal a creature card. Assimilate each of the creature cards revealed this way. Then each opponent puts the other cards they revealed this way on the bottom of their library in a random order',
    'each opponent reveals cards from the top of their library until they reveal a creature card. Assimilate one of the creature cards revealed this way. Then each opponent puts the other cards they revealed this way into their graveyard',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.reveal-until-assimilate';
    const r = pattern(
      new RegExp(
        `each opponent reveals cards from the top of their library until they reveal a creature card\\. assimilate one of the creature cards revealed this way\\. then each opponent puts the other cards they revealed this way on the bottom of their library in a random order${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(id, 'revealUntilAssimilate', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-until-assimilate`: "target opponent exiles cards from the top of their library until they exile a creature card. Assimilate that card. They put the rest on the bottom in a random
 * order." (The Borg Queen; CR 701.13, 401.4, 401.5, 115.1): the target opponent exiles from the top of their library until a creature card is exiled; the controller assimilates that card
 * (from exile, onto the battlefield under their control); the cards exiled before it go on the bottom of the library in a random order. The engine's `exileUntilFound` of the target player
 * with `restToBottom`, then `assimilate`. Not read: another player, another kind of card, a count, another place for the rest, another order, another card to assimilate.
 */
export const EFFECT_EXILE_UNTIL_ASSIMILATE = defineRule<Clauses>({
  id: 'effect.exile-until-assimilate',
  family: 'effect',
  leading: ['target'],
  cites: ['CR 701.13 (Exile)', 'CR 115.1 (Targets)', 'CR 401.4 (Library)', 'CR 401.5 (Library)'],
  examples: [
    'target opponent exiles cards from the top of their library until they exile a creature card. Assimilate that card. They put the rest on the bottom in a random order',
  ],
  rejects: [
    'target opponent exiles cards from the top of their library until they exile a creature card',
    'target opponent exiles cards from the top of their library until they exile a creature card. Assimilate that card',
    'target player exiles cards from the top of their library until they exile a creature card. Assimilate that card. They put the rest on the bottom in a random order',
    'target opponent exiles cards from the top of their library until they exile a land card. Assimilate that card. They put the rest on the bottom in a random order',
    'target opponent exiles cards from the top of their library until they exile two creature cards. Assimilate that card. They put the rest on the bottom in a random order',
    'target opponent exiles cards from the top of their library until they exile a creature card. Assimilate that card. They put the rest into their graveyard',
    'target opponent exiles cards from the top of their library until they exile a creature card. Assimilate that card. They put the rest on the bottom',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-until-assimilate';
    const who = family<IrNoun>('noun', { only: ['noun.player'] })(ctx, pos);
    if (!who.ok) return who;
    if (who.value.det !== 'target' || who.value.filter.player !== 'opponent') return fail(ctx, pos);
    const rest = sequence(
      pattern(
        new RegExp(
          ` exiles cards from the top of their library until they exile a creature card\\. assimilate that card\\. they put the rest on the bottom in a random order${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, who.pos);
    if (!rest.ok) return rest;
    return {
      ok: true,
      value: [
        makeClause(id, 'exileUntilAssimilate', { from: who.value }, { start: pos, end: rest.pos }),
      ],
      pos: rest.pos,
    };
  },
});

export const ASSIMILATE_EFFECT_RULES = [
  EFFECT_ASSIMILATE_PER_OPPONENT,
  EFFECT_REVEAL_UNTIL_ASSIMILATE,
  EFFECT_EXILE_UNTIL_ASSIMILATE,
].map(quietly);
