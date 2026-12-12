/**
 * Static ability rule of group E1 (From Cute to Brute, Dennick, Pious Apprentice): "Cards in graveyards can't be the targets of spells or abilities." (CR 115.1, 604.1). It is one whole
 * line, a static ability of the permanent that restricts targeting for every player.
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.graveyard-cards-cant-be-targeted`: "Cards in graveyards can't be the targets of spells or abilities." (CR 115.1: a spell or ability chooses its targets among the objects and players
 * the text allows; CR 604.1: a static ability of a permanent on the battlefield). Not read: only your graveyard or an opponent's ("Cards in your graveyard ..."), a kind of card, only spells
 * or only abilities, "Players", a duration, a condition, no period.
 */
export const STATIC_GRAVEYARD_CARDS_CANT_BE_TARGETED = defineRule<IrStatic>({
  id: 'static.graveyard-cards-cant-be-targeted',
  family: 'static',
  leading: ['cards'],
  cites: ['CR 115.1 (Targets)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Cards in graveyards can't be the targets of spells or abilities.",
    'Cards in graveyards can\u2019t be the targets of spells or abilities.',
    "cards in graveyards can't be the targets of spells or abilities.",
  ],
  rejects: [
    "Cards in graveyards can't be the targets of spells or abilities",
    "Cards in your graveyard can't be the targets of spells or abilities.",
    "Cards in graveyards can't be the targets of spells.",
    "Creature cards in graveyards can't be the targets of spells or abilities.",
    "Cards in graveyards can't be the targets of abilities.",
    "Cards in graveyards can't be the targets of spells or abilities your opponents control.",
    "Cards in graveyards can't be the targets of spells or abilities this turn.",
    "Cards in graveyards can't be the targets of spells or abilities as long as you control a Spirit.",
    'Cards in graveyards can be the targets of spells or abilities.',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/cards in graveyards can['\u2019]t be the targets of spells or abilities\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        'static.graveyard-cards-cant-be-targeted',
        subjectNoun('self', '~', r.value.span, 'static.graveyard-cards-cant-be-targeted'),
        [{ kind: 'graveyardCardsCantBeTargeted' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.attached-cant-be-targeted-by-opponents`: "Enchanted creature can't be the target of spells or abilities your opponents control." (Shielding Plax; CR 115.1, 303.4b, 604.1: while the
 * Aura is attached, the spells and abilities of the opponents of its controller can't target the creature). One whole line. Not read: another host or "equipped", only spells or only
 * abilities, "you" or "each opponent" instead of "your opponents", a duration or condition, no period.
 */
export const STATIC_ATTACHED_CANT_BE_TARGETED_BY_OPPONENTS = defineRule<IrStatic>({
  id: 'static.attached-cant-be-targeted-by-opponents',
  family: 'static',
  leading: ['enchanted', 'equipped'],
  cites: ['CR 115.1 (Targets)', 'CR 303.4b (Auras)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Enchanted creature can't be the target of spells or abilities your opponents control.",
    'Enchanted creature can\u2019t be the target of spells or abilities your opponents control.',
    "Equipped creature can't be the target of spells or abilities your opponents control.",
  ],
  rejects: [
    "Enchanted creature can't be the target of spells or abilities your opponents control",
    "Enchanted creature can't be the target of spells your opponents control.",
    "Enchanted creature can't be the target of abilities your opponents control.",
    "Enchanted creature can't be the target of spells or abilities.",
    "Enchanted creature can't be the target of spells or abilities you control.",
    "Enchanted land can't be the target of spells or abilities your opponents control.",
    "Enchanted creature can't be the target of spells or abilities your opponents control this turn.",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /(?:enchanted|equipped) creature can['\u2019]t be the target of spells or abilities your opponents control\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.attached-cant-be-targeted-by-opponents';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('self', '~', r.value.span, id),
        [{ kind: 'attachedCantBeTargetedByOpponents' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const GRAVEYARD_UNTARGETABLE_STATIC_RULES = [
  STATIC_GRAVEYARD_CARDS_CANT_BE_TARGETED,
  STATIC_ATTACHED_CANT_BE_TARGETED_BY_OPPONENTS,
];
