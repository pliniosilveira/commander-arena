/**
 * The player verb "returns a creature card from their graveyard to their hand" (Obscura Confluence; CR 608.2d, 400.3, 404.1): the players the subject names, each as themselves, choose a card
 * of the kind in their own graveyard as the instruction resolves (it is not a target) and put it into their hand.
 */

import type { Parser } from '../../combinators';
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrClause, IrNoun } from '../../ir/types';
import { graveyardPhrase } from '../noun/phrases';
import { spanned } from '../registry';
import { makeClause } from './operands';

/** The shape of a player verb of `effect.player` (the same as its `Action`, which this file cannot import without a cycle). */
type Action = (subject: IrNoun, you: boolean, rule: string) => Parser<IrClause>;

/**
 * "returns a creature card from their graveyard to their hand": said of a target player or opponent (the verb has an "s"). Not read: a count, "up to", "target", another graveyard or
 * zone, the battlefield, "may".
 */
export const returnOwnGraveyardCardAction: Action = (subject, you, rule) =>
  // "That player returns a card" (Skullwinder) is `effect.that-player-returns`'s; here the players are named by a target.
  you || subject.det !== 'target'
    ? (ctx, pos) => fail(ctx, pos)
    : map(
        spanned(
          sequence(
            pattern(/returns an? /iu),
            graveyardPhrase(false, 'fromTheirs', undefined, true),
            literal(' to their hand'),
          ),
        ),
        ({ value, span }) =>
          makeClause(
            rule,
            'playerReturnsOwnCard',
            {
              player: subject,
              objects: {
                kind: 'noun',
                det: 'a',
                filter: { ...value[1], controller: 'you', card: true },
                upTo: false,
                plural: false,
                other: false,
                span,
                rule,
              },
            },
            span,
          ),
      );

/**
 * "returns each commander they control from the battlefield to the command zone" (Leadership Vacuum; CR 903.9, 400.3, 115.1): said of a target player (the verb has an "s"). The engine's
 * `forEachPlayer` that runs as that player, around a `moveToZone` of every commander the player controls to the command zone. Not read: another kind than "commander", another zone,
 * "up to", "may", a count, "all", a player that is not a target.
 */
export const returnCommandersAction: Action = (subject, you, rule) =>
  you || subject.det !== 'target'
    ? (ctx, pos) => fail(ctx, pos)
    : map(
        spanned(
          pattern(
            /returns each commander they control from the battlefield to the command zone(?![\p{L}\p{N}])/iu,
          ),
        ),
        ({ span }) => makeClause(rule, 'playerReturnsCommanders', { player: subject }, span),
      );
