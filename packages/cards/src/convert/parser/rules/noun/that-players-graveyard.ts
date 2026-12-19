/**
 * "<card phrase> from that player's graveyard" (Skullsnatcher: "exile up to two target cards from that player's graveyard"): cards of the graveyard of the player the text named
 * before ("that player"), its owner (CR 404.1). The player is an anaphor the binding pass resolves; in a trigger about a player it is the player of the event, the engine's
 * `controller: 'triggerPlayer'` of a target slot (CR 603.2, 115.1). Any other antecedent is not read by the lowering.
 */
import { fail, type Parser, pattern } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { spanned } from '../registry';
import { graveyardPhrase } from './phrases';

const THAT_PLAYER = 'that player';

export function fromThatPlayersGraveyard(plural: boolean, rule: string): Parser<IrFilter> {
  return (ctx, pos) => {
    const phrase = graveyardPhrase(plural, 'sharedZone')(ctx, pos);
    if (!phrase.ok) return phrase;
    const tail = spanned(pattern(/ from that player['’]s graveyard(?![\p{L}\p{N}])/iu))(
      ctx,
      phrase.pos,
    );
    if (!tail.ok) return tail;
    if (phrase.value.controller !== undefined) return fail(ctx, pos);
    const start = tail.value.span.start + ' from '.length;
    const player: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: THAT_PLAYER },
      upTo: false,
      plural: false,
      other: false,
      span: { start, end: start + THAT_PLAYER.length },
      rule,
    };
    return {
      ok: true,
      value: {
        ...phrase.value,
        zone: 'graveyard',
        controller: { noun: player },
        raw: ctx.text.slice(pos, tail.pos),
      },
      pos: tail.pos,
    };
  };
}
