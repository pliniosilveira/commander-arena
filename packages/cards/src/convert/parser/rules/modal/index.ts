/**
 * Modal rules (stage P19, D-105, D-114): the lead line of a modal spell or ability, read before the
 * bullets. "Choose one —", "Choose two —", "Choose one or both —" and "Choose one or more —" say how
 * many of the modes the controller chooses (CR 700.2); the commander wording widens "choose one" to both
 * modes (CR 903.3d is what "controls a commander" means). The bullets are not rules: each is read as a
 * spell of its own by the effect family, and a mode no rule reads leaves the whole card unread.
 *
 * "Choose three. You may choose the same mode more than once." (D-344, CR 700.2d) is read by `modal.choose-repeatable`.
 *
 * "Choose any number —" (CR 700.2b) is read as 0 to all of the modes; only a triggered ability may choose none, so a spell with it is refused by the lowering.
 *
 * Not read, because the engine does not run them (D-114): "Choose three —" on its own, "Choose X —", a choice made by another player (CR 700.2e), a mode with a cost before its
 * effect (CR 700.2h: Spree, and Escalate, whose keyword line has no rule here). Pawprint modes (CR 700.2i) are read by `modal.choose-pawprints`.
 */
import { literal, optional, pattern, sequence } from '../../combinators';
import type { IrCondition, IrModeChoice, IrModeHeader } from '../../ir/types';
import { defineRule, family } from '../registry';

/** The word before the dash: how many modes, as the engine's `ModeChoice` wants them. */
const CHOICES: ReadonlyMap<string, IrModeChoice> = new Map([
  ['one', { min: 1, max: 1 }],
  ['two', { min: 2, max: 2 }],
  // "both" are the two modes of a spell that has exactly two (CR 700.2).
  ['one or both', { min: 1, max: 2, exactly: 2 }],
  ['one or more', { min: 1, max: 'all' }],
  // D-524 (CR 700.2b): "choose up to one": no mode is allowed, which removes a triggered ability from the stack; only a triggered ability may say it (the lowering).
  ['up to one', { min: 0, max: 1 }],
  // CR 700.2, 700.2b: "choose any number": none, some or all of the modes; with none a triggered ability is removed from the stack (the lowering refuses a spell, which needs one).
  ['any number', { min: 0, max: 'all' }],
]);

/**
 * `modal.choose`: "Choose one —", "Choose two —", "Choose one or both —", "Choose one or more —" (CR 700.2:
 * a spell or ability is modal when it has two or more bulleted options and an instruction to choose a
 * number of them; CR 700.2a and 700.2b: the controller chooses as the spell is cast, the ability is
 * activated or the triggered ability is put on the stack; CR 700.2d: the same mode is not chosen twice).
 * The em dash (U+2014) ends the line and the bullets follow.
 */
