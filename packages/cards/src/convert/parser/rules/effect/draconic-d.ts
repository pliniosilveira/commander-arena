/**
 * Effect rules of the Draconic Domination deck (issue 215, group D): the discard of every card of the chosen color of a revealed hand (Crosis, the Purger), the choice of one permanent by each
 * player that spares it (Fortunate Few) and the search that puts a creature card into the graveyard to copy it (Scion of the Ur-Dragon).
 */
import { fail, pattern, satisfy } from '../../combinators';
import type { IrNameArg, IrNoun } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const DISCARD_ID = 'effect.reveal-hand-discard-chosen-color';

/**
 * `effect.reveal-hand-discard-chosen-color`: "that player reveals their hand and discards all cards of that color" (Crosis, the Purger; CR 701.20a, 701.9, 105.2, 608.2d): the color is
 * the one "choose a color" of an earlier sentence chose. The engine's `discard` of the whole hand's cards of that color (`hand`, `cards: { chosenColor }`, `revealsHand`). Not
 * read: another kind of card, "each opponent", a sentence without the reveal.
 */
export const EFFECT_REVEAL_HAND_DISCARD_CHOSEN_COLOR = defineRule<Clauses>({
  id: DISCARD_ID,
  family: 'effect',
  leading: ['that', 'target'],
  cites: ['CR 701.20 (Reveal)', 'CR 701.9 (Discard)', 'CR 105.2 (Colors)'],
  examples: [
    'that player reveals their hand and discards all cards of that color',
    'target player reveals their hand and discards all cards of that color',
  ],
  rejects: [
    'that player reveals their hand',
    'that player discards all cards of that color',
    'that player reveals their hand and discards all creature cards',
    'that player reveals their hand and discards a card of that color',
    'each opponent reveals their hand and discards all cards of that color',
  ],
  parse: (ctx, pos) => {
    const who = satisfy(
      family<IrNoun>('noun', { only: ['noun.player', 'noun.that-player'] }),
      (n) => (n.det === 'target' || n.det === 'anaphor') && n.anyNumber !== true,
    )(ctx, pos);
    if (!who.ok) return who;
    const tail = pattern(
      /\s+reveals their hand and discards all cards of that color(?![\p{L}\p{N}])/iu,
    )(ctx, who.pos);
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: [
        makeClause(
          DISCARD_ID,
          'revealHandDiscardAllOfChosenColor',
          { player: who.value },
          { start: pos, end: tail.pos },
        ),
      ],
      pos: tail.pos,
    };
  },
});

const SPARE_ID = 'effect.each-player-spares-one-destroy-rest';

/**
 * `effect.each-player-spares-one-destroy-rest`: "Choose a nonland permanent you don't control, then each other player chooses a nonland permanent they don't control that hasn't been chosen
 * this way. Destroy all other nonland permanents." (Fortunate Few; CR 608.2c, 608.2d, 101.4, 701.8): one instruction `splitSentences` keeps together. Not read: another kind of permanent,
 * "you control", a card that does not destroy the rest.
 */
export const EFFECT_EACH_PLAYER_SPARES_ONE_DESTROY_REST = defineRule<Clauses>({
  id: SPARE_ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 101.4 (General)', 'CR 701.8 (Destroy)'],
  examples: [
    "choose a nonland permanent you don't control, then each other player chooses a nonland permanent they don't control that hasn't been chosen this way. Destroy all other nonland permanents",
  ],
  rejects: [
    "choose a nonland permanent you don't control",
    "choose a nonland permanent you don't control, then each other player chooses a nonland permanent they don't control. Destroy all other nonland permanents",
    "choose a nonland permanent you don't control, then each other player chooses a nonland permanent they don't control that hasn't been chosen this way. Exile all other nonland permanents",
    "choose a creature you don't control, then each other player chooses a creature they don't control that hasn't been chosen this way. Destroy all other creatures",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /choose a nonland permanent you don't control, then each other player chooses a nonland permanent they don't control that hasn't been chosen this way\. destroy all other nonland permanents(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(SPARE_ID, 'eachPlayerSparesOneDestroyRest', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const COPY_ID = 'effect.search-creature-graveyard-become-copy';

/**
 * `effect.search-creature-graveyard-become-copy`: "Search your library for a Dragon permanent card and put it into your graveyard. If you do, ~ becomes a copy of that card until end of turn.
 * Then shuffle." (Scion of the Ur-Dragon; CR 701.23, 707.2, 613.2a, 514.2): one instruction `splitSentences` keeps together. The creature type is the card's. Not read: another zone, another
 * duration, a copy with exceptions.
 */
export const EFFECT_SEARCH_CREATURE_GRAVEYARD_BECOME_COPY = defineRule<Clauses>({
  id: COPY_ID,
  family: 'effect',
  leading: ['search'],
  cites: ['CR 701.23 (Search)', 'CR 707.2 (Copying Objects)', 'CR 514.2 (Cleanup Step)'],
  examples: [
    'search your library for a Dragon permanent card and put it into your graveyard. If you do, ~ becomes a copy of that card until end of turn. Then shuffle',
  ],
  rejects: [
    'search your library for a Dragon permanent card and put it into your graveyard',
    'search your library for a Dragon permanent card and put it into your hand. If you do, ~ becomes a copy of that card until end of turn. Then shuffle',
    'search your library for a Dragon permanent card and put it into your graveyard. If you do, ~ becomes a copy of that card. Then shuffle',
    'search your library for a basic permanent card and put it into your graveyard. If you do, ~ becomes a copy of that card until end of turn. Then shuffle',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /search your library for an? ([A-Z][a-z]+) permanent card and put it into your graveyard\. if you do, ~ becomes a copy of that card until end of turn\. then shuffle(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const type = r.value.value[1] ?? '';
    if (!CREATURE_TYPES.has(type)) return fail(ctx, pos);
    const name: IrNameArg = { kind: 'name', name: type, span: r.value.span, rule: COPY_ID };
    return {
      ok: true,
      value: [
        makeClause(COPY_ID, 'searchCreatureGraveyardBecomeCopy', { type: name }, r.value.span),
      ],
      pos: r.pos,
    };
  },
});

export const DRACONIC_D_EFFECT_RULES = [
  EFFECT_REVEAL_HAND_DISCARD_CHOSEN_COLOR,
  EFFECT_EACH_PLAYER_SPARES_ONE_DESTROY_REST,
  EFFECT_SEARCH_CREATURE_GRAVEYARD_BECOME_COPY,
].map(quietly);
