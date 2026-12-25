/**
 * Static ability rules of the two lines of Opposition Agent: "You control your opponents while they're searching their libraries." (CR 723.2, 723.5) and "While an opponent is
 * searching their library, they exile each card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to
 * cast them." (CR 701.23, 609.4b), and "Players can't search libraries. Any player may pay {2} for that player to ignore this effect until end of turn." (Leonin Arbiter, CR 116.2d). Each is a line of its own and a fixed wording: the permanent changes a rule of the game, whoever controls it, so the subject is a noun the lowering
 * ignores.
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.control-opponents-searching`: "You control your opponents while they're searching their libraries." (CR 723.2, 723.5: the controller of the permanent makes the choices of an
 * opponent who searches their library; CR 604.1). The engine's `controlOpponentsSearching`. Not read: another player or number ("an opponent", "each opponent"), a search of a single
 * library, a duration or a condition, and more words after it.
 */
export const STATIC_CONTROL_OPPONENTS_SEARCHING = defineRule<IrStatic>({
  id: 'static.control-opponents-searching',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 723.2 (Controlling Another Player)',
    'CR 723.5 (Controlling Another Player)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "You control your opponents while they're searching their libraries.",
    'You control your opponents while they’re searching their libraries.',
  ],
  rejects: [
    "You control your opponents while they're searching their libraries",
    "You control an opponent while they're searching their library.",
    "You control each opponent while they're searching their libraries.",
    "You control your opponents while they're searching a library.",
    "You control your opponents while they're searching their libraries until end of turn.",
    "You control your opponents while they're searching their libraries and you draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/you control your opponents while they(?:'|’)re searching their libraries\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.control-opponents-searching';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', r.value.span, id),
        [{ kind: 'controlOpponentsSearching' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.opponent-search-exiles`: the second line of Opposition Agent (CR 701.23, 609.4b, 604.1): while an opponent searches their library, each card they find is exiled, and the
 * controller of the permanent may play those cards for as long as they stay exiled, spending mana as though it were of any color to cast them. The engine's `opponentSearchExiles`. Only
 * these two sentences: a different play permission, a color restriction, a duration or any other word is not read.
 */
export const STATIC_OPPONENT_SEARCH_EXILES = defineRule<IrStatic>({
  id: 'static.opponent-search-exiles',
  family: 'static',
  leading: ['while'],
  cites: [
    'CR 701.23 (Search)',
    'CR 609.4b (Effects That Alter the Mana Cost or Mana Type)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'While an opponent is searching their library, they exile each card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them.',
  ],
  rejects: [
    'While an opponent is searching their library, they exile each card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them',
    'While an opponent is searching their library, they exile the first card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them.',
    'While an opponent is searching their library, they exile each card they find. You may cast those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them.',
    'While an opponent is searching their library, they exile each card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any type to cast them.',
    'While an opponent is searching their library, they exile each card they find. You may play those cards for as long as they remain exiled.',
    'While an opponent is searching their library, they exile each card they find. You may play those cards until end of turn, and you may spend mana as though it were mana of any color to cast them.',
    'While a player is searching their library, they exile each card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them.',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /while an opponent is searching their library, they exile each card they find\. you may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.opponent-search-exiles';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', r.value.span, id),
        [{ kind: 'opponentSearchExiles' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.players-cant-search`: "Players can't search libraries." (CR 101.2, 701.23, 604.1), optionally with "Any player may pay {2} for that player to ignore this effect until end of
 * turn." (Leonin Arbiter, CR 116.2d): the engine's `cantSearchLibraries`, with the mana of the special action. Not read: another player ("Your opponents can't search libraries"),
 * another duration or payer, a cost that is no mana, or more words after.
 */
export const STATIC_PLAYERS_CANT_SEARCH = defineRule<IrStatic>({
  id: 'static.players-cant-search',
  family: 'static',
  leading: ['players'],
  cites: [
    'CR 701.23 (Search)',
    'CR 116.2d (Special Actions)',
    'CR 101.2 (The Magic Golden Rules)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Players can't search libraries.",
    "Players can't search libraries. Any player may pay {2} for that player to ignore this effect until end of turn.",
  ],
  rejects: [
    "Players can't search libraries",
    "Your opponents can't search libraries.",
    "Players can't search their libraries.",
    "Players can't search libraries until end of turn.",
    "Players can't search libraries. Any player may pay {2} to ignore this effect until end of turn.",
    "Players can't search libraries. Any player may pay 2 life for that player to ignore this effect until end of turn.",
    "Players can't search libraries. Any opponent may pay {2} for that player to ignore this effect until end of turn.",
    "Players can't search libraries. Any player may pay {2} for that player to ignore this effect until end of turn and draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /players can(?:'|’)t search libraries\.(?: any player may pay ((?:\{(?:\d+|[wubrgc])\})+) for that player to ignore this effect until end of turn\.)?/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.players-cant-search';
    const paid = r.value.value[1];
    const symbols =
      paid === undefined
        ? null
        : [...paid.matchAll(/\{([^}]+)\}/gu)].map((m) => (m[1] ?? '').toUpperCase());
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', r.value.span, id),
        [{ kind: 'cantSearchLibraries', ...(symbols === null ? {} : { ignore: symbols }) }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const OPPONENT_SEARCH_STATIC_RULES = [
  STATIC_PLAYERS_CANT_SEARCH,
  STATIC_CONTROL_OPPONENTS_SEARCHING,
  STATIC_OPPONENT_SEARCH_EXILES,
].map(quietly);
