/**
 * Effect rule of Neyam Shai Murad (Forces of the Imperium deck): "You may have that player return target permanent card from their graveyard to their hand. If you do, that player chooses
 * a permanent card in your graveyard, then you put it onto the battlefield under your control." The two sentences are one instruction (`segment.ts` joins them): "that player" of the
 * second is the player of the first, the player the trigger is about.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY, graveyardPhrase } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.may-have-player-return-then-chosen-put';

/**
 * `effect.may-have-player-return-then-chosen-put` (CR 115.1, 608.2c, 608.2d, 110.2a, 603.2): in a trigger about a player, the controller may have that player return a target permanent
 * card of their graveyard to their hand; if they do, that player chooses a permanent card in the controller's graveyard and the controller puts it onto the battlefield under their control.
 * The engine's `may` of a move of the target card, then, `didPrevious`, a move of a card chosen from the controller's graveyard by the player the trigger is about (`chosenBy`
 * `triggerPlayer`). Not read: another kind of card than "permanent card", another graveyard, "up to", a missing "If you do", the other player's graveyard for the chosen card, another
 * zone or a controller for what is put onto the battlefield, more words after it.
 */
export const EFFECT_MAY_HAVE_PLAYER_RETURN_THEN_CHOSEN_PUT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    'have that player return target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it onto the battlefield under your control',
  ],
  rejects: [
    'have that player return target permanent card from their graveyard to their hand',
    'have that player return target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard',
    'have that player return target creature card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it onto the battlefield under your control',
    'have that player return target permanent card from your graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it onto the battlefield under your control',
    'have that player return target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in their graveyard, then you put it onto the battlefield under your control',
    'have that player return target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it into your hand',
    'have that player return target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it onto the battlefield under their control',
    'have that player return up to one target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it onto the battlefield under your control',
    'you may have that player return target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it onto the battlefield under your control',
  ],
  parse: (ctx, pos) => {
    const head = literal('have that player return target ')(ctx, pos);
    if (!head.ok) return head;
    const phrase = spanned(graveyardPhrase(false, 'fromTriggerPlayer'))(ctx, head.pos);
    if (!phrase.ok) return phrase;
    // Only "permanent card" is read: the engine's choice below is among permanent cards, and the same kind of card is returned.
    const filter = phrase.value.value;
    const words = ctx.text.slice(head.pos, phrase.pos).toLowerCase();
    if (!/^permanent card from their graveyard$/u.test(words)) return fail(ctx, pos);
    const tail = sequence(
      literal(' to their hand. if you do, that player chooses a permanent card in your graveyard'),
      pattern(
        new RegExp(`, then you put it onto the battlefield under your control${BOUNDARY}`, 'iu'),
      ),
    )(ctx, phrase.pos);
    if (!tail.ok) return tail;
    const target: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span: { start: head.pos - 'target '.length, end: phrase.pos },
      rule: ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'mayHavePlayerReturnThenChosenPut',
          { target },
          { start: pos, end: tail.pos },
        ),
      ],
      pos: tail.pos,
    };
  },
});

export const RETURN_THEN_CHOSEN_PUT_EFFECT_RULES = [
  EFFECT_MAY_HAVE_PLAYER_RETURN_THEN_CHOSEN_PUT,
].map(quietly);
