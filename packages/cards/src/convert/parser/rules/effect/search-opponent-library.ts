/**
 * `effect.search-target-player-library-put-battlefield`: "Search target opponent's library for a creature card and put that card onto the battlefield under your control. Then that player
 * shuffles." (Inevitable Betrayal, Bribery, Acquire; CR 701.23a Search, 701.23b, 110.2a Permanents, 701.24 Shuffle, 115.1 Targets): the controller of the effect looks through the library
 * of the target player and puts a card of the kind it names onto the battlefield under their own control (a search for a card of a stated quality may find nothing), then the owner of the
 * library shuffles. The engine's `search` of the target player with `byController`. Not read: "each opponent", "up to", a number of cards, another destination or control, "tapped", no shuffle.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.search-target-player-library-put-battlefield';

export const EFFECT_SEARCH_TARGET_PLAYER_LIBRARY_PUT_BATTLEFIELD = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['search'],
  cites: [
    'CR 701.23a (Search)',
    'CR 701.23b (Search)',
    'CR 110.2a (Permanents)',
    'CR 701.24 (Shuffle)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    "search target opponent's library for a creature card and put that card onto the battlefield under your control. then that player shuffles",
    'Search target opponent’s library for an artifact card and put that card onto the battlefield under your control. Then that player shuffles',
    "search target player's library for a creature card and put that card onto the battlefield under your control. then that player shuffles",
  ],
  rejects: [
    "search target opponent's library for a creature card and put that card onto the battlefield under your control",
    "search target opponent's library for a creature card and put that card onto the battlefield tapped under your control. then that player shuffles",
    "search target opponent's library for a creature card and put that card onto the battlefield under their control. then that player shuffles",
    "search target opponent's library for up to two creature cards and put them onto the battlefield under your control. then that player shuffles",
    "search target opponent's library for a creature card and put that card into your hand. then that player shuffles",
    "search each opponent's library for a creature card and put that card onto the battlefield under your control. then that player shuffles",
    "search target opponent's library for a card and put that card onto the battlefield under your control. then that player shuffles",
    "search target opponent's library for a creature card and put that card onto the battlefield under your control. then that player shuffles and draws a card",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /search (target (opponent|player))['’]s library for an? (creature|artifact|enchantment|planeswalker|land) card and put (?:that card|it) onto the battlefield under your control\. then that player shuffles(?![\p{L}\p{N}])(?!\s+and)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, said, word, type] = r.value.value;
    const start = pos + 'search '.length;
    const who: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        player: (word ?? '').toLowerCase() === 'opponent' ? 'opponent' : 'any',
        raw: (said ?? '').toLowerCase(),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start, end: start + (said ?? '').length },
      rule: RULE,
    };
    return {
      ok: true,
      value: [
        makeClause(
          RULE,
          'searchTargetLibraryPutBattlefield',
          {
            who,
            card: {
              kind: 'noun',
              det: 'a',
              filter: { types: [(type ?? '').toLowerCase()], raw: `${type ?? ''} card` },
              upTo: false,
              plural: false,
              other: false,
              span: r.value.span,
              rule: RULE,
            },
          },
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const FACE_DOWN_RULE = 'effect.search-target-player-library-exile-face-down';

/**
 * `effect.search-target-player-library-exile-face-down`: "Search target opponent's library for a card and exile it face down. Then that player shuffles." (Praetor's Grasp; CR 701.23a,
 * 406.3, 701.24, 115.1): the controller looks through the library of the target player and exiles one card of it face down, which only the controller may look at; then its owner
 * shuffles. The engine's `search` with `byController` and an unrevealed exile. Not read: a card of a kind, "up to", face up, "each opponent", no shuffle.
 */
export const EFFECT_SEARCH_TARGET_PLAYER_LIBRARY_EXILE_FACE_DOWN = defineRule<Clauses>({
  id: FACE_DOWN_RULE,
  family: 'effect',
  leading: ['search'],
  cites: ['CR 701.23a (Search)', 'CR 406.3 (Exile)', 'CR 701.24 (Shuffle)', 'CR 115.1 (Targets)'],
  examples: [
    "search target opponent's library for a card and exile it face down. then that player shuffles",
    'Search target player’s library for a card and exile it face down. Then that player shuffles',
  ],
  rejects: [
    "search target opponent's library for a card and exile it. then that player shuffles",
    "search target opponent's library for a card and exile it face down",
    "search target opponent's library for a creature card and exile it face down. then that player shuffles",
    "search target opponent's library for up to two cards and exile them face down. then that player shuffles",
    "search each opponent's library for a card and exile it face down. then that player shuffles",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /search (target (opponent|player))['’]s library for a card and exile it face down\. then that player shuffles(?![\p{L}\p{N}])(?!\s+and)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, said, word] = r.value.value;
    const start = pos + 'search '.length;
    const who: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        player: (word ?? '').toLowerCase() === 'opponent' ? 'opponent' : 'any',
        raw: (said ?? '').toLowerCase(),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start, end: start + (said ?? '').length },
      rule: FACE_DOWN_RULE,
    };
    return {
      ok: true,
      value: [
        makeClause(FACE_DOWN_RULE, 'searchTargetLibraryExileFaceDown', { who }, r.value.span),
      ],
      pos: r.pos,
    };
  },
});

export const SEARCH_OPPONENT_LIBRARY_EFFECT_RULES = [
  quietly(EFFECT_SEARCH_TARGET_PLAYER_LIBRARY_PUT_BATTLEFIELD),
  quietly(EFFECT_SEARCH_TARGET_PLAYER_LIBRARY_EXILE_FACE_DOWN),
];
