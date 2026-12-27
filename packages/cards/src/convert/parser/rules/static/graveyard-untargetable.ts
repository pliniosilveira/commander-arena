/**
 * Static ability rule of group E1 (From Cute to Brute, Dennick, Pious Apprentice): "Cards in graveyards can't be the targets of spells or abilities." (CR 115.1, 604.1). It is one whole
 * line, a static ability of the permanent that restricts targeting for every player.
 */
import { fail, pattern } from '../../combinators';
import type { IrSourceQuality, IrStatic, IrStaticEffect } from '../../ir/types';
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

const COLOR_WORD = '(?:white|blue|black|red|green)';
const QUALITY = `(?:non${COLOR_WORD}|${COLOR_WORD}(?: or ${COLOR_WORD})*)`;
const OPPONENTS = ' your opponents control';

/** "nongreen" is the colors it excludes, "black or red" the colors it needs (CR 105.2). */
function qualityOf(words: string): IrSourceQuality {
  const lower = words.toLowerCase();
  return lower.startsWith('non')
    ? { notColors: [lower.slice(3)] }
    : { colors: lower.split(' or ') };
}

/**
 * `static.cant-be-targeted-by-sources`: "~ can't be the target of nongreen spells or abilities from nongreen sources." (Gaea's Revenge; CR 115.1, 105.2, 604.1: the spells and abilities
 * whose source has the color, or lacks it). Also "white spells or abilities from white sources", "... spells your opponents control or abilities from ... sources your opponents control"
 * (Thrun), "black or red spells your opponents control", "blue or black spells", "abilities your opponents control" and "abilities from artifact sources your opponents control". One
 * whole line. Not read: another subject, Aura or Wall spells, "unless", a duration or condition, two different qualities for spells and abilities, no period.
 */
