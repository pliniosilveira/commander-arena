/**
 * Static ability rules of three world-rule lines (Everlasting Torment): "Players can't gain life." (CR 119.7, 604.1), "Damage can't be prevented." (CR 615.12)
 * and "All damage is dealt as though its source had wither." (CR 702.80a, 120.3d). Each is a line of its own: the permanent changes a rule of the game, whoever
 * controls it. The subject is a noun the lowering ignores for the two damage lines (there is no player or permanent it is said of).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/** The subject of the damage lines: "damage", said of no player (the noun is read only for its span). */
function damageNoun(span: { readonly start: number; readonly end: number }, rule: string): IrNoun {
  return {
    kind: 'noun',
    det: 'each',
    filter: { raw: 'damage' },
    upTo: false,
    plural: false,
    other: false,
    span,
    rule,
  };
}

/**
 * `static.players-cant-gain-life`: "Players can't gain life." (CR 119.7: while the permanent has the ability, no player can gain life, by any means: an effect,
 * lifelink, an exchange that would raise the life total; CR 604.1). Not read: "You", "Each opponent" and "Your opponents" (another rule), "lose life", a duration or
 * a condition, and more words after it.
 */
export const STATIC_PLAYERS_CANT_GAIN_LIFE = defineRule<IrStatic>({
  id: 'static.players-cant-gain-life',
  family: 'static',
  leading: ['players'],
  cites: ['CR 119.7 (Life)', 'CR 604.1 (Handling Static Abilities)', 'CR 101.2 (Golden Rules)'],
  examples: ["Players can't gain life.", 'Players can’t gain life.'],
  rejects: [
    "Players can't gain life",
    "Each player can't gain life.",
    "Players can't lose life.",
    "Players can't gain life until end of turn.",
    "Players can't gain life as long as you control a Dragon.",
    "Players can't gain life and you draw a card.",
    "Players can't gain or lose life.",
    "Target player can't gain life.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('players')),
      pattern(/ can['’]t gain life/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who] = r.value;
    return {
      ok: true,
      value: staticOf(
        'static.players-cant-gain-life',
        {
          ...subjectNoun('you', 'players', who.span, 'static.players-cant-gain-life'),
          det: 'eachPlayer',
          plural: true,
        },
        [{ kind: 'cantGainLife', who: 'players' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/** `static.damage-cant-be-prevented`: "Damage can't be prevented." or "Combat damage can't be prevented." (CR 615.12, 604.1). Not read: a source or a recipient, "this turn", a condition. */
export const STATIC_DAMAGE_CANT_BE_PREVENTED = defineRule<IrStatic>({
  id: 'static.damage-cant-be-prevented',
  family: 'static',
  leading: ['damage', 'combat'],
  cites: ['CR 615.12 (Prevention Effects)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Damage can't be prevented.",
    'Damage can’t be prevented.',
    "Combat damage can't be prevented.",
  ],
  rejects: [
    "Damage can't be prevented",
    "Noncombat damage can't be prevented.",
    "Damage can't be prevented this turn.",
    "Damage that would be dealt to you can't be prevented.",
    "Damage can't be prevented as long as you control a Dragon.",
    "Damage can't be prevented and you draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/(?:combat )?damage can['’]t be prevented/iu)),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [read] = r.value;
    const combatOnly = /^combat/iu.test(read.value[0]);
    const id = 'static.damage-cant-be-prevented';
    return {
      ok: true,
      value: staticOf(
        id,
        damageNoun(read.span, id),
        [{ kind: 'damageCantBePrevented', ...(combatOnly ? { combatOnly: true as const } : {}) }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.combat-damage-by-your-creatures-cant-be-prevented`: "Combat damage that would be dealt by creatures you control can't be prevented." (Questing Beast; CR 615.12,
 * 604.1): the engine's `damageCantBePrevented` of the creatures of the controller. Not read: another source, noncombat damage, "this turn", a condition, no period.
 */
export const STATIC_YOUR_CREATURES_DAMAGE_CANT_BE_PREVENTED = defineRule<IrStatic>({
  id: 'static.combat-damage-by-your-creatures-cant-be-prevented',
  family: 'static',
  leading: ['combat'],
  cites: ['CR 615.12 (Prevention Effects)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Combat damage that would be dealt by creatures you control can't be prevented.",
    'Combat damage that would be dealt by creatures you control can’t be prevented.',
  ],
  rejects: [
    "Combat damage that would be dealt by creatures you control can't be prevented",
    "Damage that would be dealt by creatures you control can't be prevented.",
    "Combat damage that would be dealt by creatures your opponents control can't be prevented.",
    "Combat damage that would be dealt by creatures you control can't be prevented this turn.",
    "Combat damage that would be dealt to creatures you control can't be prevented.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(
        pattern(
          /combat damage that would be dealt by creatures you control can['’]t be prevented/iu,
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [read] = r.value;
    const id = 'static.combat-damage-by-your-creatures-cant-be-prevented';
    return {
      ok: true,
      value: staticOf(
        id,
        damageNoun(read.span, id),
        [{ kind: 'damageCantBePrevented', combatOnly: true, ofYourCreatures: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/** `static.no-creature-entry-from-graveyard-or-library`: "Creature cards in graveyards and libraries can't enter the battlefield." (Grafdigger's Cage; CR 101.2). Not read: one zone alone, other cards, a duration. */
export const STATIC_NO_CREATURE_ENTRY_FROM_YARD = defineRule<IrStatic>({
  id: 'static.no-creature-entry-from-graveyard-or-library',
  family: 'static',
  leading: ['creature'],
  cites: ['CR 101.2 (The Golden Rules)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ["Creature cards in graveyards and libraries can't enter the battlefield."],
  rejects: [
    "Creature cards in graveyards and libraries can't enter the battlefield",
    "Creature cards in graveyards can't enter the battlefield.",
    "Cards in graveyards and libraries can't enter the battlefield.",
    "Creature cards in graveyards and libraries can't enter the battlefield this turn.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(
        pattern(/creature cards in graveyards and libraries can['’]t enter the battlefield/iu),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [read] = r.value;
    const id = 'static.no-creature-entry-from-graveyard-or-library';
    return {
      ok: true,
      value: staticOf(
        id,
        damageNoun(read.span, id),
        [{ kind: 'noCreatureEntryFromGraveyardOrLibrary' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/** `static.no-casting-from-graveyards-or-libraries`: "Players can't cast spells from graveyards or libraries." (Grafdigger's Cage; CR 101.2, 601.3). Not read: one zone alone, opponents only, a duration. */
export const STATIC_NO_CAST_FROM_YARD = defineRule<IrStatic>({
  id: 'static.no-casting-from-graveyards-or-libraries',
  family: 'static',
  leading: ['players'],
  cites: ['CR 101.2 (The Golden Rules)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ["Players can't cast spells from graveyards or libraries."],
  rejects: [
    "Players can't cast spells from graveyards or libraries",
    "Players can't cast spells from graveyards.",
    "Your opponents can't cast spells from graveyards or libraries.",
    "Players can't cast spells from anywhere other than their hands.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/players can['’]t cast spells from graveyards or libraries/iu)),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [read] = r.value;
    const id = 'static.no-casting-from-graveyards-or-libraries';
    return {
      ok: true,
      value: staticOf(
        id,
        damageNoun(read.span, id),
        [{ kind: 'noCastFromGraveyardOrLibrary' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/** `static.everything-is-colorless`: "All cards that aren't on the battlefield, spells, and permanents are colorless." (Mycosynth Lattice; CR 105.2, 613.1e). */
export const STATIC_EVERYTHING_IS_COLORLESS = defineRule<IrStatic>({
  id: 'static.everything-is-colorless',
  family: 'static',
  leading: ['all'],
  cites: ['CR 105.2 (Colors)', 'CR 613.1e (Interaction of Continuous Effects)'],
  examples: ["All cards that aren't on the battlefield, spells, and permanents are colorless."],
  rejects: [
    "All cards that aren't on the battlefield, spells, and permanents are colorless",
    "All cards that aren't on the battlefield are colorless.",
    'All permanents are colorless.',
    "All cards that aren't on the battlefield, spells, and permanents are blue.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(
        pattern(
          /all cards that aren['’]t on the battlefield, spells, and permanents are colorless/iu,
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [read] = r.value;
    const id = 'static.everything-is-colorless';
    return {
      ok: true,
      value: staticOf(
        id,
        damageNoun(read.span, id),
        [{ kind: 'everythingIsColorless' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/** `static.all-damage-as-though-wither`: "All damage is dealt as though its source had wither." (CR 702.80a, 120.3d, 604.1). */
export const STATIC_ALL_DAMAGE_AS_THOUGH_WITHER = defineRule<IrStatic>({
  id: 'static.all-damage-as-though-wither',
  family: 'static',
  leading: ['all'],
  cites: ['CR 702.80a (Wither)', 'CR 120.3 (Damage)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ['All damage is dealt as though its source had wither.'],
  rejects: [
    'All damage is dealt as though its source had wither',
    'All damage is dealt as though its source had infect.',
    'All combat damage is dealt as though its source had wither.',
    'All damage is dealt as though its source had wither until end of turn.',
    'All damage is dealt as though its source had wither and you draw a card.',
    'Damage is dealt as though its source had wither.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/all damage is dealt as though its source had wither/iu)),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [read] = r.value;
    const id = 'static.all-damage-as-though-wither';
    return {
      ok: true,
      value: staticOf(
        id,
        damageNoun(read.span, id),
        [{ kind: 'damageAsThoughWither' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.opponent-search-top-only`: "If an opponent would search a library, that player searches the top four cards of that library instead." (Aven Mindcensor, CR 701.23, 614.1a,
 * 604.1: the opponents of the controller look only at the top cards of a library they search). A line of its own. Not read: another player, "a player", another number word of
 * zero or one, the cards of your own library, a duration or a condition, and more words after it.
 */
export const STATIC_OPPONENT_SEARCH_TOP_ONLY = defineRule<IrStatic>({
  id: 'static.opponent-search-top-only',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 701.23 (Search)',
    'CR 614.1a (Replacement Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If an opponent would search a library, that player searches the top four cards of that library instead.',
    'if an opponent would search a library, that player searches the top three cards of that library instead.',
  ],
  rejects: [
    'If an opponent would search a library, that player searches the top four cards of that library instead',
    'If a player would search a library, that player searches the top four cards of that library instead.',
    'If an opponent would search a library, that player searches the top one cards of that library instead.',
    'If an opponent would search a library, that player searches the top four cards of their library instead.',
    'If an opponent would search a library, that player searches the top four cards of that library instead until end of turn.',
    'If an opponent would search a library, that player searches the top four cards of that library instead and you draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/if an opponent would search a library, that player searches the top /iu)),
      satisfy(quantity, (n) => n >= 2),
      pattern(/ cards of that library instead\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [read, count] = r.value;
    const id = 'static.opponent-search-top-only';
    return {
      ok: true,
      value: staticOf(
        id,
        damageNoun(read.span, id),
        [{ kind: 'opponentSearchTopOnly', count }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.activated-abilities-of-chosen-name`: "Activated abilities of sources with the chosen name can't be activated." (Phyrexian Revoker; CR 602.5, 605.1a, 607.2d, 604.1): no
 * activated ability of an object with the name this permanent chose as it entered, mana abilities included. The engine's `cantActivateChosenName`; the card must also choose a name as it
 * enters (`asEntersChoose` of `cardName`, which `validateCard` checks). Not read: "unless they're mana abilities" (Pithing Needle, another rule), a name the text gives, a duration or a
 * condition, and more words after it.
 */
export const STATIC_ACTIVATED_ABILITIES_OF_CHOSEN_NAME = defineRule<IrStatic>({
  id: 'static.activated-abilities-of-chosen-name',
  family: 'static',
  leading: ['activated'],
  cites: [
    'CR 602.5 (Activating Activated Abilities)',
    'CR 605.1a (Mana Abilities)',
    'CR 607.2d (Linked Abilities)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Activated abilities of sources with the chosen name can't be activated.",
    'Activated abilities of sources with the chosen name can’t be activated.',
  ],
  rejects: [
    "Activated abilities of sources with the chosen name can't be activated",
    "Activated abilities of sources with the chosen name can't be activated unless they're mana abilities.",
    "Activated abilities of sources with the chosen name can't be activated this turn.",
    "Activated abilities of sources with the chosen name can't be activated and you draw a card.",
    "Activated abilities of sources named Sol Ring can't be activated.",
    "Activated abilities of creatures with the chosen name can't be activated.",
    "Triggered abilities of sources with the chosen name can't be activated.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/activated abilities of sources with the chosen name/iu)),
      pattern(/ can['’]t be activated/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [read] = r.value;
    const id = 'static.activated-abilities-of-chosen-name';
    return {
      ok: true,
      value: staticOf(
        id,
        damageNoun(read.span, id),
        [{ kind: 'cantActivateChosenName' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.players-cant-activate-loyalty-abilities`: "Players can't activate planeswalkers' loyalty abilities." (The Immortal Sun; CR 606.1, 101.2, 604.1): no player activates a
 * loyalty ability of a planeswalker, whoever controls the permanent. The engine's `cantActivateLoyaltyAbilities`. Not read: "You", "Your opponents" or "Each player" as the subject, other
 * abilities, a duration or a condition, and more words after it.
 */
export const STATIC_PLAYERS_CANT_ACTIVATE_LOYALTY = defineRule<IrStatic>({
  id: 'static.players-cant-activate-loyalty-abilities',
  family: 'static',
  leading: ['players'],
  cites: [
    'CR 606.1 (Loyalty Abilities)',
    'CR 101.2 (Golden Rules)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Players can't activate planeswalkers' loyalty abilities.",
    'Players can’t activate planeswalkers’ loyalty abilities.',
  ],
  rejects: [
    "Players can't activate planeswalkers' loyalty abilities",
    "Your opponents can't activate planeswalkers' loyalty abilities.",
    "Players can't activate planeswalkers' abilities.",
    "Players can't activate creatures' loyalty abilities.",
    "Players can't activate planeswalkers' loyalty abilities this turn.",
    "Players can't activate planeswalkers' loyalty abilities and you draw a card.",
    "Players can't activate planeswalkers' loyalty abilities unless they're mana abilities.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('players')),
      pattern(/ can['’]t activate planeswalkers['’] loyalty abilities/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who] = r.value;
    const id = 'static.players-cant-activate-loyalty-abilities';
    return {
      ok: true,
      value: staticOf(
        id,
        {
          ...subjectNoun('you', 'players', who.span, id),
          det: 'eachPlayer',
          plural: true,
        },
        [{ kind: 'cantActivateLoyaltyAbilities' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.loyalty-cost-increase`: "Planeswalkers' loyalty abilities you activate cost an additional [+1] to activate." (Carth the Lion; CR 606.4, 606.5, 606.6, 601.2f, 602.2b): each loyalty
 * ability of a planeswalker the controller of the permanent activates costs an additional [+N], combined with its loyalty symbol into one cost. The engine's `loyaltyCostIncrease`. Not read: a
 * [−N] increase, another subject ("your opponents activate", "of planeswalkers you control"), "{1} more", a condition, and more words after it.
 */
export const STATIC_LOYALTY_COST_INCREASE = defineRule<IrStatic>({
  id: 'static.loyalty-cost-increase',
  family: 'static',
  leading: ['planeswalkers’', "planeswalkers'"],
  cites: [
    'CR 606.4 (Loyalty Abilities)',
    'CR 606.5 (Loyalty Abilities)',
    'CR 606.6 (Loyalty Abilities)',
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
  ],
  examples: [
    "Planeswalkers' loyalty abilities you activate cost an additional [+1] to activate.",
    'Planeswalkers’ loyalty abilities you activate cost an additional [+2] to activate.',
  ],
  rejects: [
    "Planeswalkers' loyalty abilities you activate cost an additional [+1] to activate",
    "Planeswalkers' loyalty abilities you activate cost an additional [−1] to activate.",
    "Planeswalkers' loyalty abilities your opponents activate cost an additional [+1] to activate.",
    "Planeswalkers' loyalty abilities you activate cost {1} more to activate.",
    "Planeswalkers' loyalty abilities you activate cost an additional [+1] to activate during your turn.",
    "Planeswalkers' abilities you activate cost an additional [+1] to activate.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/planeswalkers['’]/iu)),
      pattern(
        / loyalty abilities you activate cost an additional \[\+(\d+)\] to activate\.(?!\s*\S)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who, words] = r.value;
    const amount = Number(words[1]);
    if (!Number.isSafeInteger(amount) || amount < 1) return { ok: false };
    const id = 'static.loyalty-cost-increase';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'planeswalkers', who.span, id),
        [{ kind: 'loyaltyCostIncrease', amount }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.zero-loyalty-kept`: "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty." (Sanctum Lurker; CR 704.5i, 101.2): the state-based action of CR 704.5i
 * skips the planeswalkers the controller of the permanent controls. The engine's `zeroLoyaltyKept`. Not read: another subject ("Planeswalkers", "Creatures you control"), "0 toughness", a
 * condition, and more words after it.
 */
export const STATIC_ZERO_LOYALTY_KEPT = defineRule<IrStatic>({
  id: 'static.zero-loyalty-kept',
  family: 'static',
  leading: ['planeswalkers'],
  cites: ['CR 704.5i (State-Based Actions)', 'CR 101.2 (Golden Rules)'],
  examples: [
    "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty.",
    'Planeswalkers you control aren’t put into their owners’ graveyards for having 0 loyalty.',
  ],
  rejects: [
    "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty",
    "Planeswalkers aren't put into their owners' graveyards for having 0 loyalty.",
    "Creatures you control aren't put into their owners' graveyards for having 0 toughness.",
    "Planeswalkers your opponents control aren't put into their owners' graveyards for having 0 loyalty.",
    "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty during your turn.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('planeswalkers you control')),
      pattern(/ aren['’]t put into their owners['’] graveyards for having 0 loyalty\.(?!\s*\S)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who] = r.value;
    const id = 'static.zero-loyalty-kept';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'planeswalkers you control', who.span, id),
        [{ kind: 'zeroLoyaltyKept' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.creatures-entering-dont-trigger`: "Creatures entering don't cause abilities to trigger." (Hushwing Gryff; "Creatures entering the battlefield ..." on older text, Torpor Orb;
 * CR 603.6a, 604.1): the engine's `entersDontTrigger`. Not read: another kind of permanent, "dying" or "leaving", a player or a controller, a duration or a condition, and more words.
 */
export const STATIC_CREATURES_ENTERING_DONT_TRIGGER = defineRule<IrStatic>({
  id: 'static.creatures-entering-dont-trigger',
  family: 'static',
  leading: ['creatures'],
  cites: ['CR 603.6a (Zone-Change Triggers)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Creatures entering don't cause abilities to trigger.",
    'Creatures entering the battlefield don’t cause abilities to trigger.',
  ],
  rejects: [
    "Creatures entering don't cause abilities to trigger",
    "Creatures dying don't cause abilities to trigger.",
    "Creatures entering or dying don't cause abilities to trigger.",
    "Artifacts entering don't cause abilities to trigger.",
    "Creatures your opponents control entering don't cause abilities to trigger.",
    "Creatures entering don't cause abilities of creatures to trigger.",
    "Creatures entering don't cause abilities to trigger until end of turn.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('creatures')),
      pattern(/ entering(?: the battlefield)? don['’]t cause abilities to trigger\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who] = r.value;
    const id = 'static.creatures-entering-dont-trigger';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'creatures', who.span, id),
        [{ kind: 'creaturesEnteringDontTrigger' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.permanents-entering-dont-trigger-opponents`: "Permanents entering don't cause abilities of permanents your opponents control to trigger." (Elesh Norn, Mother of
 * Machines; CR 603.6a, 604.1): the engine's `entersDontTrigger` of every permanent, for the abilities of the opponents' permanents only. Not read: another player, a kind of
 * permanent, abilities that are not of permanents, a duration or a condition.
 */
export const STATIC_PERMANENTS_ENTERING_DONT_TRIGGER_OPPONENTS = defineRule<IrStatic>({
  id: 'static.permanents-entering-dont-trigger-opponents',
  family: 'static',
  leading: ['permanents'],
  cites: ['CR 603.6a (Zone-Change Triggers)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Permanents entering don't cause abilities of permanents your opponents control to trigger.",
  ],
  rejects: [
    "Permanents entering don't cause abilities of permanents your opponents control to trigger",
    "Permanents entering don't cause abilities of permanents you control to trigger.",
    "Permanents entering don't cause abilities to trigger.",
    "Permanents dying don't cause abilities of permanents your opponents control to trigger.",
    "Creatures entering don't cause abilities of permanents your opponents control to trigger.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('permanents')),
      pattern(
        / entering don['’]t cause abilities of permanents your opponents control to trigger\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who] = r.value;
    const id = 'static.permanents-entering-dont-trigger-opponents';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'permanents', who.span, id),
        [{ kind: 'permanentsEnteringDontTriggerOpponents' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const WORLD_RULES_STATIC_RULES = [
  STATIC_CREATURES_ENTERING_DONT_TRIGGER,
  STATIC_PERMANENTS_ENTERING_DONT_TRIGGER_OPPONENTS,
  STATIC_OPPONENT_SEARCH_TOP_ONLY,
  STATIC_PLAYERS_CANT_GAIN_LIFE,
  STATIC_DAMAGE_CANT_BE_PREVENTED,
  STATIC_YOUR_CREATURES_DAMAGE_CANT_BE_PREVENTED,
  STATIC_NO_CREATURE_ENTRY_FROM_YARD,
  STATIC_NO_CAST_FROM_YARD,
  STATIC_EVERYTHING_IS_COLORLESS,
  STATIC_ALL_DAMAGE_AS_THOUGH_WITHER,
  STATIC_ACTIVATED_ABILITIES_OF_CHOSEN_NAME,
  STATIC_PLAYERS_CANT_ACTIVATE_LOYALTY,
  STATIC_LOYALTY_COST_INCREASE,
  STATIC_ZERO_LOYALTY_KEPT,
].map(quietly);
