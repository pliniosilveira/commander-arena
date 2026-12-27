/**
 * The static abilities that change what a player may do in a turn (stage P24, D-125; ENGINE_VERSION 24):
 * "You may play an additional land on each of your turns." (CR 305.2), "You may look at the top card of your
 * library any time." (CR 401.5), "Creatures can't attack you unless their controller pays {2} for each creature
 * they control that's attacking you." (CR 508.1d, 508.1h) and "You may choose not to untap ~ during your untap
 * step." (CR 502.3). Each is one whole line and one engine `static` ability; the wordings are the real ones of
 * `reports/templates.json`, and a near miss (another subject, another cost, a count in the cost) is not read.
 */
import {
  fail,
  literal,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrCost, IrNoun, IrStatic, IrStaticEffect, Span } from '../../ir/types';
import { comparisonSuffix, withComparison } from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, family } from '../registry';

type Det = IrNoun['det'];

/** The subject of the statement: who or what the line is about, as the lowering and the diagnostics see it. */
function subject(
  det: Det,
  raw: string,
  span: Span,
  rule: string,
  types?: readonly string[],
): IrNoun {
  return {
    kind: 'noun',
    det,
    filter: { raw, ...(types === undefined ? {} : { types }) },
    upTo: false,
    plural: det === 'each',
    other: false,
    span,
    rule,
  };
}

/** One statement with one effect, over the span the rule read. */
function statement(rule: string, who: IrNoun, effect: IrStaticEffect, span: Span): IrStatic {
  return { kind: 'static', subject: who, effects: [effect], span, rule };
}

/** The words for two to ten ("two additional lands"); the singular "an additional land" is one. */
const COUNT_WORDS = [
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
] as const;

/**
 * `static.additional-land`: "You may play an additional land on each of your turns.", "You may play two
 * additional lands on each of your turns." and "Each player may play an additional land on each of their turns."
 * (CR 305.2: a player can play one land in their turn unless an effect increases the number; 305.2a, 604.1). The
 * engine adds the extra plays of every such permanent its controller has, or every player's with "Each player"
 * (`eachPlayer`). Not read: "You may play an additional land this turn." (an effect of a spell, 5 cards, a
 * different thing), "Each player may play two additional lands" (the repository holds no real line of it),
 * "play lands from your graveyard", and a condition.
 */
export const STATIC_ADDITIONAL_LAND = defineRule<IrStatic>({
  id: 'static.additional-land',
  family: 'static',
  leading: ['you', 'each'],
  cites: [
    'CR 305.2 (Lands)',
    'CR 305.2a (Lands)',
    'CR 305.3 (Lands)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'You may play an additional land on each of your turns.',
    'You may play two additional lands on each of your turns.',
    'You may play three additional lands on each of your turns.',
    'Each player may play an additional land on each of their turns.',
  ],
  rejects: [
    'You may play an additional land on each of your turns',
    'You may play an additional land this turn.',
    'You may play an additional land on each of their turns.',
    'You may play one additional land on each of your turns.',
    'You may play two additional lands this turn.',
    'You may play an additional lands on each of your turns.',
    'You may play two additional land on each of your turns.',
    'You may play 2 additional lands on each of your turns.',
    'You may play eleven additional lands on each of your turns.',
    'You may play an additional land on each of your turns if you control a Forest.',
    'Each player may play an additional land on each of your turns.',
    'Each player may play two additional lands on each of their turns.',
    'Each opponent may play an additional land on each of their turns.',
    'You may play an additional land from your graveyard on each of your turns.',
    'You may play an additional land on each of your turns and draw a card.',
    'You may cast an additional spell on each of your turns.',
    'Players may play an additional land on each of their turns.',
  ],
  parse: (ctx, pos) => {
    const mine = pattern(
      new RegExp(
        `you may play (?:an additional land|(${COUNT_WORDS.join('|')}) additional lands) on each of your turns\\.`,
        'i',
      ),
    )(ctx, pos);
    if (mine.ok) {
      const word = (mine.value[1] ?? '').toLowerCase();
      const count = word === '' ? 1 : COUNT_WORDS.indexOf(word as (typeof COUNT_WORDS)[number]) + 2;
      const who = subject('you', 'you', { start: pos, end: pos + 3 }, 'static.additional-land');
      const span = { start: pos, end: mine.pos };
      return {
        ok: true,
        value: statement(
          'static.additional-land',
          who,
          { kind: 'additionalLandDrops', count },
          span,
        ),
        pos: mine.pos,
      };
    }
    const each = pattern(/each player may play an additional land on each of their turns\./i)(
      ctx,
      pos,
    );
    if (!each.ok) return each;
    const who = subject(
      'eachPlayer',
      'each player',
      { start: pos, end: pos + 11 },
      'static.additional-land',
    );
    const span = { start: pos, end: each.pos };
    return {
      ok: true,
      value: statement(
        'static.additional-land',
        who,
        { kind: 'additionalLandDrops', count: 1, eachPlayer: true },
        span,
      ),
      pos: each.pos,
    };
  },
});

/**
 * `static.look-at-top`: "You may look at the top card of your library any time." (CR 401.5: a player may look
 * at the top card of their library when an effect says so; nothing is revealed, CR 401.2). The engine shows the
 * card in the controller's own view and in no other. Not read: "Play with the top card of your library revealed."
 * (a different ability: everyone sees it), "the top card of each player's library", "of target player's library",
 * and a line that also lets the player play or cast the card (more text, so the card stays unsupported).
 */
export const STATIC_LOOK_AT_TOP = defineRule<IrStatic>({
  id: 'static.look-at-top',
  family: 'static',
  leading: ['you'],
  cites: ['CR 401.5 (Library)', 'CR 401.2 (Library)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ['You may look at the top card of your library any time.'],
  rejects: [
    'You may look at the top card of your library any time',
    'You may look at the top card of your library.',
    'You may look at the top card of your library any time. You may cast spells from the top of your library.',
    "You may look at the top card of each player's library any time.",
    "You may look at the top card of target player's library any time.",
    "You may look at the top card of an opponent's library any time.",
    'You may look at the top two cards of your library any time.',
    'You may look at the top card of your graveyard any time.',
    'You may look at the bottom card of your library any time.',
    'You may look at the top card of your library at any time.',
    'You may look at the top card of your library any time you could cast a spell.',
    'Play with the top card of your library revealed.',
    'Look at the top card of your library any time.',
    'Each player may look at the top card of their library any time.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you may look at the top card of your library any time\./i)(ctx, pos);
    if (!r.ok) return r;
    const who = subject('you', 'you', { start: pos, end: pos + 3 }, 'static.look-at-top');
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: statement('static.look-at-top', who, { kind: 'lookAtTopOfLibrary' }, span),
      pos: r.pos,
    };
  },
});

/**
 * `static.reveal-top`: "Play with the top card of your library revealed." (CR 401.5, 701.20: the top card of the library is revealed to every player; a rule of its own, not "you may
 * look at"). The engine's `revealTopOfLibrary`. Not read: another library, "of each player's library", a count, another word for the zone, a line with more text.
 */
export const STATIC_REVEAL_TOP = defineRule<IrStatic>({
  id: 'static.reveal-top',
  family: 'static',
  leading: ['play'],
  cites: ['CR 401.5 (Library)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ['Play with the top card of your library revealed.'],
  rejects: [
    'Play with the top card of your library revealed',
    "Play with the top card of each player's library revealed.",
    "Play with the top card of your opponents' libraries revealed.",
    'Play with the top two cards of your library revealed.',
    'Play with your hand revealed.',
    'Play with the top card of your graveyard revealed.',
    'Play with the top card of your library revealed. You may play lands from the top of your library.',
    'You may look at the top card of your library any time.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/play with the top card of your library revealed\./i)(ctx, pos);
    if (!r.ok) return r;
    const who = subject('you', 'you', { start: pos, end: pos + 4 }, 'static.reveal-top');
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: statement('static.reveal-top', who, { kind: 'revealTopOfLibrary' }, span),
      pos: r.pos,
    };
  },
});