export const STATIC_CANT_BE_TARGETED_BY_SOURCES = defineRule<IrStatic>({
  id: 'static.cant-be-targeted-by-sources',
  family: 'static',
  leading: ['~'],
  cites: ['CR 115.1 (Targets)', 'CR 105.2 (Colors)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "~ can't be the target of white spells or abilities from white sources.",
    "~ can't be the target of nongreen spells or abilities from nongreen sources.",
    "~ can't be the target of nongreen spells your opponents control or abilities from nongreen sources your opponents control.",
    "~ can't be the target of black or red spells your opponents control.",
    "~ can't be the target of blue or black spells.",
    "~ can't be the target of abilities your opponents control.",
    "~ can't be the target of abilities from artifact sources your opponents control.",
    '~ can\u2019t be the target of red spells or abilities from red sources.',
  ],
  rejects: [
    "~ can't be the target of white spells or abilities from white sources",
    "~ can't be the target of white spells or abilities from blue sources.",
    "~ can't be the target of nongreen spells or abilities from green sources.",
    "~ can't be the target of white spells your opponents control or abilities from white sources.",
    "~ can't be the target of spells or abilities.",
    "~ can't be the target of Aura spells.",
    "~ can't be the target of spells that can target only Walls or of abilities that can target only Walls.",
    "~ can't be the target of spells unless it attacked or blocked this turn.",
    "~ can't be the target of abilities.",
    "~ can't be the target of abilities from red sources your opponents control.",
    "~ can't be the target of white spells or abilities from white sources this turn.",
    "Enchanted creature can't be the target of white spells or abilities from white sources.",
  ],
  parse: (ctx, pos) => {
    const lead = pattern(/~ can['\u2019]t be the target of /iu)(ctx, pos);
    if (!lead.ok) return fail(ctx, pos);
    const forms: readonly {
      readonly re: RegExp;
      readonly read: (m: RegExpExecArray) => IrStaticEffect | null;
    }[] = [
      {
        re: new RegExp(`(${QUALITY}) spells or abilities from (${QUALITY}) sources\\.`, 'iuy'),
        read: (m) =>
          (m[1] ?? '').toLowerCase() === (m[2] ?? '').toLowerCase()
            ? {
                kind: 'cantBeTargetedBySources',
                spells: qualityOf(m[1] ?? ''),
                abilities: qualityOf(m[1] ?? ''),
              }
            : null,
      },
      {
        re: new RegExp(
          `(${QUALITY}) spells${OPPONENTS} or abilities from (${QUALITY}) sources${OPPONENTS}\\.`,
          'iuy',
        ),
        read: (m) =>
          (m[1] ?? '').toLowerCase() === (m[2] ?? '').toLowerCase()
            ? {
                kind: 'cantBeTargetedBySources',
                spells: qualityOf(m[1] ?? ''),
                abilities: qualityOf(m[1] ?? ''),
                opponentsOnly: true,
              }
            : null,
      },
      {
        re: new RegExp(`(${QUALITY}) spells(${OPPONENTS})?\\.`, 'iuy'),
        read: (m) => ({
          kind: 'cantBeTargetedBySources',
          spells: qualityOf(m[1] ?? ''),
          ...(m[2] === undefined ? {} : { opponentsOnly: true as const }),
        }),
      },
      {
        re: new RegExp(`abilities${OPPONENTS}\\.`, 'iuy'),
        read: () => ({ kind: 'cantBeTargetedBySources', abilities: {}, opponentsOnly: true }),
      },
      {
        re: new RegExp(`abilities from artifact sources${OPPONENTS}\\.`, 'iuy'),
        read: () => ({
          kind: 'cantBeTargetedBySources',
          abilities: { types: ['artifact'] },
          opponentsOnly: true,
        }),
      },
    ];
    const rest = ctx.text.slice(lead.pos);
    for (const form of forms) {
      form.re.lastIndex = 0;
      const m = form.re.exec(rest);
      if (m === null || m.index !== 0) continue;
      const effect = form.read(m);
      if (effect === null) continue;
      const end = lead.pos + m[0].length;
      const id = 'static.cant-be-targeted-by-sources';
      return {
        ok: true,
        value: staticOf(
          id,
          subjectNoun('self', '~', { start: pos, end: pos + 1 }, id),
          [effect],
          pos,
          end,
        ),
        pos: end,
      };
    }
    return fail(ctx, pos);
  },
});

/**
 * `static.cant-activate-typed-abilities`: "Activated abilities of artifacts can't be activated." (Null Rod, Stony Silence, Cursed Totem; CR 602.5, 605.1a, 109.2, 604.1): no activated
 * ability of a permanent of that card type, mana abilities included. "... of creatures your opponents control ..." (Linvala, Keeper of Silence) stops only the permanents the opponents control.
 * Artifacts and creatures. Not read: another type, "unless they're mana abilities" (another rule), a name, a duration or condition, no period.
 */
export const STATIC_CANT_ACTIVATE_TYPED_ABILITIES = defineRule<IrStatic>({
  id: 'static.cant-activate-typed-abilities',
  family: 'static',
  leading: ['activated'],
  cites: [
    'CR 602.5 (Activating Activated Abilities)',
    'CR 605.1a (Mana Abilities)',
    'CR 109.2 (Objects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Activated abilities of artifacts can't be activated.",
    "Activated abilities of creatures can't be activated.",
    "Activated abilities of creatures your opponents control can't be activated.",
    "Activated abilities of artifacts your opponents control can't be activated.",
    'Activated abilities of artifacts can\u2019t be activated.',
  ],
  rejects: [
    "Activated abilities of artifacts can't be activated",
    "Activated abilities of lands can't be activated.",
    "Activated abilities of artifacts and creatures can't be activated.",
    "Activated abilities of artifacts can't be activated unless they're mana abilities.",
    "Activated abilities of artifacts you control can't be activated.",
    "Activated abilities of sources with the chosen name can't be activated.",
    "Activated abilities of artifacts can't be activated this turn.",
    "Activated abilities of artifacts can't be activated and you draw a card.",
    "Triggered abilities of artifacts can't be activated.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /activated abilities of (artifacts|creatures)( your opponents control)? can['\u2019]t be activated\./iuy,
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const id = 'static.cant-activate-typed-abilities';
    const type = (r.value[1] ?? '').toLowerCase();
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('self', '~', { start: pos, end: pos + 1 }, id),
        [
          {
            kind: 'cantActivateTypedAbilities',
            types: [type.slice(0, -1)],
            ...(r.value[2] === undefined ? {} : { opponentsOnly: true as const }),
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.opposing-creatures-lose-hexproof-and-ward`: "Creatures your opponents control can be the targets of spells and abilities as though they didn't have hexproof. Ward abilities of
 * those creatures don't trigger." (Nowhere to Run; CR 702.11e, 702.21a, 604.1). One whole line, both sentences. Not read: one of the two alone, another group, "spells and abilities you
 * control", permanents, a duration or condition, no period.
 */
export const STATIC_OPPOSING_CREATURES_LOSE_HEXPROOF_AND_WARD = defineRule<IrStatic>({
  id: 'static.opposing-creatures-lose-hexproof-and-ward',
  family: 'static',
  leading: ['creatures'],
  cites: ['CR 702.11e (Hexproof)', 'CR 702.21a (Ward)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Creatures your opponents control can be the targets of spells and abilities as though they didn't have hexproof. Ward abilities of those creatures don't trigger.",
    'Creatures your opponents control can be the targets of spells and abilities as though they didn\u2019t have hexproof. Ward abilities of those creatures don\u2019t trigger.',
  ],
  rejects: [
    "Creatures your opponents control can be the targets of spells and abilities as though they didn't have hexproof.",
    "Creatures your opponents control can be the targets of spells and abilities you control as though they didn't have hexproof. Ward abilities of those creatures don't trigger.",
    "Permanents your opponents control can be the targets of spells and abilities as though they didn't have hexproof. Ward abilities of those permanents don't trigger.",
    "Creatures you control can be the targets of spells and abilities as though they didn't have hexproof. Ward abilities of those creatures don't trigger.",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /creatures your opponents control can be the targets of spells and abilities as though they didn['\u2019]t have hexproof\. ward abilities of those creatures don['\u2019]t trigger\./iuy,
      ),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const id = 'static.opposing-creatures-lose-hexproof-and-ward';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('self', '~', r.value.span, id),
        [{ kind: 'opposingCreaturesLoseHexproofAndWard' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const GRAVEYARD_UNTARGETABLE_STATIC_RULES = [
  STATIC_OPPOSING_CREATURES_LOSE_HEXPROOF_AND_WARD,
  STATIC_GRAVEYARD_CARDS_CANT_BE_TARGETED,
  STATIC_ATTACHED_CANT_BE_TARGETED_BY_OPPONENTS,
  STATIC_CANT_BE_TARGETED_BY_SOURCES,
  STATIC_CANT_ACTIVATE_TYPED_ABILITIES,
];
