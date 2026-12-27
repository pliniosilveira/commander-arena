/**
 * The Miracle Worker deck (issue 109): "Once during each of your turns, you may cast an enchantment spell by paying life equal to its mana value rather than paying its mana cost."
 * (Demon of Fate's Design), "... you may cast a spell from your hand by paying life equal to its mana value rather than paying its mana cost." (Access Maze), "... you may cast a spell
 * from your hand or the top of your library without paying its mana cost." (One with the Multiverse). CR 118.9: an alternative cost a static ability of a permanent gives one spell in
 * each turn of its controller, chosen as the spell is cast (CR 601.2b). The engine's `castOnceEachTurn`.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const ID = 'static.cast-once-each-turn';

const ZONES: Readonly<Record<string, readonly ('hand' | 'libraryTop')[]>> = {
  ' from your hand': ['hand'],
  ' from the top of your library': ['libraryTop'],
  ' from your hand or the top of your library': ['hand', 'libraryTop'],
};

/**
 * `static.cast-once-each-turn`: the spell is "a spell" or a spell of one card type; the zone is none, "from your hand", "from the top of your library" or both; the alternative cost is
 * "by paying life equal to its mana value rather than paying its mana cost" or "without paying its mana cost". Not read: a graveyard or exile (`static.graveyard-play-once`), another
 * player's turn or "once each turn", several spells, a mana value limit, another cost, a line with more text.
 */