/**
 * `static.draw-from-bottom`: "You draw cards from the bottom of your library rather than the top." (River Song; CR 121.1, 614.1a). Not read: another player or another end.
 */
export const STATIC_DRAW_FROM_BOTTOM = defineRule<IrStatic>({
  id: 'static.draw-from-bottom',
  family: 'static',
  leading: ['you'],
  cites: ['CR 121.1 (Drawing a Card)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ['You draw cards from the bottom of your library rather than the top.'],
  rejects: [
    'You draw cards from the top of your library rather than the bottom.',
    'Each player draws cards from the bottom of their library rather than the top.',
    'You draw cards from the bottom of your library.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you draw cards from the bottom of your library rather than the top\./i)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const who = subject('you', 'you', { start: pos, end: pos + 3 }, 'static.draw-from-bottom');
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: statement('static.draw-from-bottom', who, { kind: 'drawFromBottom' }, span),
      pos: r.pos,
    };
  },
});

/**
 * `static.play-lands-from-top`: "You may play lands from the top of your library." (CR 305.1, 401.5, 604.1, 305.2: the permission only says where the land card may come from;
 * when a land may be played, and how many, are those of the turn). The engine's `playLandsFromTopOfLibrary`. Not read: another card kind ("cast spells from the top"), a basic land
 * type, another zone, another player's library, a count, "once during each of your turns", and a line with more text.
 */
export const STATIC_PLAY_LANDS_FROM_TOP = defineRule<IrStatic>({
  id: 'static.play-lands-from-top',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 305.1 (Lands)',
    'CR 305.2 (Lands)',
    'CR 401.5 (Library)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['You may play lands from the top of your library.'],
  rejects: [
    'You may play lands from the top of your library',
    'You may play a land from the top of your library.',
    'You may play Forests from the top of your library.',
    'You may play lands from the top of your graveyard.',
    "You may play lands from the top of an opponent's library.",
    'You may play lands from your library.',
    'You may cast spells from the top of your library.',
    'You may play lands from the top of your library this turn.',
    'You may play lands from the top of your library. You may look at the top card of your library any time.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you may play lands from the top of your library\./i)(ctx, pos);
    if (!r.ok) return r;
    const who = subject('you', 'you', { start: pos, end: pos + 3 }, 'static.play-lands-from-top');
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: statement(
        'static.play-lands-from-top',
        who,
        { kind: 'playLandsFromTopOfLibrary' },
        span,
      ),
      pos: r.pos,
    };
  },
});

/** The plural words of the basic land types (and "Desert lands", CR 205.3i), as the Oracle text of a card names them ("Forests", "Plains"), with the type each is. */
const BASIC_LAND_PLURALS: ReadonlyMap<string, string> = new Map([
  ['plains', 'Plains'],
  ['islands', 'Island'],
  ['swamps', 'Swamp'],
  ['mountains', 'Mountain'],
  ['forests', 'Forest'],
  ['desert lands', 'Desert'],
]);

/**
 * `static.play-lands-from-graveyard`: "You may play lands from your graveyard." and "You may play Forests from your graveyard." (CR 305.1, 604.1, 305.2: the permission only says where
 * the land card may come from; when a land may be played, and how many, are those of the turn, which the engine's `playLandsFromGraveyard` leaves as they are). The engine adds the
 * land cards of the graveyard of the controller that the named basic land type (or any land) matches. Not read: another card kind ("cast creature spells"), a non-basic land type,
 * another zone, another player's graveyard, a count ("one land"), "once during each of your turns" (`playFromGraveyardOnceEachTurn`), and a line with more text.
 */
