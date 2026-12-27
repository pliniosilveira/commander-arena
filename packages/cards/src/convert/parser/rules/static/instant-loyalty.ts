/**
 * Static ability rule of the Commodore Guff deck (Teferi, Temporal Archmage's emblem): "You may activate loyalty abilities of planeswalkers you control on any player's turn any
 * time you could cast an instant." The permanent form of the effect rule `effect.activate-loyalty-at-instant-speed` (Jace's Machinations), which needs a duration.
 */
import { PLANESWALKER_TYPES } from '@commander-arena/engine';
import { fail, pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const ID = 'static.activate-loyalty-at-instant-speed';

/**
 * `static.activate-loyalty-at-instant-speed`: "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant." (CR 606.3,
 * 604.1, 114.4): the controller of the object with the ability may activate the loyalty abilities of their planeswalkers (of the one planeswalker type it names, when it names one)
 * whenever they have priority, still once a turn for each permanent. The engine's `instantSpeedLoyalty`. Not read: a duration (the effect rule's), another controller, a missing
 * part of the timing, a word that is not a planeswalker type, more words after it.
 */
export const STATIC_ACTIVATE_LOYALTY_AT_INSTANT_SPEED = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['you'],
  cites: ['CR 606.3 (Loyalty Abilities)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant.",
    'You may activate loyalty abilities of Jace planeswalkers you control on any player’s turn any time you could cast an instant.',
    "You may activate loyalty abilities of ~ on any player's turn any time you could cast an instant.",
  ],
  rejects: [
    "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant",
    "Until end of turn, you may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant.",
    "You may activate loyalty abilities of planeswalkers your opponents control on any player's turn any time you could cast an instant.",
    'You may activate loyalty abilities of planeswalkers you control any time you could cast an instant.',
    "You may activate loyalty abilities of Grizzly planeswalkers you control on any player's turn any time you could cast an instant.",
    "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may activate loyalty abilities of (?:(~)|(?:(\p{Lu}[\p{L}'-]*) )?planeswalkers you control) on any player['’]s turn any time you could cast an instant\.(?!\s*\S)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    // "loyalty abilities of ~" (Teferi, Master of Time): the planeswalker with the ability alone.
    const self = r.value[1] !== undefined;
    const subtype = r.value[2];
    if (subtype !== undefined && !PLANESWALKER_TYPES.includes(subtype)) return fail(ctx, pos);
    return {
      ok: true,
      value: staticOf(
        ID,
        subjectNoun('you', 'you', { start: pos, end: pos + 'you'.length }, ID),
        [
          {
            kind: 'instantSpeedLoyalty',
            ...(self ? { self } : {}),
            ...(subtype === undefined ? {} : { subtype }),
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

const EQUIP_ID = 'static.activate-equip-at-instant-speed';

/**
 * `static.activate-equip-at-instant-speed`: "You may activate equip abilities any time you could cast an instant." (Leonin Shikari; CR 702.6a, 602.5d, 307.5): the controller
 * of the object may activate equip abilities whenever they have priority. The engine's `instantSpeedEquip`. Not read: a duration, another player, other abilities, a missing
 * period or more words after it.
 */
export const STATIC_ACTIVATE_EQUIP_AT_INSTANT_SPEED = defineRule<IrStatic>({
  id: EQUIP_ID,
  family: 'static',
  leading: ['you', 'during'],
  cites: [
    'CR 702.6a (Equip)',
    'CR 602.5d (Activating Activated Abilities)',
    'CR 307.5 (Sorceries)',
  ],
  examples: [
    'You may activate equip abilities any time you could cast an instant.',
    'During your turn, you may activate equip abilities any time you could cast an instant.',
  ],
  rejects: [
    'You may activate equip abilities any time you could cast an instant',
    'Until end of turn, you may activate equip abilities any time you could cast an instant.',
    'You may activate equip abilities any time you could cast a sorcery.',
    'You may activate loyalty abilities any time you could cast an instant.',
    'Your opponents may activate equip abilities any time they could cast an instant.',
    'You may activate equip abilities any time you could cast an instant. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /(during your turn, )?you may activate equip abilities any time you could cast an instant\.(?!\s*\S)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const yourTurn = ctx.text.slice(pos).toLowerCase().startsWith('during ');
    const span = { start: pos, end: pos + 'you'.length };
    return {
      ok: true,
      value: staticOf(
        EQUIP_ID,
        subjectNoun('you', 'you', span, EQUIP_ID),
        [yourTurn ? { kind: 'instantSpeedEquip', yourTurn } : { kind: 'instantSpeedEquip' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

const FREE_EQUIP_ID = 'static.first-equip-free';

/**
 * `static.first-equip-free`: "You may pay {0} rather than pay the equip cost of the first equip ability you activate during each of your turns." (Forge Anew; CR 702.6a,
 * 118.9), and "... the first equip ability you activate each turn." (Bruenor Battlehammer). Not read: another cost, every equip ability, "during each turn".
 */
export const STATIC_FIRST_EQUIP_FREE = defineRule<IrStatic>({
  id: FREE_EQUIP_ID,
  family: 'static',
  leading: ['you'],
  cites: ['CR 702.6a (Equip)', 'CR 118.9 (Costs)'],
  examples: [
    'You may pay {0} rather than pay the equip cost of the first equip ability you activate during each of your turns.',
    'You may pay {0} rather than pay the equip cost of the first equip ability you activate each turn.',
  ],
  rejects: [
    'You may pay {0} rather than pay the equip cost of the first equip ability you activate during each turn.',
    'You may pay {1} rather than pay the equip cost of the first equip ability you activate during each of your turns.',
    'You may pay {0} rather than pay equip costs.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may pay \{0\} rather than pay the equip cost of the first equip ability you activate (during each of your turns|each turn)\.(?!\s*\S)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: pos + 'you'.length };
    return {
      ok: true,
      value: staticOf(
        FREE_EQUIP_ID,
        subjectNoun('you', 'you', span, FREE_EQUIP_ID),
        [
          {
            kind: 'firstEquipCostReplacement',
            ...((r.value[1] ?? '').toLowerCase() === 'each turn'
              ? { everyTurn: true as const }
              : {}),
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const INSTANT_LOYALTY_STATIC_RULES = [
  STATIC_ACTIVATE_LOYALTY_AT_INSTANT_SPEED,
  STATIC_ACTIVATE_EQUIP_AT_INSTANT_SPEED,
  STATIC_FIRST_EQUIP_FREE,
].map(quietly);