export const STATIC_CAST_ONCE_EACH_TURN = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['once'],
  cites: [
    'CR 118.9 (Costs)',
    'CR 118.9a (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 107.3b (Numbers and Symbols)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Once during each of your turns, you may cast an enchantment spell by paying life equal to its mana value rather than paying its mana cost.',
    'Once during each of your turns, you may cast a spell from your hand by paying life equal to its mana value rather than paying its mana cost.',
    'Once during each of your turns, you may cast a spell from your hand or the top of your library without paying its mana cost.',
    'Once during each of your turns, you may cast a creature spell from the top of your library without paying its mana cost.',
  ],
  rejects: [
    'Once during each of your turns, you may cast an enchantment spell by paying life equal to its mana value rather than paying its mana cost',
    'Once during each of your turns, you may cast a enchantment spell by paying life equal to its mana value rather than paying its mana cost.',
    'Once each turn, you may cast an enchantment spell by paying life equal to its mana value rather than paying its mana cost.',
    "Once during each opponent's turn, you may cast a spell from your hand without paying its mana cost.",
    'Once during each of your turns, you may cast a spell from your graveyard without paying its mana cost.',
    'Once during each of your turns, you may cast a spell from exile without paying its mana cost.',
    'Once during each of your turns, you may cast enchantment spells by paying life equal to their mana value rather than paying their mana costs.',
    'Once during each of your turns, you may cast a spell with mana value 3 or less from your hand without paying its mana cost.',
    'Once during each of your turns, you may cast a spell from your hand by paying 2 life rather than paying its mana cost.',
    'Once during each of your turns, you may cast a spell from your hand by paying life equal to its mana value.',
    'Once during each of your turns, you may cast a permanent spell from your hand without paying its mana cost.',
    'Once during each of your turns, you may cast a spell from your hand without paying its mana cost. Draw a card.',
    'You may cast a spell from your hand without paying its mana cost.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /once during each of your turns, you may cast (?:an (artifact|enchantment|instant)|a (creature|sorcery|planeswalker|battle)|a) spell( from your hand or the top of your library| from your hand| from the top of your library)? (by paying life equal to its mana value rather than paying its mana cost|without paying its mana cost)\.(?![\p{L}\p{N}])(?!\s*\S)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const type = (r.value[1] ?? r.value[2])?.toLowerCase();
    const from = r.value[3] === undefined ? undefined : ZONES[r.value[3].toLowerCase()];
    return {
      ok: true,
      value: staticOf(
        ID,
        subjectNoun('you', 'you', { start: pos, end: r.pos }, ID),
        [
          {
            kind: 'castOnceEachTurn',
            alternative: (r.value[4] ?? '').toLowerCase().startsWith('without')
              ? 'free'
              : 'lifeForMana',
            ...(type === undefined ? {} : { types: [type] }),
            ...(from === undefined ? {} : { from }),
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

const FREE_ID = 'static.cast-from-hand-free';

/**
 * `static.cast-from-hand-free`: "You may cast spells from your hand without paying their mana costs." (the emblem of Tamiyo, Field Researcher; CR 118.9, 118.9a, 601.2b, 601.2f, 107.3b): an
 * alternative cost a static ability gives every spell its controller casts from their hand, in any turn and as often as they like (at the timing of each spell's types, CR 601.3; additional
 * costs are paid, CR 118.9d; an {X} is 0, CR 107.3b). The engine's `castOnceEachTurn` with `unlimited`. Not read: a kind of spell, another zone, "a spell", another cost, "this turn", more text.
 */
/**
 * `static.cast-subtype-free`: "You may cast Dragon spells without paying their mana costs." (Dracogenesis; CR 118.9, 118.9a, 601.2b, 601.3, 107.3b): an alternative cost the permanent gives every
 * spell of one creature type its controller casts, from whichever zone the spell is cast (the words name none), in any turn. The engine's `castOnceEachTurn` with `unlimited` and no
 * `from`. Not read: several types, a card type, a zone, "a spell", "this turn", more text.
 */
export const STATIC_CAST_SUBTYPE_FREE = defineRule<IrStatic>({
  id: 'static.cast-subtype-free',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 118.9 (Costs)',
    'CR 118.9a (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 601.3 (Casting Spells)',
    'CR 107.3b (Numbers and Symbols)',
  ],
  examples: ['You may cast Dragon spells without paying their mana costs.'],
  rejects: [
    'You may cast Dragon spells without paying their mana costs',
    'You may cast Dragons spells without paying their mana costs.',
    'You may cast creature spells without paying their mana costs.',
    'You may cast Dragon spells from your hand without paying their mana costs.',
    'You may cast Dragon spells without paying their mana costs this turn.',
    'You may cast a Dragon spell without paying its mana cost.',
    'You may cast Dragon spells without paying their mana costs. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.cast-subtype-free';
    const r = sequence(
      literal('you may cast '),
      satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
      pattern(/ spells without paying their mana costs\.(?![\p{L}\p{N}])(?!\s*\S)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const { subtype } = r.value[1];
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', { start: pos, end: r.pos }, id),
        [{ kind: 'castOnceEachTurn', alternative: 'free', subtypes: [subtype], unlimited: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const STATIC_CAST_FROM_HAND_FREE = defineRule<IrStatic>({
  id: FREE_ID,
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 118.9 (Costs)',
    'CR 118.9a (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 107.3b (Numbers and Symbols)',
  ],
  examples: ['You may cast spells from your hand without paying their mana costs.'],
  rejects: [
    'You may cast spells from your hand without paying their mana costs',
    'You may cast spells from your graveyard without paying their mana costs.',
    'You may cast spells without paying their mana costs.',
    'You may cast creature spells from your hand without paying their mana costs.',
    'You may cast a spell from your hand without paying its mana cost.',
    'You may cast spells from your hand without paying their mana costs this turn.',
    'You may cast spells from your hand by paying life equal to their mana values rather than paying their mana costs.',
    'You may cast spells from your hand without paying their mana costs. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may cast spells from your hand without paying their mana costs\.(?![\p{L}\p{N}])(?!\s*\S)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        FREE_ID,
        subjectNoun('you', 'you', { start: pos, end: r.pos }, FREE_ID),
        [{ kind: 'castOnceEachTurn', alternative: 'free', from: ['hand'], unlimited: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});
