/**
 * `effect.search-under-control`: "search your library for a Forest card, put it onto the battlefield tapped under target player's control, then shuffle" (Yavimaya Dryad; CR 701.23
 * Search, 110.2a Permanents, 108.3 Owners): you search your own library and one card of it enters the battlefield under the control of a player the ability targets: the engine's `search`
 * with `controlledBy` that player, whom the clause carries as a target noun of its own. Not read: another player word than "target player" or "target opponent", a count of cards, a
 * reveal, another place than the battlefield, another control ("under your control", "under their control"), several zones.
 */
import { choice, literal, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrFlag, IrNoun, Span } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.search-under-control';
const CARD = 'noun.library-card';
const PLAYER = 'noun.player';

function flag(value: boolean, span: Span): IrFlag {
  return { kind: 'flag', value, span, rule: RULE };
}

export const EFFECT_SEARCH_UNDER_CONTROL = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['search'],
  cites: [
    'CR 701.23 (Search)',
    'CR 110.2a (Permanents)',
    'CR 108.3 (Owners)',
    'CR 115.1 (Targets)',
    'CR 701.24 (Shuffle)',
  ],
  examples: [
    "search your library for a Forest card, put it onto the battlefield tapped under target player's control, then shuffle",
    "search your library for a basic land card, put that card onto the battlefield under target player's control, then shuffle",
    "search your library for a Forest card, put it onto the battlefield tapped under target opponent's control",
  ],
  rejects: [
    'search your library for a Forest card, put it onto the battlefield tapped under your control, then shuffle',
    "search your library for a Forest card, put it onto the battlefield tapped under that player's control, then shuffle",
    "search your library for a Forest card, put it onto the battlefield tapped under each player's control, then shuffle",
    'search your library for a Forest card, put it onto the battlefield tapped under their control, then shuffle',
    "search your library for a Forest card, put it into your hand under target player's control, then shuffle",
    "search your library for a Forest card, reveal it, put it onto the battlefield tapped under target player's control, then shuffle",
    "search your library for up to two Forest cards, put them onto the battlefield tapped under target player's control, then shuffle",
    "search your library for a Forest card, put them onto the battlefield tapped under target player's control, then shuffle",
    "search your library for a Forest card, put it onto the battlefield tapped under target player's control, then shuffle it",
  ],
  parse: single(
    RULE,
    (ctx, pos) => {
      const head = sequence(
        literal('search your library for '),
        satisfy(
          family<IrNoun>('noun', { only: [CARD] }),
          (noun) => !noun.plural && noun.count === undefined,
        ),
        literal(', put '),
        choice(literal('that card'), literal('it')),
        spanned(
          sequence(
            literal(' onto the battlefield'),
            optional(literal(' tapped'), ''),
            literal(' under '),
          ),
        ),
        satisfy(family<IrNoun>('noun', { only: [PLAYER] }), (noun) => noun.det === 'target'),
        spanned(literal("'s control")),
      )(ctx, pos);
      if (!head.ok) return head;
      const [, cards, , , placed, control, end] = head.value;
      const tapped = placed.value[1] === ' tapped';
      // The shuffle is in the sentence, or the sentence of its own the segmenter keeps with the search.
      const shuffled = spanned(pattern(/(?:, then|\. then) shuffle(?: your library)?/i))(
        ctx,
        head.pos,
      );
      const span = { start: placed.span.start, end: end.span.end };
      return {
        ok: true,
        value: {
          cards,
          control,
          tapped,
          span,
          shuffle: shuffled.ok
            ? flag(true, shuffled.value.span)
            : flag(false, { start: head.pos, end: head.pos }),
        },
        pos: shuffled.ok ? shuffled.pos : head.pos,
      };
    },
    ({ cards, control, tapped, span, shuffle }) => ({
      verb: 'search',
      args: {
        cards,
        control,
        destinations: {
          kind: 'destinations',
          items: [
            {
              kind: 'zoneSpec',
              zone: 'battlefield',
              ...(tapped ? { tapped: true } : {}),
              count: 1,
              span,
              rule: RULE,
            },
          ],
          span,
          rule: RULE,
        },
        reveal: flag(false, { start: span.end, end: span.end }),
        shuffle,
      },
    }),
  ),
});

export const SEARCH_CONTROLLED_RULES = [EFFECT_SEARCH_UNDER_CONTROL];