export const MODAL_CHOOSE = defineRule<IrModeHeader>({
  id: 'modal.choose',
  family: 'modal',
  leading: ['choose'],
  cites: [
    'CR 700.2 (General)',
    'CR 700.2a (General)',
    'CR 700.2b (General)',
    'CR 700.2d (General)',
  ],
  examples: [
    'Choose one —',
    'Choose two —',
    'Choose one or both —',
    'Choose one or more —',
    'choose one —',
    // D-524: Dreamshackle Geist.
    'choose up to one —',
    // CR 700.2b: Rankle, Master of Pranks.
    'Choose any number —',
  ],
  rejects: [
    'Choose one',
    'Choose one -',
    'Choose three —',
    'Choose up to two —',
    'Choose any number',
    'Choose any number of —',
    'Choose X —',
    'Choose one at random —',
    'Choose a creature type —',
    'Choose one. If you control a commander as you cast ~, you may choose both instead.',
    'Choose one — ',
    'Choose one or both or more —',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/choose (one or both|one or more|up to one|any number|one|two) —$/i)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const choose = CHOICES.get((r.value[1] ?? '').toLowerCase());
    if (choose === undefined) return { ok: false };
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose,
      span: { start: pos, end: r.pos },
      rule: 'modal.choose',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-bare`: "Choose one" with no dash, the lead of a modal activated ability whose restriction follows it in the same line ("{4}, {T}: Choose one. Activate only as a sorcery.", issue 105,
 * Aetheric Amplifier; CR 700.2, 602.5). The restriction is read by the restriction rules; this reads only the words that say how many modes. Not read: the dash, another number, a longer line.
 */
export const MODAL_CHOOSE_BARE = defineRule<IrModeHeader>({
  id: 'modal.choose-bare',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2a (General)', 'CR 602.5 (Activating Activated Abilities)'],
  examples: ['Choose one', 'choose two', 'Choose one or both', 'Choose one or more'],
  rejects: [
    'Choose one —',
    'Choose three',
    'Choose one.',
    'Choose one at random',
    'Choose up to one',
    'Choose X',
    'Choose one or both or more',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/choose (one or both|one or more|one|two)(?=\. activate only |$)/i)(ctx, pos);
    if (!r.ok) return r;
    const choose = CHOICES.get((r.value[1] ?? '').toLowerCase());
    if (choose === undefined) return { ok: false };
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose,
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-bare',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-commander`: "Choose one. If you control a commander as you cast ~, you may choose both
 * instead." (CR 700.2, 903.3d). One mode is chosen, or both when the controller controls a commander as
 * the spell is cast (the engine's `maxIf`, read as the modes are chosen). It fits a spell with exactly two
 * modes, which is what "both" means; the card's own name or "this spell" is `~` after normalization.
 */
export const MODAL_CHOOSE_COMMANDER = defineRule<IrModeHeader>({
  id: 'modal.choose-commander',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2a (General)', 'CR 903.3d (Commander)'],
  examples: [
    'Choose one. If you control a commander as you cast ~, you may choose both instead.',
    'choose one. if you control a commander as you cast ~, you may choose both instead.',
  ],
  rejects: [
    'Choose one. If you control a commander as you cast ~, you may choose both instead',
    'Choose one. If you control two commanders as you cast ~, you may choose both instead.',
    'Choose one. If an opponent controls a commander as you cast ~, you may choose both instead.',
    'Choose one. If you control a commander as you cast ~, you may choose all instead.',
    'Choose two. If you control a commander as you cast ~, you may choose both instead.',
    'Choose one —',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('choose one. if '),
      family<IrCondition>('condition', { only: ['condition.control-commander'] }),
      literal(' as you cast ~, you may choose both instead.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1, exactly: 2, widen: r.value[1] },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-commander',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-commander-trigger`: "Choose one. If you control a commander, you may choose both instead." of a triggered ability (CR 700.2, 700.2b, 903.3d: the modes of a triggered
 * ability are chosen as it is put on the stack, and "you control a commander" is checked then). Same choice as `modal.choose-commander`, without "as you cast ~", which a triggered
 * ability has nothing to say; a spell or an activated ability does not use this wording, and the ability reading refuses it there. Exactly two modes (what "both" means).
 */
export const MODAL_CHOOSE_COMMANDER_TRIGGER = defineRule<IrModeHeader>({
  id: 'modal.choose-commander-trigger',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2b (General)', 'CR 903.3d (Commander)'],
  examples: [
    'Choose one. If you control a commander, you may choose both instead.',
    'choose one. if you control a commander, you may choose both instead.',
  ],
  rejects: [
    'Choose one. If you control a commander, you may choose both instead',
    'Choose one. If you control a commander as you cast ~, you may choose both instead.',
    'Choose one. If you control two commanders, you may choose both instead.',
    'Choose one. If an opponent controls a commander, you may choose both instead.',
    'Choose one. If you control a commander, you may choose all instead.',
    'Choose two. If you control a commander, you may choose both instead.',
    'Choose one —',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('choose one. if '),
      family<IrCondition>('condition', { only: ['condition.control-commander'] }),
      literal(', you may choose both instead.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1, exactly: 2, widen: r.value[1] },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-commander-trigger',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-widen`: "Choose one. If you control a Wizard as you cast ~, you may choose two instead." (D-297, CR 700.2, 700.2a: the controller
 * chooses the modes as the spell is cast; the engine's `maxIf` reads the condition then). One mode is chosen, or two while the condition holds, however
 * many modes the spell has (two or more): "both" is the wording of `modal.choose-commander`, which is two modes and the commander condition. The
 * condition is the one of `condition.control-a` ("you control a Wizard", "you control an artifact"); "two" is the only number read.
 */
export const MODAL_CHOOSE_WIDEN = defineRule<IrModeHeader>({
  id: 'modal.choose-widen',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2a (General)'],
  examples: [
    'Choose one. If you control a Wizard as you cast ~, you may choose two instead.',
    'choose one. if you control an artifact as you cast ~, you may choose two instead.',
    'Choose one. If you control a Dragon as you cast ~, you may choose two instead.',
  ],
  rejects: [
    'Choose one. If you control a Wizard as you cast ~, you may choose two instead',
    'Choose one. If you control a Wizard, you may choose two instead.',
    'Choose one. If you control a Wizard as you cast ~, you may choose both instead.',
    'Choose one. If you control a Wizard as you cast ~, you may choose three instead.',
    'Choose one. If you control a Wizard as you cast ~, you may choose all instead.',
    'Choose one. If an opponent controls a Wizard as you cast ~, you may choose two instead.',
    'Choose one. If you control two Wizards as you cast ~, you may choose two instead.',
    'Choose two. If you control a Wizard as you cast ~, you may choose two instead.',
    'Choose one —',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('choose one. if '),
      family<IrCondition>('condition', { only: ['condition.control-a'] }),
      literal(' as you cast ~, you may choose two instead.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1, widen: r.value[1], widenTo: 2 },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-widen',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-kicked`: "Choose one. If ~ was kicked, choose any number instead." (CR 700.2, 700.2a, 702.33d: the controller chooses the modes as the spell is cast, and the
 * kicker is paid as part of casting it; the engine's `maxIf` reads `kicked` then). One mode is chosen, or any of the modes while the spell is kicked; the engine always asks for at
 * least one (a spell is cast with a mode chosen), so choosing none is not offered. The card's own name or "this spell" is `~` after normalization.
 */
export const MODAL_CHOOSE_KICKED = defineRule<IrModeHeader>({
  id: 'modal.choose-kicked',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2a (General)', 'CR 702.33d (Kicker)'],
  examples: [
    'Choose one. If ~ was kicked, choose any number instead.',
    'choose one. if ~ was kicked, choose any number instead.',
  ],
  rejects: [
    'Choose one. If ~ was kicked, choose any number instead',
    'Choose one. If ~ was kicked, choose both instead.',
    'Choose one. If ~ was kicked, choose two instead.',
    'Choose one. If ~ was kicked with its first kicker, choose any number instead.',
    'Choose one. If it was kicked, choose any number of them instead.',
    'Choose two. If ~ was kicked, choose any number instead.',
    'Choose one. If ~ was not kicked, choose any number instead.',
    'Choose one. If you control a commander as you cast ~, choose any number instead.',
    'Choose one —',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('choose one. if '),
      family<IrCondition>('condition', { only: ['condition.kicked'] }),
      literal(', choose any number instead.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1, widen: r.value[1] },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-kicked',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-more-instead`: "Choose one. If there are eight or more permanent cards in your graveyard as you cast ~, choose one or more instead." (Wail of the Forgotten, Descend 8:
 * CR 700.2, 700.2a, 601.2b: the controller chooses the modes as the spell is cast, and the count is read then; the engine's `maxIf` reads the condition as the modes are chosen). One mode is
 * chosen, or any number of them (at least one) while the count of cards in a zone holds. The count is the one of `condition.amount-count`, or the card types among cards of
 * `condition.card-types-among` (Let's Play a Game, Delirium: "If there are four or more card types among cards in your graveyard, choose one or more instead."); the card's own name or
 * "this spell" is `~` after normalization. "As you cast ~" may be left out: the modes of a spell are chosen only as it is cast (CR 700.2a, 601.2b), so the condition is read then either
 * way. Not read: another wording of the widening ("both", "two", "any number"), any other condition, "Choose two.".
 */
export const MODAL_CHOOSE_MORE_INSTEAD = defineRule<IrModeHeader>({
  id: 'modal.choose-more-instead',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2a (General)', 'CR 601.2b (Casting Spells)'],
  examples: [
    'Choose one. If there are eight or more permanent cards in your graveyard as you cast ~, choose one or more instead.',
    'choose one. if there are four or more creature cards in your graveyard as you cast ~, choose one or more instead.',
    'Choose one. If there are eight or more permanent cards in your graveyard, choose one or more instead.',
    // Let's Play a Game (Delirium, CR 205.2a).
    'Choose one. If there are four or more card types among cards in your graveyard, choose one or more instead.',
  ],
  rejects: [
    'Choose one. If there are eight or more permanent cards in your graveyard as you cast ~, choose one or more instead',
    'Choose one. If there are four or more card types among cards in your graveyard, choose one or more instead',
    'Choose one. If there are four or more card types among cards in your graveyard, you may choose two instead.',
    'Choose one. If there are eight or more permanent cards in your graveyard as you cast ~, you may choose both instead.',
    'Choose one. If there are eight or more permanent cards in your graveyard as you cast ~, choose any number instead.',
    'Choose one. If you control a Wizard as you cast ~, choose one or more instead.',
    'Choose two. If there are eight or more permanent cards in your graveyard as you cast ~, choose one or more instead.',
    'Choose one —',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('choose one. if '),
      family<IrCondition>('condition', {
        only: ['condition.amount-count', 'condition.card-types-among'],
      }),
      optional(literal(' as you cast ~'), undefined),
      literal(', choose one or more instead.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1, widen: r.value[1] },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-more-instead',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-not-repeated`: "Choose one that hasn't been chosen this turn —", or ending in a period when it follows the trigger of a triggered ability ("..., choose one that hasn't been chosen this turn.", Lita) (CR 700.2, 603.3c: the modes of a triggered ability are chosen as it
 * goes on the stack; a mode that the same permanent chose earlier this turn may not be chosen again, and the ability is removed from the stack when
 * none is left). One mode.
 */
export const MODAL_CHOOSE_NOT_REPEATED = defineRule<IrModeHeader>({
  id: 'modal.choose-not-repeated',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2b (General)', 'CR 603.3c (Handling Triggered Abilities)'],
  examples: [
    "Choose one that hasn't been chosen this turn —",
    'choose one that hasn’t been chosen this turn —',
    // Lita, Little Orphan Amphibian: the lead of a triggered ability ends in a period, not a dash.
    "Choose one that hasn't been chosen this turn.",
  ],
  rejects: [
    "Choose one that hasn't been chosen this turn",
    "Choose two that haven't been chosen this turn —",
    "Choose one that hasn't been chosen —",
    "Choose one that hasn't been chosen this game —",
    "Choose one that hasn't been chosen this turn -",
    "Choose one that hasn't been chosen this turn..",
    'Choose one —',
    "Choose one or both that haven't been chosen this turn —",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/choose one that hasn['’]t been chosen this turn(?: —|\.)$/i)(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1, notRepeatedThisTurn: true },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-not-repeated',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-not-repeated-source`: "Choose one that hasn't been chosen —" (CR 700.2, 603.3c):
 * keep the choices with the source permanent while that same object remains in the game. A zone
 * change makes a new object, so a returned permanent has its choices available again.
 */
export const MODAL_CHOOSE_NOT_REPEATED_SOURCE = defineRule<IrModeHeader>({
  id: 'modal.choose-not-repeated-source',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2b (General)', 'CR 603.3c (Handling Triggered Abilities)'],
  examples: ["Choose one that hasn't been chosen —", 'choose one that hasn’t been chosen —'],
  rejects: [
    "Choose one that hasn't been chosen",
    "Choose one that hasn't been chosen this turn —",
    "Choose two that haven't been chosen —",
    'Choose one —',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/choose one that hasn['’]t been chosen —$/i)(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1, notRepeatedBySource: true },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-not-repeated-source',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/** The number words of a repeatable choice: "Choose three." (two to ten, the most the engine lists, D-344). */
const NUMBER_WORDS: ReadonlyMap<string, number> = new Map([
  ['two', 2],
  ['three', 3],
  ['four', 4],
  ['five', 5],
  ['six', 6],
  ['seven', 7],
  ['eight', 8],
  ['nine', 9],
  ['ten', 10],
]);

/**
 * `modal.choose-repeatable`: "Choose three. You may choose the same mode more than once." and "Choose up to three. You may choose the same mode more
 * than once." (D-344, CR 700.2, 700.2a, 700.2d: the controller chooses the modes as the spell is cast, and may choose the same one again; a mode
 * chosen several times is treated as if it appeared that many times in sequence). The header is the first line, with no dash; the bullets follow. The
 * engine's `ModeChoice.repeatable`: the number may be more than the number of bullets, and "up to" lets the controller choose fewer, down to none.
 */
export const MODAL_CHOOSE_REPEATABLE = defineRule<IrModeHeader>({
  id: 'modal.choose-repeatable',
  family: 'modal',
  leading: ['choose'],
  cites: [
    'CR 700.2 (General)',
    'CR 700.2a (General)',
    'CR 700.2d (General)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'Choose three. You may choose the same mode more than once.',
    'choose two. you may choose the same mode more than once.',
    'Choose up to five. You may choose the same mode more than once.',
    // Doomsday Confluence (CR 107.3): the number is the X of the spell's cost.
    'Choose X. You may choose the same mode more than once.',
  ],
  rejects: [
    'Choose three. You may choose the same mode more than once',
    'Choose three. You may choose the same mode twice.',
    'Choose one. You may choose the same mode more than once.',
    'Choose up to one. You may choose the same mode more than once.',
    'Choose three —',
    'Choose three.',
    'Choose eleven. You may choose the same mode more than once.',
    'Choose one or more. You may choose the same mode more than once.',
    'Choose three. You may choose the same mode more than once. —',
  ],
  parse: (ctx, pos) => {
    const x = pattern(/choose X\. you may choose the same mode more than once\.$/i)(ctx, pos);
    if (x.ok) {
      const xHeader: IrModeHeader = {
        kind: 'modeHeader',
        // The most an X may be announced here: a cap on the sets listed, well above what a game reaches.
        choose: { min: 0, max: 12, repeatable: true, countIsX: true },
        span: { start: pos, end: x.pos },
        rule: 'modal.choose-repeatable',
      };
      return { ok: true, value: xHeader, pos: x.pos };
    }
    const r = pattern(
      /choose (up to )?(two|three|four|five|six|seven|eight|nine|ten)\. you may choose the same mode more than once\.$/i,
    )(ctx, pos);
    if (!r.ok) return r;
    const max = NUMBER_WORDS.get((r.value[2] ?? '').toLowerCase());
    if (max === undefined) return { ok: false };
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: r.value[1] === undefined ? max : 0, max, repeatable: true },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-repeatable',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-pawprints`: "Choose up to five {P} worth of modes. You may choose the same mode more than once." (the pawprint Seasons; CR 700.2i): any number of modes whose
 * pawprints add up to no more than the number. Each bullet starts with its pawprints (`IrModes.costs`), read by the lowering as the engine's `ModeChoice.pawprints`.
 */
export const MODAL_CHOOSE_PAWPRINTS = defineRule<IrModeHeader>({
  id: 'modal.choose-pawprints',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2i (General)', 'CR 700.2d (General)'],
  examples: ['Choose up to five {P} worth of modes. You may choose the same mode more than once.'],
  rejects: [
    'Choose up to five {P} worth of modes.',
    'Choose five {P} worth of modes. You may choose the same mode more than once.',
    'Choose up to five modes. You may choose the same mode more than once, please.',
    'Choose up to five {E} worth of modes. You may choose the same mode more than once.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /choose up to (two|three|four|five|six|seven|eight|nine|ten) \{P\} worth of modes\. you may choose the same mode more than once\.$/i,
    )(ctx, pos);
    if (!r.ok) return r;
    const max = NUMBER_WORDS.get((r.value[1] ?? '').toLowerCase());
    if (max === undefined) return { ok: false };
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 0, max, repeatable: true, pawprints: true },
      costed: true,
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-pawprints',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.tiered`: "Tiered" (D-433, CR 702.183a, 700.2h; the reminder text "(Choose one additional cost.)" is dropped before the rules read the line). One mode is chosen,
 * and "as an additional cost to cast this spell, pay the cost associated with that mode": each bullet names its mode and its cost before the effect, "Cure — {0} — Target
 * permanent gains hexproof and indestructible until end of turn." The modal reading takes the cost off the bullets (`IrModes.costs`).
 */
export const MODAL_TIERED = defineRule<IrModeHeader>({
  id: 'modal.tiered',
  family: 'modal',
  leading: ['tiered'],
  cites: [
    'CR 702.183a (Tiered)',
    'CR 700.2 (General)',
    'CR 700.2h (General)',
    'CR 601.2f (Casting Spells)',
  ],
  examples: ['Tiered', 'tiered'],
  rejects: [
    'Tiered {1}',
    'Tiered —',
    'Tiered (Choose one additional cost.)',
    'Tiered, flying',
    'Tiers',
    'Choose one —',
    'Tiered two',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/tiered$/i)(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1 },
      costed: true,
      span: { start: pos, end: r.pos },
      rule: 'modal.tiered',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.spree`: "Spree" (CR 702.172a, 702.172b, 700.2h; the reminder text "(Choose one or more additional costs.)" is dropped before the rules read the line): one or more
 * modes are chosen, and "as an additional cost to cast this spell, pay the costs associated with those modes". Each mode names its cost before the effect, "+ {2} — ...", and the
 * plus sign is a bullet (the normalization). The modal reading takes the cost off the bullets (`IrModes.costs`), as Tiered does.
 */
export const MODAL_SPREE = defineRule<IrModeHeader>({
  id: 'modal.spree',
  family: 'modal',
  leading: ['spree'],
  cites: [
    'CR 702.172a (Spree)',
    'CR 702.172b (Spree)',
    'CR 700.2 (General)',
    'CR 700.2h (General)',
    'CR 601.2f (Casting Spells)',
  ],
  examples: ['Spree', 'spree'],
  rejects: [
    'Spree {1}',
    'Spree —',
    'Spree (Choose one or more additional costs.)',
    'Spree, flying',
    'Sprees',
    'Choose one —',
    'Tiered',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/spree$/i)(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 'all' },
      costed: true,
      span: { start: pos, end: r.pos },
      rule: 'modal.spree',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-may-different`: "you may choose two. Each mode must target a different player." (CR 700.2, 700.2b, 700.2d): the controller of a triggered ability chooses no
 * mode or exactly two of them as it goes on the stack, and no target is chosen for two of the modes (the engine's `ModeChoice.allOrNone` and `differentTargets`).
 */
export const MODAL_CHOOSE_MAY_DIFFERENT = defineRule<IrModeHeader>({
  id: 'modal.choose-may-different',
  family: 'modal',
  leading: ['you'],
  cites: [
    'CR 700.2 (General)',
    'CR 700.2b (General)',
    'CR 700.2d (General)',
    'CR 603.3c (Handling Triggered Abilities)',
  ],
  examples: ['you may choose two. Each mode must target a different player.'],
  rejects: [
    'you may choose two. Each mode must target a different player',
    'you may choose two.',
    'you may choose two. Each mode must target a different creature.',
    'you may choose three. Each mode must target a different player.',
    'you may choose one. Each mode must target a different player.',
    'Choose two. Each mode must target a different player.',
    'you may choose two. Each mode must target a different player. —',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you may choose two\. each mode must target a different player\.$/i)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 0, max: 2, allOrNone: true, differentTargets: true },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-may-different',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-more-different`: "choose one or more. Each mode must target a different player." (Vindictive Lich; CR 700.2, 700.2d): any number of the modes, at least one, and no target is
 * chosen for two of them (the engine's `ModeChoice.differentTargets`), so no more modes than there are players who can be targeted.
 */
export const MODAL_CHOOSE_MORE_DIFFERENT = defineRule<IrModeHeader>({
  id: 'modal.choose-more-different',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2d (General)', 'CR 603.3c (Handling Triggered Abilities)'],
  examples: ['choose one or more. Each mode must target a different player.'],
  rejects: [
    'choose one or more. Each mode must target a different player',
    'choose one or more.',
    'choose one or more. Each mode must target a different creature.',
    'choose two. Each mode must target a different player.',
    'Choose one or more. Each mode must target a different player. —',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/choose one or more\. each mode must target a different player\.$/i)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 'all', differentTargets: true },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-more-different',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-random`: "Choose one at random —" (CR 700.2: the modes of a triggered ability are chosen as it goes on the stack; the engine's `ModeChoice.random`
 * draws the one mode from the seeded generator among those that can be chosen, no player chooses). One mode only; the lowering reads it for a triggered ability.
 */
export const MODAL_CHOOSE_RANDOM = defineRule<IrModeHeader>({
  id: 'modal.choose-random',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2b (General)', 'CR 603.3c (Handling Triggered Abilities)'],
  examples: ['Choose one at random —', 'choose one at random —'],
  rejects: [
    'Choose one at random',
    'Choose one at random -',
    'Choose two at random —',
    'Choose one —',
    'Choose one at random. —',
    'Choose one at random — ',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/choose one at random —$/i)(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1, random: true },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-random',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-random-unless-discarded`: "Choose one at random. If you discarded a card this turn, you choose one instead." (Typhoid Mary, Fractured; CR 700.2, 701.9: the mode of
 * a triggered ability is chosen as it goes on the stack, by the seeded generator unless the controller discarded a card this turn). The engine's `ModeChoice.random` with
 * `randomUnlessDiscarded`. The bullets follow the header line, as with "Choose one —".
 */
export const MODAL_CHOOSE_RANDOM_UNLESS_DISCARDED = defineRule<IrModeHeader>({
  id: 'modal.choose-random-unless-discarded',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 701.9 (Discard)', 'CR 603.3c (Handling Triggered Abilities)'],
  examples: [
    'Choose one at random. If you discarded a card this turn, you choose one instead.',
    'choose one at random. If you discarded a card this turn, you choose one instead.',
  ],
  rejects: [
    'Choose one at random.',
    'Choose one at random. If you discarded a card this turn, you choose one instead',
    'Choose one at random. If you discarded a card this turn, you choose two instead.',
    'Choose one at random. If an opponent discarded a card this turn, you choose one instead.',
    'Choose one at random —',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /choose one at random\. if you discarded a card this turn, you choose one instead\.$/i,
    )(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 1, max: 1, random: true, randomUnlessDiscarded: true },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-random-unless-discarded',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

/**
 * `modal.choose-up-to-modes-chosen`: "choose up to X, where X is the number of times you chose a mode for that spell —" (Riku of Many Paths; CR 700.2, 700.2b: the modes of a triggered
 * ability are chosen as it is put on the stack, and "up to" lets none be chosen, which removes it; CR 700.2d: each of its own modes once). X counts every time a mode was chosen for the
 * spell that triggered the ability, a mode chosen twice counting two (the rulings). The engine's `ModeChoice.maxTriggerSpellModes`, with every mode as the ceiling; only a cast trigger
 * says it (the lowering refuses it elsewhere).
 */
export const MODAL_CHOOSE_UP_TO_MODES_CHOSEN = defineRule<IrModeHeader>({
  id: 'modal.choose-up-to-modes-chosen',
  family: 'modal',
  leading: ['choose'],
  cites: ['CR 700.2 (General)', 'CR 700.2b (General)', 'CR 700.2d (General)'],
  examples: [
    'choose up to X, where X is the number of times you chose a mode for that spell —',
    'Choose up to X, where X is the number of times you chose a mode for that spell —',
  ],
  rejects: [
    'choose up to X, where X is the number of times you chose a mode for that spell',
    'choose X, where X is the number of times you chose a mode for that spell —',
    'choose up to X, where X is the number of modes you chose for that spell —',
    'choose up to X, where X is the number of times you chose a mode for that ability —',
    'choose up to X —',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /choose up to x, where x is the number of times you chose a mode for that spell —$/i,
    )(ctx, pos);
    if (!r.ok) return r;
    const header: IrModeHeader = {
      kind: 'modeHeader',
      choose: { min: 0, max: 'all', maxTriggerSpellModes: true },
      span: { start: pos, end: r.pos },
      rule: 'modal.choose-up-to-modes-chosen',
    };
    return { ok: true, value: header, pos: r.pos };
  },
});

export const MODAL_RULES = [
  MODAL_CHOOSE,
  MODAL_CHOOSE_BARE,
  MODAL_CHOOSE_COMMANDER,
  MODAL_CHOOSE_COMMANDER_TRIGGER,
  MODAL_CHOOSE_WIDEN,
  MODAL_CHOOSE_KICKED,
  MODAL_CHOOSE_MORE_INSTEAD,
  MODAL_CHOOSE_NOT_REPEATED,
  MODAL_CHOOSE_NOT_REPEATED_SOURCE,
  MODAL_CHOOSE_RANDOM,
  MODAL_CHOOSE_RANDOM_UNLESS_DISCARDED,
  MODAL_CHOOSE_REPEATABLE,
  MODAL_CHOOSE_PAWPRINTS,
  MODAL_TIERED,
  MODAL_SPREE,
  MODAL_CHOOSE_MAY_DIFFERENT,
  MODAL_CHOOSE_MORE_DIFFERENT,
  MODAL_CHOOSE_UP_TO_MODES_CHOSEN,
];