export const STATIC_PLAY_LANDS_FROM_GRAVEYARD = defineRule<IrStatic>({
  id: 'static.play-lands-from-graveyard',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 305.1 (Lands)',
    'CR 305.2 (Lands)',
    'CR 604.1 (Handling Static Abilities)',
    'CR 113.6 (Abilities)',
  ],
  examples: [
    'You may play lands from your graveyard.',
    'You may play Forests from your graveyard.',
    'You may play Plains from your graveyard.',
    'You may play Islands from your graveyard.',
    'You may play Desert lands from your graveyard.',
    // Wrenn and Realmbreaker's emblem (CR 601.2a, 110.4b): the permanent spells too, any number of times.
    'You may play lands and cast permanent spells from your graveyard.',
  ],
  rejects: [
    'You may play lands from your graveyard',
    'You may play Gate lands from your graveyard.',
    'You may play a land from your graveyard.',
    'You may play Forest from your graveyard.',
    'You may play Gates from your graveyard.',
    'You may play lands from the graveyard.',
    "You may play lands from an opponent's graveyard.",
    'You may play lands from your graveyard this turn.',
    'You may play lands from your graveyard or your hand.',
    'You may cast creature spells from your graveyard.',
    'Once during each of your turns, you may play a land from your graveyard.',
    'You may play lands from your library.',
    'You may play Forests and Islands from your graveyard.',
    'You may play lands from your graveyard. You may look at the top card of your library any time.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may play (lands and cast permanent spells|lands|plains|islands|swamps|mountains|forests|desert lands) from your graveyard\./i,
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value[1] ?? '').toLowerCase();
    const who = subject(
      'you',
      'you',
      { start: pos, end: pos + 3 },
      'static.play-lands-from-graveyard',
    );
    const span = { start: pos, end: r.pos };
    const landType = BASIC_LAND_PLURALS.get(word);
    return {
      ok: true,
      value: statement(
        'static.play-lands-from-graveyard',
        who,
        word === 'lands and cast permanent spells'
          ? { kind: 'playLandsFromGraveyard', alsoCastPermanents: true }
          : landType === undefined
            ? { kind: 'playLandsFromGraveyard' }
            : { kind: 'playLandsFromGraveyard', landType },
        span,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.play-exiled-by-you-with-counters`: "You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it
 * were mana of any color to cast those spells." (Haldan, Avid Arcanist; CR 601.2a, 305.1, 609.4b, 122.1, 604.1): the lands and the noncreature spells among the cards in exile the controller
 * exiled that have counters of the named kind (one word) on them, with the mana rider. The engine's `playFromExiledByYou`. Not read: the permission without the rider, "cast spells" for
 * "cast noncreature spells", "cards you own", "cards exiled with ~", a counter with no kind or with a symbol in its name ("+1/+1"), a singular "a fetch counter", "creature spells",
 * another mana rider ("any type"), "that spell", a missing comma or period, and a line with more text.
 */
export const STATIC_PLAY_EXILED_BY_YOU_WITH_COUNTERS = defineRule<IrStatic>({
  id: 'static.play-exiled-by-you-with-counters',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 609.4b (Effects That Modify How Mana Is Spent)',
    'CR 122.1 (Counters)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play lands and cast noncreature spells from among cards you exiled that have void counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
  ],
  rejects: [
    'You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells',
    'You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them.',
    'You may play lands and cast spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play lands and cast noncreature spells from among cards you own that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play lands and cast noncreature spells from among cards exiled with ~ that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play lands and cast noncreature spells from among cards you exiled that have counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play lands and cast noncreature spells from among cards you exiled that have +1/+1 counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play lands and cast noncreature spells from among cards you exiled that have a fetch counter on them, and you may spend mana as though it were mana of any color to cast that spell.',
    'You may play lands and cast creature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any type to cast those spells.',
    'You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells. You may look at the top card of your library any time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.play-exiled-by-you-with-counters';
    const r = pattern(
      /you may play lands and cast noncreature spells from among cards you exiled that have ([a-z]+) counters on them, and you may spend mana as though it were mana of any color to cast those spells\./i,
    )(ctx, pos);
    if (!r.ok) return r;
    const counter = (r.value[1] ?? '').toLowerCase();
    // "a" and "no" are not a kind of counter ("have no counters on them").
    if (counter === '' || counter === 'no' || counter === 'any') {
      return fail(ctx, pos);
    }
    const who = subject('you', 'you', { start: pos, end: pos + 3 }, id);
    return {
      ok: true,
      value: statement(
        id,
        who,
        { kind: 'playFromExiledByYou', counter },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

const OWNED_ID = 'static.play-owned-exiled-with-counters';

/**
 * `static.play-owned-exiled-with-counters`: "You may play lands and cast spells from among cards you own in exile with croak counters on them." (Grolnok, the Omnivore; CR 601.2a, 305.1,
 * 108.3, 122.1, 604.1): the lands and the spells (of every kind) among the cards in exile the controller owns that have counters of the named kind (one word) on them, whoever exiled them.
 * The engine's `playFromExiledByYou` with `owned`. Not read: "cards you exiled", "noncreature spells", a counter with no kind or with a symbol in its name ("+1/+1"), a singular "a croak
 * counter", another zone, a missing period, and a line with more text.
 */
export const STATIC_PLAY_OWNED_EXILED_WITH_COUNTERS = defineRule<IrStatic>({
  id: OWNED_ID,
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 108.3 (Card Ownership)',
    'CR 122.1 (Counters)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'You may play lands and cast spells from among cards you own in exile with croak counters on them.',
    'You may play lands and cast spells from among cards you own in exile with void counters on them.',
  ],
  rejects: [
    'You may play lands and cast spells from among cards you own in exile with croak counters on them',
    'You may play lands and cast spells from among cards you exiled with croak counters on them.',
    'You may play lands and cast noncreature spells from among cards you own in exile with croak counters on them.',
    'You may play lands and cast spells from among cards you own in exile with counters on them.',
    'You may play lands and cast spells from among cards you own in exile with +1/+1 counters on them.',
    'You may play lands and cast spells from among cards you own in exile with a croak counter on it.',
    'You may play lands and cast spells from among cards you own in exile with no counters on them.',
    'You may play lands and cast spells from among cards you own in your graveyard with croak counters on them.',
    'You may play lands and cast spells from among cards you own in exile with croak counters on them. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may play lands and cast spells from among cards you own in exile with ([a-z]+) counters on them\.(?!\s*\S)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const counter = (r.value[1] ?? '').toLowerCase();
    // "no" and "any" are not a kind of counter.
    if (counter === '' || counter === 'no' || counter === 'any') return fail(ctx, pos);
    const who = subject('you', 'you', { start: pos, end: pos + 3 }, OWNED_ID);
    return {
      ok: true,
      value: statement(
        OWNED_ID,
        who,
        { kind: 'playFromExiledByYou', counter, owned: true },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.graveyard-play-each-type`: "During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard." (Muldrotha, the Gravetide;
 * CR 601.2a, 305.1, 205.2a, 604.1: in its controller's own turn, a land card and a spell of each permanent type may come from the graveyard, one for each; the reminder text
 * "(If a card has multiple permanent types, choose one as you play it.)" is removed before the rules read the line). The engine's `playFromGraveyardEachType`. Not read: another
 * zone or player, "once during each of your turns", another count ("a land and a creature spell"), a part of the types ("each card type", "of each nonland permanent type"), a
 * land or a spell only, and a line with more text.
 */
export const STATIC_GRAVEYARD_PLAY_EACH_TYPE = defineRule<IrStatic>({
  id: 'static.graveyard-play-each-type',
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 205.2a (Card Types)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard.',
  ],
  rejects: [
    'During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard',
    'During each of your turns, you may play a land and cast a permanent spell of each permanent type from your hand.',
    'During each of your turns, you may play a land and cast a permanent spell of each permanent type from an opponent’s graveyard.',
    'During each of your turns, you may play a land and cast a permanent spell of each card type from your graveyard.',
    'During each of your turns, you may play a land and cast a permanent spell of each nonland permanent type from your graveyard.',
    'During each of your turns, you may play a land and cast a creature spell from your graveyard.',
    'During each of your turns, you may play a land from your graveyard.',
    'During each of your turns, you may cast a permanent spell of each permanent type from your graveyard.',
    'Once during each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard.',
    'During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard. You may look at the top card of your library any time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.graveyard-play-each-type';
    const r = pattern(
      /during each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard\./i,
    )(ctx, pos);
    if (!r.ok) return r;
    const who = subject('you', 'you', { start: pos, end: pos + 6 }, id);
    return {
      ok: true,
      value: statement(id, who, { kind: 'graveyardPlayEachType' }, { start: pos, end: r.pos }),
      pos: r.pos,
    };
  },
});

/**
 * The mana cost an attacker pays: plain symbols ({2}, {W}, {C}), hybrid ones ({R/W}, {2/W}, {C/W}) and Phyrexian
 * ones ({W/P}, CR 107.4f), which the engine's planner pays as it pays any cost (D-125). Never {X} (nobody announces
 * an X when attacking, CR 107.3), snow or a cost of nothing ({0}).
 */
const TAX_SYMBOL = '\\{(?:0|[1-9][0-9]*|[WUBRGC]|[WUBRG]/[WUBRG]|C/[WUBRG]|2/[WUBRG]|[WUBRG]/P)\\}';
export const TAX_COST: Parser<readonly string[]> = satisfy(
  (ctx, pos) => {
    const r = pattern(new RegExp(`(?:${TAX_SYMBOL})+`, 'i'))(ctx, pos);
    if (!r.ok) return r;
    const symbols = [...r.value[0].matchAll(/\{([^}]+)\}/g)].map((m) => (m[1] ?? '').toUpperCase());
    return { ok: true, value: symbols, pos: r.pos };
  },
  (symbols) =>
    symbols.some((s) => s !== '0') &&
    // `{R/R}` says nothing a plain symbol does not, and no Oracle text writes it.
    symbols.every((s) => !/^[WUBRG]\/[WUBRG]$/.test(s) || s.charAt(0) !== s.charAt(2)),
);

/**
 * `static.attack-tax`: "Creatures can't attack you unless their controller pays {2} for each creature they
 * control that's attacking you." (Propaganda, Ghostly Prison, Windborn Muse, Koskun Falls) and "Creatures can't
 * attack you or planeswalkers you control unless their controller pays {W/P} for each of those creatures." (Norn's
 * Annex, Baird, Steward of Argive, Archon of Absolution) (CR 508.1d: a creature that can't attack unless a cost is
 * paid; 508.1h: the total cost of the attackers is paid as they are declared). The cost is mana (plain, hybrid or
 * Phyrexian symbols) and the same for each attacker; the second form, with the planeswalkers, ends "each of those
 * creatures", the first "each creature they control that's attacking you", and the two do not mix. "Creatures can't attack
 * planeswalkers you control unless their controller pays {1} for each creature they control that's attacking a planeswalker you
 * control." (Onakke Oathkeeper) taxes only the planeswalkers (`planeswalkersOnly`, CR 506.3). Not read: a cost
 * that is not mana, {X} or any count ("pays {X} for each of those creatures, where X is the number of enchantments
 * you control", Sphere of Safety), "can't attack you" with no cost, another subject ("Creatures your opponents
 * control", "Attacking creatures"), "each opponent", and a cost to block.
 */
export const STATIC_ATTACK_TAX = defineRule<IrStatic>({
  id: 'static.attack-tax',
  family: 'static',
  leading: ['creatures'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 508.1h (Declare Attackers Step)',
    'CR 107.4f (Numbers and Symbols)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {1} for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {W}{W} for each creature they control that's attacking you.",
    'Creatures can’t attack you unless their controller pays {2} for each creature they control that’s attacking you.',
    "Creatures can't attack you or planeswalkers you control unless their controller pays {W/P} for each of those creatures.",
    "Creatures can't attack you or planeswalkers you control unless their controller pays {1} for each of those creatures.",
    "Creatures can't attack you or planeswalkers you control unless their controller pays {R/W}{1} for each of those creatures.",
    "Creatures can't attack planeswalkers you control unless their controller pays {1} for each creature they control that's attacking a planeswalker you control.",
    // Dain, Lord of the Iron Hills: the player alone, in the wording of the planeswalker form.
    "Creatures can't attack you unless their controller pays {1} for each of those creatures.",
  ],
  rejects: [
    "Creatures can't attack planeswalkers you control unless their controller pays {1} for each creature they control that's attacking a planeswalker you control",
    "Creatures can't attack planeswalkers you control unless their controller pays {1} for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {1} for each creature they control that's attacking a planeswalker you control.",
    "Creatures can't attack planeswalkers you control unless their controller pays {X} for each creature they control that's attacking a planeswalker you control.",
    "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you",
    "Creatures can't attack you unless their controller pays {X} for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {2} for each creature.",
    "Creatures can't attack you unless their controller pays {2}.",
    "Creatures can't attack you unless their controller pays 2 life for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {0} for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {S} for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {R/R} for each creature they control that's attacking you.",
    "Creatures can't attack you or planeswalkers you control unless their controller pays {2} for each creature they control that's attacking you.",
    "Creatures can't attack you or planeswalkers you control unless their controller pays {X} for each of those creatures, where X is the number of enchantments you control.",
    "Creatures can't attack you or planeswalkers you control unless their controller pays {1} for each of those creatures",
    "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you. Draw a card.",
    "Creatures can't attack you unless their controller pays {2}{X} for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking an opponent.",
    "Creatures can't attack me unless their controller pays {2} for each creature they control that's attacking you.",
    "Creatures can't attack your opponents unless their controller pays {2} for each creature they control that's attacking you.",
    "Creatures can't attack planeswalkers you control unless their controller pays {2} for each of those creatures.",
    "Creatures can't attack battles you control unless their controller pays {1} for each creature they control that's attacking a battle you control.",
    "Creatures can't attack you unless you pay {2} for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {2} for each creature that's attacking you.",
    "Creatures can't block you unless their controller pays {2} for each creature they control that's blocking you.",
    "Creatures can't attack you or battles you protect unless their controller pays {2} for each of those creatures.",
    "Creatures you control can't attack you unless their controller pays {2} for each creature they control that's attacking you.",
    "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you if it's your turn.",
    "Creatures can't attack each opponent unless their controller pays {2} for each creature they control that's attacking you.",
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /creatures can['’]t attack (you( or planeswalkers you control)?|planeswalkers you control) unless their controller pays /i,
    )(ctx, pos);
    if (!head.ok) return head;
    // CR 506.3: "attack planeswalkers you control" names only the planeswalkers; "attack you" the player and, with the tail, the planeswalkers too.
    const walkersOnly = head.value[1]?.toLowerCase() === 'planeswalkers you control';
    const planeswalkers = head.value[2] !== undefined;
    const cost = TAX_COST(ctx, head.pos);
    if (!cost.ok) return cost;
    const tail = pattern(
      /\s+for each (creature they control that['’]s attacking (?:you|a planeswalker you control)|of those creatures)\./iy,
    )(ctx, cost.pos);
    if (!tail.ok) return tail;
    const tailText = (tail.value[1] ?? '').toLowerCase();
    const ofThose = tailText === 'of those creatures';
    // The wording says what it covers: "of those creatures" are the creatures that attack you or a planeswalker.
    // "or planeswalkers you control" always ends "each of those creatures"; "attack you" alone may end either way (Dain: "... pays {1} for each of those creatures.").
    if (planeswalkers && !ofThose) return fail(ctx, cost.pos);
    if (ofThose && walkersOnly) return fail(ctx, cost.pos);
    if (walkersOnly !== tailText.endsWith('a planeswalker you control')) return fail(ctx, cost.pos);
    const costStart = head.pos;
    const costNode: IrCost = {
      kind: 'mana',
      symbols: cost.value,
      span: { start: costStart, end: cost.pos },
      rule: 'static.attack-tax',
    };
    const who = subject(
      'each',
      'creatures',
      { start: pos, end: pos + 'creatures'.length },
      'static.attack-tax',
      ['creature'],
    );
    const span = { start: pos, end: tail.pos };
    const effect: IrStaticEffect = {
      kind: 'attackTax',
      cost: costNode,
      ...(planeswalkers ? { planeswalkers: true as const } : {}),
      ...(walkersOnly ? { planeswalkersOnly: true as const } : {}),
    };
    return { ok: true, value: statement('static.attack-tax', who, effect, span), pos: tail.pos };
  },
});

/**
 * `static.optional-untap`: "You may choose not to untap ~ during your untap step." (CR 502.3: the active player
 * determines which permanents untap; the permanent's own ability lets its controller keep it tapped). It is the
 * ability of the permanent itself: another permanent ("You may choose not to untap target creature", "enchanted
 * creature", "each creature you control"), another player's untap step and a cost-like condition are not read.
 * "Untap ~ during each other player's untap step." (4 cards) and "~ doesn't untap during your untap step." (a
 * restriction, `static.self`) are different abilities.
 */
export const STATIC_OPTIONAL_UNTAP = defineRule<IrStatic>({
  id: 'static.optional-untap',
  family: 'static',
  leading: ['you'],
  cites: ['CR 502.3 (Untap Step)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ['You may choose not to untap ~ during your untap step.'],
  rejects: [
    'You may choose not to untap ~ during your untap step',
    'You may choose not to untap ~ during each of your untap steps.',
    "You may choose not to untap ~ during its controller's untap step.",
    "You may choose not to untap ~ during each other player's untap step.",
    'You may choose not to untap ~.',
    'You may choose not to untap target creature during your untap step.',
    'You may choose not to untap enchanted creature during your untap step.',
    'You may choose not to untap equipped creature during your untap step.',
    'You may choose not to untap each creature you control during your untap step.',
    'You may choose not to untap creatures you control during your untap step.',
    'You may choose not to untap it during your untap step.',
    'You may choose not to untap ~ during your untap step if you control a Swamp.',
    'You may choose not to untap ~ during your untap step and draw a card.',
    "~ doesn't untap during your untap step.",
    'You may untap ~ during your untap step.',
    'You may choose to untap ~ during your untap step.',
    'You may choose not to untap ~ during your upkeep.',
    'You may choose not to untap ~ during your untap step. You may choose not to untap target land during your untap step.',
    'Each player may choose not to untap ~ during their untap step.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you may choose not to untap ~ during your untap step\./i)(ctx, pos);
    if (!r.ok) return r;
    const at = 'you may choose not to untap '.length;
    const who = subject(
      'self',
      '~',
      { start: pos + at, end: pos + at + 1 },
      'static.optional-untap',
    );
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: statement('static.optional-untap', who, { kind: 'optionalUntap' }, span),
      pos: r.pos,
    };
  },
});

/**
 * `static.reveal-first-draw`: "You may reveal the first card you draw each turn as you draw it." (CR 701.20a: to reveal is to show the card to all players; CR 121.1: the card is drawn
 * into the hand first, and the reveal is a choice made as it is; Inquisitor Eisenhorn). A static ability of the permanent whose controller may reveal; the abilities that trigger from
 * the reveal ("Whenever you reveal ... this way") are their own sentences. Not read: another count ("the first two cards"), another player ("each opponent", "an opponent"), "each
 * player", a condition, a duration, a different moment ("at the beginning of your draw step"), a card drawn "in your draw step" only, or a longer sentence.
 */
export const STATIC_REVEAL_FIRST_DRAW = defineRule<IrStatic>({
  id: 'static.reveal-first-draw',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 121.1 (Drawing a Card)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['You may reveal the first card you draw each turn as you draw it.'],
  rejects: [
    'You may reveal the first card you draw each turn as you draw it',
    'You may reveal the first card you draw each turn.',
    'You may reveal the first card you draw each turn as you draw it if you control a Swamp.',
    'You may reveal the first two cards you draw each turn as you draw them.',
    'You may reveal the second card you draw each turn as you draw it.',
    'You may reveal the first card you draw during your draw step as you draw it.',
    'You may reveal the first card you draw this turn as you draw it.',
    'You may reveal the first card an opponent draws each turn as they draw it.',
    'Each player may reveal the first card they draw each turn as they draw it.',
    'You may reveal the first card you draw each turn as you draw it and draw a card.',
    'You may reveal the first card you draw each turn as you draw it until end of turn.',
    'You may reveal the first card you draw each turn as you draw it. You may reveal the first card you draw each turn as you draw it.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you may reveal the first card you draw each turn as you draw it\./iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const who = subject('you', 'you', { start: pos, end: pos + 3 }, 'static.reveal-first-draw');
    return {
      ok: true,
      value: statement(
        'static.reveal-first-draw',
        who,
        { kind: 'revealFirstDraw' },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

const COLOR_LETTER: Readonly<Record<string, 'W' | 'U' | 'B' | 'R' | 'G'>> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
};

/**
 * `static.untap-in-others-step`: "Untap all creatures you control during each other player's untap step." (CR 502.3: a permanent untaps in the untap step of
 * its controller; this ability makes the creatures of its controller untap in the untap step of every other player too; stage P68, D-229) and, D-320,
 * "Untap ~ during each other player's untap step." (the permanent itself, the engine's `self`). The creatures are "all creatures you control": another group,
 * "green and/or blue creatures you control" (one or two different colors, at least one of them: Murkfiend Liege) is read too. Another permanent ("Untap target land", "Untap enchanted creature"), another step and a condition are not read.
 */
export const STATIC_UNTAP_IN_OTHERS_STEP = defineRule<IrStatic>({
  id: 'static.untap-in-others-step',
  family: 'static',
  leading: ['untap'],
  cites: ['CR 502.3 (Untap Step)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Untap all creatures you control during each other player's untap step.",
    "Untap ~ during each other player's untap step.",
    'Untap ~ during each other player’s untap step.',
    // Issue 145 (Prop Room): "each creature", the same group as "all creatures".
    "Untap each creature you control during each other player's untap step.",
    // CR 502.3 (Seedborn Muse): every permanent of its controller untaps in the untap step of each other player.
    "Untap all permanents you control during each other player's untap step.",
    // Unwinding Clock: all artifacts of its controller.
    "Untap all artifacts you control during each other player's untap step.",
    // Murkfiend Liege: a creature of at least one of the colors (CR 105.2).
    "Untap all green and/or blue creatures you control during each other player's untap step.",
    "Untap all green creatures you control during each other player's untap step.",
    "Untap all white and/or black creatures you control during each other player's untap step.",
  ],
  rejects: [
    "Untap all green and/or blue creatures you control during each other player's untap step",
    "Untap all green and blue creatures you control during each other player's untap step.",
    "Untap all green or blue creatures you control during each other player's untap step.",
    "Untap all green and/or green creatures you control during each other player's untap step.",
    "Untap all green and/or blue creatures during each other player's untap step.",
    "Untap all green and/or blue permanents you control during each other player's untap step.",
    'Untap all green and/or blue creatures you control during your untap step.',
    "Untap all nongreen creatures you control during each other player's untap step.",
    "Untap all artifacts you control during each other player's untap step",
    "Untap all artifacts during each other player's untap step.",
    "Untap all lands you control during each opponent's untap step.",
    "Untap all artifacts you control during each other player's untap step if you control a Swamp.",
    "Untap each artifact you control during each other player's untap step.",
    "Untap all creatures you control during each other player's untap step",
    "Untap ~ during each other player's untap step",
    "Untap ~ during each other player's untap step if you control a Swamp.",
    "Untap ~ during each player's untap step.",
    "Untap ~ during each opponent's untap step.",
    'Untap ~ during your untap step.',
    "Untap it during each other player's untap step.",
    "Untap enchanted creature during each other player's untap step.",
    "Untap target land during each other player's untap step.",
    "Untap ~ during each other player's untap step and draw a card.",
    "Untap ~ during each other player's upkeep.",
    "Untap ~ during another player's untap step.",
    "Untap all lands you control during each other player's untap step.",
    "Untap all permanents during each other player's untap step.",
    "Untap each permanent you control during each other player's untap step.",
    "Untap all permanents you control during each player's untap step.",
    "Untap all permanents you control during each opponent's untap step.",
    "Untap all creatures you control during each other player's untap step if you control a Swamp.",
    "Untap all creatures during each other player's untap step.",
    'Untap all creatures you control during your untap step.',
    "Untap all creatures you control during each player's untap step.",
    "Untap all creatures you control during each opponent's untap step.",
    "Untap all creatures you control during each other player's upkeep.",
    "Untap each creatures you control during each other player's untap step.",
    "Untap each creature during each other player's untap step.",
    "Untap each creature you control during each other player's untap step if you control a Swamp.",
    "Untap all creature you control during each other player's untap step.",
  ],
  parse: (ctx, pos) => {
    const rule = 'static.untap-in-others-step';
    const tail = /during each other player['’]s untap step\./iu.source;
    // D-320: "Untap ~ during each other player's untap step." (the permanent itself).
    const self = pattern(new RegExp(`untap ~ ${tail}`, 'iu'))(ctx, pos);
    if (self.ok) {
      const at = 'untap '.length;
      const who = subject('self', '~', { start: pos + at, end: pos + at + 1 }, rule);
      return {
        ok: true,
        value: statement(
          rule,
          who,
          { kind: 'untapInOthersStep', self: true },
          { start: pos, end: self.pos },
        ),
        pos: self.pos,
      };
    }
    // Murkfiend Liege: "Untap all green and/or blue creatures you control during each other player's untap step."
    const word = '(white|blue|black|red|green)';
    const colored = pattern(
      new RegExp(`untap all ${word}(?: and/or ${word})? creatures you control ${tail}`, 'iu'),
    )(ctx, pos);
    if (colored.ok) {
      const found = new RegExp(`^untap all ${word}(?: and/or ${word})? creatures `, 'iu').exec(
        ctx.text.slice(pos),
      );
      if (found === null) return fail(ctx, pos);
      const letters: ('W' | 'U' | 'B' | 'R' | 'G')[] = [];
      for (const w of [found[1], found[2]]) {
        const letter = w === undefined ? undefined : COLOR_LETTER[w.toLowerCase()];
        if (w !== undefined && letter === undefined) return fail(ctx, pos);
        if (letter !== undefined) letters.push(letter);
      }
      if (letters.length === 2 && letters[0] === letters[1]) return fail(ctx, pos);
      const at = found[0].length;
      const who = subject(
        'you',
        'you',
        { start: pos + at, end: pos + at + 'you control'.length },
        rule,
      );
      return {
        ok: true,
        value: statement(
          rule,
          who,
          { kind: 'untapInOthersStep', colors: letters },
          { start: pos, end: colored.pos },
        ),
        pos: colored.pos,
      };
    }
    const r = pattern(
      new RegExp(
        `untap (?:all creatures|each creature|all permanents|all artifacts) you control ${tail}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const permanents = /^untap all permanents /iu.test(ctx.text.slice(pos));
    const artifacts = /^untap all artifacts /iu.test(ctx.text.slice(pos));
    const at =
      /^untap (?:all creatures|each creature|all permanents|all artifacts) /iu.exec(
        ctx.text.slice(pos),
      )?.[0].length ?? 0;
    const who = subject(
      'you',
      'you',
      { start: pos + at, end: pos + at + 'you control'.length },
      rule,
    );
    return {
      ok: true,
      value: statement(
        rule,
        who,
        permanents
          ? { kind: 'untapInOthersStep', permanents: true }
          : artifacts
            ? { kind: 'untapInOthersStep', artifacts: true }
            : { kind: 'untapInOthersStep' },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.attack-tax-counters`: "Each creature with one or more counters on it can't attack you or planeswalkers you control unless its controller pays {X}, where X is the
 * number of counters on that creature." (CR 508.1d: a creature that can't attack unless a cost is paid; 508.1h: the total cost is paid as the attackers are declared; 122.1:
 * counters of any kind). Only a creature with a counter is taxed, and it pays {1} for each counter on it: the engine's `attackTax` with `perCounter`. Not read: another count,
 * a kind of counter, a cost that is not {X}, a subject other than each creature with counters, the form without the planeswalkers.
 */
export const STATIC_ATTACK_TAX_COUNTERS = defineRule<IrStatic>({
  id: 'static.attack-tax-counters',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 508.1h (Declare Attackers Step)',
    'CR 122.1 (Counters)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Each creature with one or more counters on it can't attack you or planeswalkers you control unless its controller pays {X}, where X is the number of counters on that creature.",
    'Each creature with one or more counters on it can’t attack you or planeswalkers you control unless its controller pays {X}, where X is the number of counters on that creature.',
  ],
  rejects: [
    "Each creature with one or more counters on it can't attack you or planeswalkers you control unless its controller pays {X}, where X is the number of counters on that creature",
    "Each creature with one or more counters on it can't attack you unless its controller pays {X}, where X is the number of counters on that creature.",
    "Each creature with one or more counters on it can't attack you or planeswalkers you control unless its controller pays {2}, where X is the number of counters on that creature.",
    "Each creature with one or more counters on it can't attack you or planeswalkers you control unless its controller pays {X}, where X is the number of creatures you control.",
    "Each creature with one or more +1/+1 counters on it can't attack you or planeswalkers you control unless its controller pays {X}, where X is the number of counters on that creature.",
    "Each creature can't attack you or planeswalkers you control unless its controller pays {X}, where X is the number of counters on that creature.",
    "Each creature with one or more counters on it can't attack you or planeswalkers you control unless its controller pays {X}{X}, where X is the number of counters on that creature.",
    "Each creature with one or more counters on it can't attack you or planeswalkers you control unless you pay {X}, where X is the number of counters on that creature.",
    "Each creature with one or more counters on it can't block you or planeswalkers you control unless its controller pays {X}, where X is the number of counters on that creature.",
    "Each creature with one or more counters on it can't attack you or planeswalkers you control unless its controller pays {X}, where X is the number of counters on that creature. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /each creature with one or more counters on it can['’]t attack you or planeswalkers you control unless its controller pays \{X\}, where X is the number of counters on that creature\./iy,
    )(ctx, pos);
    if (!head.ok) return head;
    const costNode: IrCost = {
      kind: 'mana',
      symbols: ['1'],
      span: { start: pos, end: head.pos },
      rule: 'static.attack-tax-counters',
    };
    const who = subject(
      'each',
      'creature with one or more counters on it',
      { start: pos, end: pos + 'each creature'.length },
      'static.attack-tax-counters',
      ['creature'],
    );
    const effect: IrStaticEffect = {
      kind: 'attackTax',
      cost: costNode,
      planeswalkers: true,
      perCounter: true,
    };
    return {
      ok: true,
      value: statement('static.attack-tax-counters', who, effect, { start: pos, end: head.pos }),
      pos: head.pos,
    };
  },
});

/**
 * `static.attack-tax-x`: "Creatures can't attack you or planeswalkers you control unless their controller pays {X} for each of those creatures, where X is the number of enchantments you
 * control." (Sphere of Safety; CR 508.1d, 508.1h, 118.12a, 107.3c): the attack tax of `static.attack-tax` with an X the text defines (`amount.where-x`), read as the attackers are declared:
 * the engine's `attackTax` with `times`, {1} paid X times for each attacker. Not read: an X the text does not define, a cost with more than {X}, the form without the planeswalkers.
 */
export const STATIC_ATTACK_TAX_X = defineRule<IrStatic>({
  id: 'static.attack-tax-x',
  family: 'static',
  leading: ['creatures'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 508.1h (Declare Attackers Step)',
    'CR 118.12a (Costs)',
    'CR 107.3c (Numbers and Symbols)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Creatures can't attack you or planeswalkers you control unless their controller pays {X} for each of those creatures, where X is the number of enchantments you control.",
    "Creatures can't attack you or planeswalkers you control unless their controller pays {X} for each of those creatures, where X is the number of creatures you control.",
  ],
  rejects: [
    "Creatures can't attack you or planeswalkers you control unless their controller pays {X} for each of those creatures, where X is the number of enchantments you control",
    "Creatures can't attack you or planeswalkers you control unless their controller pays {X} for each of those creatures.",
    "Creatures can't attack you unless their controller pays {X} for each of those creatures, where X is the number of enchantments you control.",
    "Creatures can't attack you or planeswalkers you control unless their controller pays {2}{X} for each of those creatures, where X is the number of enchantments you control.",
    "Creatures can't attack you or planeswalkers you control unless you pay {X} for each of those creatures, where X is the number of enchantments you control.",
    "Creatures can't attack you or planeswalkers you control unless their controller pays {X} for each creature they control that's attacking you, where X is the number of enchantments you control.",
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /creatures can['’]t attack you or planeswalkers you control unless their controller pays \{X\} for each of those creatures, /iy,
    )(ctx, pos);
    if (!head.ok) return head;
    const amount = family<IrAmount>('amount', { only: ['amount.where-x'] })(ctx, head.pos);
    if (!amount.ok) return amount;
    const end = pattern(/\./y)(ctx, amount.pos);
    if (!end.ok) return end;
    const costNode: IrCost = {
      kind: 'mana',
      symbols: ['1'],
      span: { start: pos, end: head.pos },
      rule: 'static.attack-tax-x',
    };
    const who = subject(
      'each',
      'creatures',
      { start: pos, end: pos + 'creatures'.length },
      'static.attack-tax-x',
      ['creature'],
    );
    const effect: IrStaticEffect = {
      kind: 'attackTax',
      cost: costNode,
      planeswalkers: true,
      times: amount.value,
    };
    return {
      ok: true,
      value: statement('static.attack-tax-x', who, effect, { start: pos, end: end.pos }),
      pos: end.pos,
    };
  },
});

/**
 * `static.look-and-play-lands-from-top`: "You may look at the top card of your library any time, and you may play lands from the top of your library." (CR 401.5, 305.1,
 * 604.1): the two abilities of `static.look-at-top` and `static.play-lands-from-top` in one sentence. Not read: the order reversed, another zone or card kind, a line with more text.
 */
export const STATIC_LOOK_AND_PLAY_LANDS_FROM_TOP = defineRule<IrStatic>({
  id: 'static.look-and-play-lands-from-top',
  family: 'static',
  leading: ['you'],
  cites: ['CR 401.5 (Library)', 'CR 305.1 (Lands)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    'You may look at the top card of your library any time, and you may play lands from the top of your library.',
  ],
  rejects: [
    'You may look at the top card of your library any time, and you may play lands from the top of your library',
    'You may play lands from the top of your library, and you may look at the top card of your library any time.',
    'You may look at the top card of your library any time, and you may cast spells from the top of your library.',
    'You may look at the top card of your library any time, and you may play lands from your graveyard.',
    'You may look at the top card of your library any time and you may play lands from the top of your library.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may look at the top card of your library any time, and you may play lands from the top of your library\./i,
    )(ctx, pos);
    if (!r.ok) return r;
    const who = subject(
      'you',
      'you',
      { start: pos, end: pos + 3 },
      'static.look-and-play-lands-from-top',
    );
    return {
      ok: true,
      value: statement(
        'static.look-and-play-lands-from-top',
        who,
        { kind: 'playLandsFromTopOfLibrary', alsoLook: true },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.play-lands-and-cast-from-top`: "You may play lands and cast spells from the top of your library." (One with the Multiverse; CR 305.1, 601.3, 401.5, 604.1): the two
 * permissions of the top card of the controller's library, `playLandsFromTopOfLibrary` and `castFromTopOfLibrary` of every spell, at the timing and for the costs each has. Not read:
 * a kind of land or of spell, another zone or player, "once during each of your turns", a line with more text (after a condition the sentence is `static.conditional`'s).
 */
export const STATIC_PLAY_LANDS_AND_CAST_FROM_TOP = defineRule<IrStatic>({
  id: 'static.play-lands-and-cast-from-top',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 305.1 (Lands)',
    'CR 601.3 (Casting Spells)',
    'CR 401.5 (Library)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'You may play lands and cast spells from the top of your library.',
    // Crystal Skull, Isu Spyglass (CR 700.6): historic lands and historic spells.
    'You may play historic lands and cast historic spells from the top of your library.',
    // Glarb, Calamity's Augur (CR 202.3, 601.3): the spells are those of a mana value; the lands are any land.
    'You may play lands and cast spells with mana value 4 or greater from the top of your library.',
    'You may play lands and cast spells with mana value 3 or less from the top of your library.',
    // Traveling Chocobo (CR 205.3m): the spells are those of one creature type.
    'You may play lands and cast Bird spells from the top of your library.',
    // Case of the Locked Hothouse (CR 401.5): with "look at the top card ... any time" before it, and spells of two card types.
    'You may look at the top card of your library any time, and you may play lands and cast creature and enchantment spells from the top of your library.',
  ],
  rejects: [
    'You may play lands and cast spells from the top of your library',
    'You may play lands and cast spells with mana value 4 or greater from the top of your library',
    'You may play lands and cast spells with power 4 or greater from the top of your library.',
    'You may play lands and cast spells with mana value greater than 4 from the top of your library.',
    'You may play lands with mana value 4 or greater and cast spells from the top of your library.',
    'You may play lands and cast creature spells from the top of your library.',
    'You may play lands and cast Birds spells from the top of your library.',
    'You may play lands and cast Bird spells with mana value 3 or less from the top of your library.',
    'You may play Forests and cast spells from the top of your library.',
    'You may play lands and cast spells from your graveyard.',
    "You may play lands and cast spells from the top of an opponent's library.",
    'You may play lands and cast spells from the top of your library this turn.',
    'You may play lands and cast spells from the top of your library. Draw a card.',
    'You may cast spells and play lands from the top of your library.',
    'You may play historic lands and cast spells from the top of your library.',
    'You may play historic lands and cast historic spells from your graveyard.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.play-lands-and-cast-from-top';
    // Case of the Locked Hothouse: the same permissions of two card types, said after "you may look at the top card ... any time".
    const typed = pattern(
      /you may look at the top card of your library any time, and you may play lands and cast creature and enchantment spells from the top of your library\.(?!\s*\S)/iu,
    )(ctx, pos);
    if (typed.ok) {
      return {
        ok: true,
        value: statement(
          id,
          subject('you', 'you', { start: pos, end: pos + 3 }, id),
          {
            kind: 'playLandsFromTopOfLibrary',
            alsoLook: true,
            alsoCast: true,
            castSpells: {
              anyOf: [
                { types: ['creature'], raw: 'creature' },
                { types: ['enchantment'], raw: 'enchantment' },
              ],
              raw: 'creature and enchantment spells',
            },
          },
          { start: pos, end: typed.pos },
        ),
        pos: typed.pos,
      };
    }
    // Crystal Skull, Isu Spyglass (CR 700.6): historic lands and historic spells alone.
    const historic = pattern(
      /you may play historic lands and cast historic spells from the top of your library\.(?!\s*\S)/iu,
    )(ctx, pos);
    if (historic.ok) {
      return {
        ok: true,
        value: statement(
          id,
          subject('you', 'you', { start: pos, end: pos + 3 }, id),
          {
            kind: 'playLandsFromTopOfLibrary',
            alsoCast: true,
            castSpells: { historic: true, raw: 'historic spells' },
            lands: { types: ['land'], historic: true, raw: 'historic lands' },
          },
          { start: pos, end: historic.pos },
        ),
        pos: historic.pos,
      };
    }
    const oneType = sequence(
      literal('you may play lands and cast '),
      satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
      pattern(/ spells from the top of your library\.(?!\s*\S)/iu),
    )(ctx, pos);
    if (oneType.ok) {
      const { subtype } = oneType.value[1];
      return {
        ok: true,
        value: statement(
          id,
          subject('you', 'you', { start: pos, end: pos + 3 }, id),
          {
            kind: 'playLandsFromTopOfLibrary',
            alsoCast: true,
            castSpells: { subtypes: [subtype], raw: `${subtype} spells` },
          },
          { start: pos, end: oneType.pos },
        ),
        pos: oneType.pos,
      };
    }
    const head = pattern(/you may play lands and cast spells/iu)(ctx, pos);
    if (!head.ok) return head;
    // Glarb, Calamity's Augur (CR 202.3): "spells with mana value 4 or greater", a comparison of the spells only.
    const compared = optional(comparisonSuffix(['manaValue']), undefined)(ctx, head.pos);
    if (!compared.ok) return compared;
    const r = pattern(/ from the top of your library\.(?!\s*\S)/iu)(ctx, compared.pos);
    if (!r.ok) return r;
    const who = subject('you', 'you', { start: pos, end: pos + 3 }, id);
    const castSpells =
      compared.value === undefined
        ? undefined
        : withComparison(
            { raw: ctx.text.slice(head.pos - 'spells'.length, compared.pos) },
            compared.value,
          );
    return {
      ok: true,
      value: statement(
        id,
        who,
        {
          kind: 'playLandsFromTopOfLibrary',
          alsoCast: true,
          ...(castSpells === undefined ? {} : { castSpells }),
        },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.play-historic-from-top-once`: "Once each turn, you may play a historic land or cast a historic spell from the top of your library. When you do, create a Food
 * token." (The Fourth Doctor; CR 305.1, 601.3, 401.5, 700.6, 603.12). The engine's `playFromLibraryTopOnceEachTurn`.
 */
export const STATIC_PLAY_HISTORIC_FROM_TOP_ONCE = defineRule<IrStatic>({
  id: 'static.play-historic-from-top-once',
  family: 'static',
  leading: ['once'],
  cites: [
    'CR 305.1 (Lands)',
    'CR 601.3 (Casting Spells)',
    'CR 401.5 (Library)',
    'CR 700.6 (General)',
    'CR 603.12 (Handling Triggered Abilities)',
  ],
  examples: [
    'Once each turn, you may play a historic land or cast a historic spell from the top of your library. When you do, create a Food token.',
  ],
  rejects: [
    'Once each turn, you may play a historic land or cast a historic spell from the top of your library.',
    'Once each turn, you may play a land or cast a spell from the top of your library. When you do, create a Food token.',
    'Once each turn, you may play a historic land or cast a historic spell from your graveyard. When you do, create a Food token.',
    'Once each turn, you may play a historic land or cast a historic spell from the top of your library. When you do, create a Food token. Draw a card.',
    'You may play a historic land or cast a historic spell from the top of your library. When you do, create a Food token.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.play-historic-from-top-once';
    const r = pattern(
      /once each turn, you may play a historic land or cast a historic spell from the top of your library\. when you do, create a food token\.(?!\s*\S)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const who = subject('you', 'you', { start: pos, end: pos }, id);
    return {
      ok: true,
      value: statement(
        id,
        who,
        { kind: 'playFromTopOnce', createsToken: 'Food' },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

const LIFE_ID = 'static.play-lands-and-cast-from-top-for-life';

/**
 * `static.play-lands-and-cast-from-top-for-life`: "You may play lands and cast spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than
 * pay its mana cost." (Bolas's Citadel; CR 305.1, 601.3, 401.5, 118.9, 119.4, 202.3, 604.1): the permission to play lands from the top card of the controller's library, and to cast every
 * spell there for the alternative cost of paying life equal to its mana value (never for its mana cost), at the timing of its types and in any turn. The engine's
 * `playLandsFromTopOfLibrary` and `castOnceEachTurn` with `unlimited`. Not read: a kind of land or of spell, another zone, "lose" for "pay", another amount of life, a line with more text.
 */
export const STATIC_PLAY_LANDS_AND_CAST_FROM_TOP_FOR_LIFE = defineRule<IrStatic>({
  id: LIFE_ID,
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 305.1 (Lands)',
    'CR 601.3 (Casting Spells)',
    'CR 401.5 (Library)',
    'CR 118.9 (Costs)',
    'CR 119.4 (Life)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'You may play lands and cast spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.',
  ],
  rejects: [
    'You may play lands and cast spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost',
    'You may play lands and cast spells from the top of your library. If you cast a spell this way, pay 2 life rather than pay its mana cost.',
    'You may play lands and cast spells from the top of your library. If you cast a spell this way, you lose life equal to its mana value rather than pay its mana cost.',
    'You may play lands and cast creature spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.',
    'You may play lands and cast spells from your graveyard. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.',
    'You may play lands and cast spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost. Draw a card.',
    'You may play lands and cast spells from the top of your library.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may play lands and cast spells from the top of your library\. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost\.(?!\s*\S)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const who = subject('you', 'you', { start: pos, end: pos + 3 }, LIFE_ID);
    return {
      ok: true,
      value: statement(
        LIFE_ID,
        who,
        { kind: 'playLandsFromTopOfLibrary', alsoCastForLife: true },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.activate-as-though-haste`: "You may activate abilities of creatures you control as though those creatures had haste." (issue 345, Thousand-Year Elixir; CR 702.10b, 302.6,
 * 604.1: the creatures' abilities with {T} or {Q} in the cost are not held back by summoning sickness; attacking is not an activation). Not read: another group of creatures, "as
 * though they had haste" of a spell, a line with more text.
 */
export const STATIC_ACTIVATE_AS_THOUGH_HASTE = defineRule<IrStatic>({
  id: 'static.activate-as-though-haste',
  family: 'static',
  leading: ['you'],
  cites: ['CR 702.10b (Haste)', 'CR 302.6 (Creatures)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    'You may activate abilities of creatures you control as though those creatures had haste.',
  ],
  rejects: [
    'You may activate abilities of creatures you control as though those creatures had haste',
    'You may activate abilities of creatures as though those creatures had haste.',
    'You may activate abilities of creatures you control as though they had haste.',
    'You may activate abilities of creatures your opponents control as though those creatures had haste.',
    'You may activate abilities of artifacts you control as though those artifacts had haste.',
    'You may activate loyalty abilities of creatures you control as though those creatures had haste.',
    'Creatures you control have haste.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may activate abilities of creatures you control as though those creatures had haste\./i,
    )(ctx, pos);
    if (!r.ok) return r;
    const who = subject(
      'you',
      'you',
      { start: pos, end: pos + 3 },
      'static.activate-as-though-haste',
    );
    return {
      ok: true,
      value: statement(
        'static.activate-as-though-haste',
        who,
        { kind: 'activateAsThoughHaste' },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.loyalty-activation-limit`: "You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once." (CR 606.3: a loyalty
 * ability is activated only if no player has activated a loyalty ability of that permanent this turn; the static ability allows a second activation). The planeswalkers of the
 * controller, two activations. Not read: another number ("three times"), another set of planeswalkers (all, an opponent's), a line with more text.
 */
export const STATIC_LOYALTY_ACTIVATION_LIMIT = defineRule<IrStatic>({
  id: 'static.loyalty-activation-limit',
  family: 'static',
  leading: ['you'],
  cites: ['CR 606.3 (Loyalty Abilities)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    'You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once.',
  ],
  rejects: [
    'You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once',
    'You may activate the loyalty abilities of planeswalkers you control three times each turn rather than only once.',
    'You may activate the loyalty abilities of planeswalkers twice each turn rather than only once.',
    'You may activate the loyalty abilities of planeswalkers your opponents control twice each turn rather than only once.',
    'You may activate the loyalty abilities of creatures you control twice each turn rather than only once.',
    'You may activate loyalty abilities of planeswalkers you control as though they had haste.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once\./i,
    )(ctx, pos);
    if (!r.ok) return r;
    const who = subject(
      'you',
      'you',
      { start: pos, end: pos + 3 },
      'static.loyalty-activation-limit',
    );
    return {
      ok: true,
      value: statement(
        'static.loyalty-activation-limit',
        who,
        { kind: 'loyaltyActivationLimit', timesEachTurn: 2 },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.boast-activation-limit`: "Creatures you control can boast twice during each of your turns rather than once." (Birgi, God of Storytelling; CR 702.142a: Boast is "activate only if
 * this creature attacked this turn and only once each turn"; CR 702.142b: to boast is to activate a Boast ability). The creatures of the controller, two activations, during the
 * controller's turns. Not read: another number, another set of creatures, "each turn", a line with more text.
 */
export const STATIC_BOAST_ACTIVATION_LIMIT = defineRule<IrStatic>({
  id: 'static.boast-activation-limit',
  family: 'static',
  leading: ['creatures'],
  cites: [
    'CR 702.142a (Boast)',
    'CR 702.142b (Boast)',
    'CR 602.5b (Activating Activated Abilities)',
  ],
  examples: ['Creatures you control can boast twice during each of your turns rather than once.'],
  rejects: [
    'Creatures you control can boast twice during each of your turns rather than once',
    'Creatures you control can boast three times during each of your turns rather than once.',
    'Creatures can boast twice during each of your turns rather than once.',
    'Creatures your opponents control can boast twice during each of your turns rather than once.',
    'Creatures you control can boast twice each turn rather than once.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.boast-activation-limit';
    const r = pattern(
      /creatures you control can boast twice during each of your turns rather than once\./i,
    )(ctx, pos);
    if (!r.ok) return r;
    const who = subject(
      'you',
      'you',
      { start: pos, end: pos + 'creatures you control'.length },
      id,
    );
    return {
      ok: true,
      value: statement(
        id,
        who,
        { kind: 'boastActivationLimit', timesEachTurn: 2 },
        { start: pos, end: r.pos },
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.spells-have-ripple`: "Spells you cast have ripple 4." (Thrumming Stone; CR 702.60a). Lowered to the trigger ripple is: "whenever you cast a spell, you may reveal the top four cards of
 * your library; you may cast any of them with the same name as that spell without paying their mana costs; the rest go to the bottom in any order". Not read: another subject, a number that is
 * not a digit, a second sentence.
 */
export const STATIC_SPELLS_HAVE_RIPPLE = defineRule<IrStatic>({
  id: 'static.spells-have-ripple',
  family: 'static',
  leading: ['spells'],
  cites: ['CR 702.60a (Ripple)', 'CR 608.2g (Resolving Spells and Abilities)'],
  examples: ['Spells you cast have ripple 4.'],
  rejects: [
    'Spells you cast have ripple 4',
    'Spells your opponents cast have ripple 4.',
    'Spells you cast have ripple X.',
    'Creature spells you cast have ripple 4.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/spells you cast have ripple ([1-9])\./iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: pos + 'spells'.length };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: {
          kind: 'noun',
          det: 'self',
          filter: { raw: '~' },
          upTo: false,
          plural: false,
          other: false,
          span,
          rule: 'static.spells-have-ripple',
        },
        effects: [{ kind: 'spellsHaveRipple', count: Number(r.value[1]) }],
        span: { start: pos, end: r.pos },
        rule: 'static.spells-have-ripple',
      },
      pos: r.pos,
    };
  },
});

export const PLAY_RULE_STATIC_RULES = [
  STATIC_SPELLS_HAVE_RIPPLE,
  STATIC_BOAST_ACTIVATION_LIMIT,
  STATIC_ADDITIONAL_LAND,
  STATIC_LOOK_AT_TOP,
  STATIC_REVEAL_TOP,
  STATIC_DRAW_FROM_BOTTOM,
  STATIC_PLAY_LANDS_FROM_TOP,
  STATIC_PLAY_LANDS_FROM_GRAVEYARD,
  STATIC_PLAY_EXILED_BY_YOU_WITH_COUNTERS,
  STATIC_PLAY_OWNED_EXILED_WITH_COUNTERS,
  STATIC_GRAVEYARD_PLAY_EACH_TYPE,
  STATIC_LOOK_AND_PLAY_LANDS_FROM_TOP,
  STATIC_PLAY_LANDS_AND_CAST_FROM_TOP,
  STATIC_PLAY_LANDS_AND_CAST_FROM_TOP_FOR_LIFE,
  STATIC_PLAY_HISTORIC_FROM_TOP_ONCE,
  STATIC_ACTIVATE_AS_THOUGH_HASTE,
  STATIC_LOYALTY_ACTIVATION_LIMIT,
  STATIC_ATTACK_TAX,
  STATIC_ATTACK_TAX_COUNTERS,
  STATIC_ATTACK_TAX_X,
  STATIC_OPTIONAL_UNTAP,
  STATIC_REVEAL_FIRST_DRAW,
  STATIC_UNTAP_IN_OTHERS_STEP,
];
