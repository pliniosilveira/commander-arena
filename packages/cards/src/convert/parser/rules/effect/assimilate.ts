/**
 * Effect rules of the keyword action assimilate (We Are The Borg deck, issue 80). The reminder text of the cards is the rule ("To assimilate a card, put it onto the battlefield under your
 * control with a +1/+1 counter. It's a Borg artifact creature and loses all other creature types."); the engine runs `assimilate` (`rules/assimilate.ts`).
 *
 * - `effect.assimilate-per-opponent`: "For each opponent, assimilate up to one target creature card from that player's graveyard that was put there from the battlefield this turn."
 * - `effect.reveal-until-assimilate`: the three sentences of Gift of Perfection, kept together by the segmenter (`segment-assimilate.ts`).
 * - `effect.exile-until-assimilate`: the three sentences of the trigger of The Borg Queen.
 * - `effect.assimilate`: "assimilate target nonartifact creature an opponent controls" (a target permanent).
 * - `effect.assimilate-linked-exile`: "assimilate a creature card exiled with ~" (Assimilation Assessor).
 * - `effect.exile-assimilated-return`: "exile the Borg assimilated with ~, then return it to the battlefield under its owner's control" (The Best of Both Worlds).
 */
import { fail, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause, operands, PERMANENT_OPERANDS } from './operands';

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

/**
 * `effect.assimilate`: "assimilate target nonartifact creature an opponent controls" (The Best of Both Worlds; the reminder text: "Gain control of it and put a +1/+1 counter on it. It's a Borg
 * artifact creature and loses all other creature types."; CR 115.1, 601.2c): the controller assimilates one target permanent. The engine's `assimilate` of the target. Not read: "each",
 * "all", a pronoun, a card in a graveyard, no target.
 */
export const EFFECT_ASSIMILATE = defineRule<Clauses>({
  id: 'effect.assimilate',
  family: 'effect',
  leading: ['assimilate'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 110.2 (Permanents)'],
  examples: [
    'assimilate target nonartifact creature an opponent controls',
    'assimilate target creature an opponent controls',
  ],
  rejects: [
    'assimilate each creature an opponent controls',
    'assimilate all creatures',
    'assimilate it',
    'assimilate that card',
    'assimilate target creature card from a graveyard',
    'assimilate target nonartifact creature an opponent controls and draw a card',
    'assimilate',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('assimilate '),
      satisfy(
        operands([...PERMANENT_OPERANDS], 'effect.assimilate'),
        (n) =>
          n.kind === 'noun' &&
          n.det === 'target' &&
          !n.plural &&
          n.upTo !== true &&
          n.filter.zone === 'battlefield',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, objects] = r.value;
    return {
      ok: true,
      value: [
        makeClause('effect.assimilate', 'assimilate', { objects }, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.assimilate-linked-exile`: "assimilate a creature card exiled with ~" (Assimilation Assessor; CR 607.2a, 608.2d, 400.7): the controller chooses one of the creature cards the permanent
 * exiled with its linked ability that are still in exile (nothing is asked with one) and assimilates it. The engine's `opponentChoosesCard` of the `linkedExile` cards, then `assimilate`.
 * Not read: another kind of card, a count, "each", another source.
 */
export const EFFECT_ASSIMILATE_LINKED_EXILE = defineRule<Clauses>({
  id: 'effect.assimilate-linked-exile',
  family: 'effect',
  leading: ['assimilate'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 400.7 (General)',
  ],
  examples: [
    'assimilate a creature card exiled with it',
    'assimilate a creature card exiled with ~',
  ],
  rejects: [
    'assimilate a creature card exiled with them',
    'assimilate a land card exiled with ~',
    'assimilate each creature card exiled with ~',
    'assimilate two creature cards exiled with ~',
    'assimilate a creature card exiled with ~ and draw a card',
    'assimilate a creature card',
    'assimilate target creature card exiled with ~',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/assimilate a creature card exiled with (?:~|it)(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.assimilate-linked-exile',
          'assimilateLinked',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-assimilated-return`: "exile the Borg assimilated with ~, then return it to the battlefield under its owner's control" (The Best of Both Worlds; CR 607.2a, 400.7, 400.7j,
 * 110.2): the permanents the permanent assimilated and that are still on the battlefield, exiled and returned as new objects under their owners' control. The engine's `exile` of
 * `assimilatedWithThis`, then `moveToZone` of `moved`. Not read: another source, control other than the owner's, another time.
 */
export const EFFECT_EXILE_ASSIMILATED_RETURN = defineRule<Clauses>({
  id: 'effect.exile-assimilated-return',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 400.7 (General)',
    'CR 400.7j (General)',
    'CR 110.2 (Permanents)',
  ],
  examples: [
    "exile the Borg assimilated with ~, then return it to the battlefield under its owner's control",
    'exile the Borg assimilated with ~, then return it to the battlefield under its owner’s control',
  ],
  rejects: [
    'exile the Borg assimilated with ~, then return it to the battlefield under your control',
    'exile the Borg assimilated with ~, then return it to the battlefield',
    'exile the Borg assimilated with ~',
    "exile the Borg assimilated with it, then return it to the battlefield under its owner's control",
    "exile the Borg assimilated with ~, then return it to the battlefield under its owner's control at the beginning of the next end step",
    "exile the creature assimilated with ~, then return it to the battlefield under its owner's control",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /exile the Borg assimilated with ~, then return it to the battlefield under its owner['’]s control(?! at the beginning)(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.exile-assimilated-return',
          'exileAssimilatedReturn',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const ASSIMILATE_EFFECT_RULES = [
  EFFECT_ASSIMILATE_PER_OPPONENT,
  EFFECT_REVEAL_UNTIL_ASSIMILATE,
  EFFECT_EXILE_UNTIL_ASSIMILATE,
  EFFECT_ASSIMILATE,
  EFFECT_ASSIMILATE_LINKED_EXILE,
  EFFECT_EXILE_ASSIMILATED_RETURN,
].map(quietly);
