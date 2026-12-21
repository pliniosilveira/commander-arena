/**
 * Conditions of the Vraska deck (stage P49, D-206): "at least four mana was spent to cast it" (CR 601.2h), "a card left your graveyard this turn"
 * (CR 400.7) and "~ was cast from a graveyard" (CR 601.2a). Each is read as the intervening "if" of a triggered ability or as the condition of an
 * "if" sentence of a spell; the engine refuses where no spell, event or source exists to ask.
 */
import { fail, map, optional, pattern, sequence } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY, permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.mana-spent-at-least`: "at least four mana was spent to cast it" (CR 601.2h: the mana paid for the spell's cost, which the engine counts as the
 * spell is cast; D-183). "It" is the spell that caused a cast trigger. The engine's `manaSpentAtLeast`. Not read: "at most", a mana of a kind ("at least
 * {R}{R} was spent"), another spell ("to cast this spell"), the plural verb.
 */
export const CONDITION_MANA_SPENT_AT_LEAST = defineRule<IrCondition>({
  id: 'condition.mana-spent-at-least',
  family: 'condition',
  leading: ['at'],
  cites: ['CR 601.2h (Casting Spells)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'at least four mana was spent to cast it',
    'at least 4 mana was spent to cast it',
    'at least two mana was spent to cast it',
  ],
  rejects: [
    'at least four mana was spent to cast it.',
    'at most four mana was spent to cast it',
    'at least four mana were spent to cast it',
    'at least {R}{R} was spent to cast it',
    'at least four mana was spent to cast this spell',
    'at least four mana was spent',
    'at least four was spent to cast it',
    'at least zero mana was spent to cast it',
  ],
  parse: (ctx, pos) => {
    const lead = pattern(/at least /iu)(ctx, pos);
    if (!lead.ok) return lead;
    const n = quantity(ctx, lead.pos);
    if (!n.ok) return n;
    if (n.value < 1) return fail(ctx, pos);
    const tail = spanned(pattern(/ mana was spent to cast it(?![\p{L}\p{N}])/iu))(ctx, n.pos);
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'manaSpentAtLeast', count: n.value },
        span: { start: pos, end: tail.pos },
        rule: 'condition.mana-spent-at-least',
      },
      pos: tail.pos,
    };
  },
});

/**
 * `condition.card-left-graveyard`: "a card left your graveyard this turn" (CR 400.7: the turn log of cards that left a graveyard, to any zone). The
 * engine's `cardLeftYourGraveyard`, read as the event happens and again as the ability resolves (CR 603.4). Not read: another player's graveyard, a
 * count ("two or more cards"), another time ("last turn"). With one card type before "card" ("a creature card", Syrix), only a card of that type counts.
 */
export const CONDITION_CARD_LEFT_GRAVEYARD = defineRule<IrCondition>({
  id: 'condition.card-left-graveyard',
  family: 'condition',
  leading: ['a'],
  cites: ['CR 400.7 (General)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'a card left your graveyard this turn',
    'a creature card left your graveyard this turn',
  ],
  rejects: [
    'a card left your graveyard this turn.',
    'a card left a graveyard this turn',
    "a card left an opponent's graveyard this turn",
    'a creature or artifact card left your graveyard this turn',
    'a land creature card left your graveyard this turn',
    'two cards left your graveyard this turn',
    'a card left your graveyard',
    'a card leaves your graveyard this turn',
    'a card left your hand this turn',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /a (?:(artifact|creature|enchantment|instant|land|planeswalker|sorcery) )?card left your graveyard this turn(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const type = /^a (\w+) card/iu.exec(ctx.text.slice(pos, r.pos))?.[1]?.toLowerCase();
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'cardLeftYourGraveyard', ...(type === undefined ? {} : { types: [type] }) },
        span: { start: pos, end: r.pos },
        rule: 'condition.card-left-graveyard',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.descended-this-turn`: "you descended this turn" (Enterprising Scallywag): a permanent card was put into your graveyard from anywhere this turn (the
 * keyword action's rule text is not checked here; CR 603.4, 404.1). The engine's `descendedThisTurn`, read as the event happens and again as the ability resolves. Not read:
 * another player ("an opponent descended"), a count, another time, "descended" with no "this turn".
 */
export const CONDITION_DESCENDED_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.descended-this-turn',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 603.4 (Handling Triggered Abilities)', 'CR 404.1 (Graveyard)'],
  examples: ['you descended this turn'],
  rejects: [
    'you descended this turn.',
    'an opponent descended this turn',
    'you descended',
    'you descended twice this turn',
    'you descended last turn',
    'you have descended this turn',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/you descended this turn(?![\p{L}\p{N}])/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'descendedThisTurn' },
        span: { start: pos, end: r.pos },
        rule: 'condition.descended-this-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.card-put-into-graveyard-this-turn`: "a creature card was put into your graveyard from anywhere this turn" (Raphael, Fiendish Savior; CR 404.1, 400.7, 603.4): a card of
 * that card type the controller owns went to their graveyard from any zone since the turn began (a token is not a card). The engine's `descendedThisTurn` with `types`, read from
 * the turn log as the event happens and again as the ability resolves. Not read: "a card" with no type, two types, another player's graveyard, a count, another zone than "anywhere",
 * another time.
 */
export const CONDITION_CARD_PUT_INTO_GRAVEYARD_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.card-put-into-graveyard-this-turn',
  family: 'condition',
  leading: ['a', 'an'],
  cites: ['CR 404.1 (Graveyard)', 'CR 400.7 (General)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'a creature card was put into your graveyard from anywhere this turn',
    'an artifact card was put into your graveyard from anywhere this turn',
  ],
  rejects: [
    'a creature card was put into your graveyard from anywhere this turn.',
    'a card was put into your graveyard from anywhere this turn',
    'a creature or artifact card was put into your graveyard from anywhere this turn',
    "a creature card was put into an opponent's graveyard from anywhere this turn",
    'a creature card was put into your graveyard from your hand this turn',
    'a creature card was put into your graveyard from anywhere',
    'two creature cards were put into your graveyard from anywhere this turn',
    'an creature card was put into your graveyard from anywhere this turn',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /(?:a (artifact|creature|enchantment|instant|land|planeswalker|sorcery|battle)|an (artifact|enchantment|instant)) card was put into your graveyard from anywhere this turn(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const type = /^an? (\w+) card/iu.exec(ctx.text.slice(pos, r.pos))?.[1]?.toLowerCase();
    if (type === undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'descendedThisTurn', types: [type] },
        span: { start: pos, end: r.pos },
        rule: 'condition.card-put-into-graveyard-this-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.cast-from-graveyard`: "~ was cast from a graveyard" (CR 601.2a, 603.4; the card's own name or "this spell" reads as `~`): the spell the
 * text belongs to was cast from a graveyard (with Flashback or any other permission). The engine's `castFromZone` of the graveyard. Not read: another
 * zone, "from your graveyard" (the zone is the owner's graveyard either way, but the words are not those of the card), another spell ("that spell").
 */
export const CONDITION_CAST_FROM_GRAVEYARD = defineRule<IrCondition>({
  id: 'condition.cast-from-graveyard',
  family: 'condition',
  leading: ['~'],
  cites: ['CR 601.2a (Casting Spells)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: ['~ was cast from a graveyard'],
  rejects: [
    '~ was cast from a graveyard.',
    '~ was cast from your graveyard',
    '~ was cast from exile',
    '~ was cast from your hand',
    '~ was cast',
    '~ was not cast from a graveyard',
    '~ was cast from a graveyard or exile',
    'that spell was cast from a graveyard',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/~ was cast from a graveyard(?![\p{L}\p{N}])(?! or)/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'castFromZone', zone: 'graveyard' },
        span: { start: pos, end: r.pos },
        rule: 'condition.cast-from-graveyard',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.cast-from-hand`: "~ was cast from your hand" (CR 601.2a, 603.4, 702.88a: Transpose's "If this spell was cast from your hand"; the card's own name or "this spell" reads as `~`):
 * the spell the text belongs to was cast from its caster's hand. The engine's `castFromZone` of the hand; "~ wasn't cast from your hand" (Twinned Vision) is its `not`. Not read: another zone,
 * "a hand", "their hand", "was not cast from your hand", another spell ("that spell").
 */
export const CONDITION_CAST_FROM_HAND = defineRule<IrCondition>({
  id: 'condition.cast-from-hand',
  family: 'condition',
  leading: ['~'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 702.88a (Rebound)',
  ],
  examples: [
    '~ was cast from your hand',
    // Twinned Vision (CR 601.2a, 702.34a): the negative, a spell cast from anywhere else (Flashback's graveyard) or a copy, which was not cast (CR 707.10).
    "~ wasn't cast from your hand",
    '~ wasn’t cast from your hand',
  ],
  rejects: [
    '~ was cast from your hand.',
    "~ wasn't cast from your hand or exile",
    "~ wasn't cast from your graveyard",
    '~ was cast from a hand',
    '~ was cast from their hand',
    '~ was cast from exile',
    '~ was cast from your graveyard',
    '~ was not cast from your hand',
    '~ was cast from your hand or exile',
    'that spell was cast from your hand',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/~ (was|wasn['’]t) cast from your hand(?![\p{L}\p{N}])(?! or)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const cast: IrCondition = {
      kind: 'condition',
      test: { kind: 'castFromZone', zone: 'hand' },
      span,
      rule: 'condition.cast-from-hand',
    };
    if (r.value.value[1]?.toLowerCase() === 'was') return { ok: true, value: cast, pos: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'not', term: cast },
        span,
        rule: 'condition.cast-from-hand',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.cast-from-exile`: "~ was cast from exile" (CR 601.2a, 603.4, 702.143a (Foretell): "If this spell was cast from exile" on a foretold or otherwise exile-cast spell; the card's own name or
 * "this spell" reads as `~`): the spell the text belongs to was cast from exile. The engine's `castFromZone` of exile. Not read: another zone, "from your exile", "was not cast from exile",
 * another spell ("that spell").
 */
export const CONDITION_CAST_FROM_EXILE = defineRule<IrCondition>({
  id: 'condition.cast-from-exile',
  family: 'condition',
  leading: ['~'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 702.143a (Foretell)',
  ],
  examples: ['~ was cast from exile'],
  rejects: [
    '~ was cast from exile.',
    '~ was cast from your exile',
    '~ was cast from a graveyard',
    '~ was cast from your hand',
    '~ was cast',
    '~ was not cast from exile',
    '~ was cast from exile or your hand',
    'that spell was cast from exile',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/~ was cast from exile(?![\p{L}\p{N}])(?! or)/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'castFromZone', zone: 'exile' },
        span: { start: pos, end: r.pos },
        rule: 'condition.cast-from-exile',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.it-targets`: "it targets a tapped creature" (CR 601.2c, 601.2f, stage P50, D-207: the targets are chosen before the cost is determined): the
 * spell the text belongs to has a chosen target that is a permanent of this kind. The engine's `spellTargets`, read as the total cost is determined. Not
 * read: a player ("it targets you"), a count, a plural, "it doesn't target", another spell.
 */
export const CONDITION_IT_TARGETS = defineRule<IrCondition>({
  id: 'condition.it-targets',
  family: 'condition',
  leading: ['it'],
  cites: ['CR 601.2c (Casting Spells)', 'CR 601.2f (Casting Spells)'],
  examples: [
    'it targets a tapped creature',
    'it targets a creature',
    'it targets an artifact',
    // Danitha deck (D-408, CR 903.3): a commander is a card a player designated.
    'it targets a commander',
    'it targets a creature commander',
    // Bitter Downfall (CR 120.3): a creature dealt damage this turn.
    'it targets a creature that was dealt damage this turn',
    // Savage Stomp (CR 601.2c, 109.4): a target the spell's controller controls.
    'it targets a Dinosaur you control',
    'it targets a creature you control',
    // Wayta (CR 601.2c, 602.2b): at least two of the targets.
    'it targets two creatures you control',
  ],
  rejects: [
    'it targets two creatures',
    'it targets two creatures an opponent controls',
    'it targets two creature you control',
    'it targets three creatures you control',
    'it targets a creature an opponent controls',
    'it targets a creature you don’t control',
    'it targets a tapped creature.',
    'it targets tapped creatures',
    'it targets a player',
    "it doesn't target a creature",
    'it targets',
    'it targets commanders',
    'it targets your commander',
    'it targets a commander you control',
    'it targets a nonland commander',
    'it targets a creature that was dealt damage',
    'it targets a creature that was dealt damage this turn or last turn',
    'it targets a creature that was dealt combat damage this turn',
    'it targets a creature that dealt damage this turn',
    'it targets creatures that were dealt damage this turn',
  ],
  parse: (ctx, pos) => {
    // D-408 (CR 903.3): "it targets a commander", "it targets a creature commander": the commander is a card, wherever it is; the engine's `commander: true`.
    const commander = spanned(
      pattern(new RegExp(`it targets an? (creature )?commander${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (commander.ok) {
      const m = commander.value.value;
      const noun: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: {
          ...(m[1] === undefined ? {} : { types: ['creature'] }),
          commander: true,
          raw: m[0].slice('it targets '.length).toLowerCase(),
        },
        upTo: false,
        plural: false,
        other: false,
        span: commander.value.span,
        rule: 'condition.it-targets',
      };
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'spellTargets', noun },
          span: { start: pos, end: commander.pos },
          rule: 'condition.it-targets',
        },
        pos: commander.pos,
      };
    }
    // Wayta (CR 601.2c, 602.2b): "it targets two creatures you control": at least that many of the chosen targets are permanents of this kind, which the ability's controller controls.
    const two = sequence(
      pattern(/it targets two /iu),
      map(spanned(map(permanentPhrase(true, 'all'), withoutZone)), (p) => p),
    )(ctx, pos);
    if (two.ok) {
      const phrase = two.value[1];
      if (phrase.value.controller !== 'you') return fail(ctx, pos);
      const noun: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: phrase.value,
        upTo: false,
        plural: true,
        other: false,
        span: phrase.span,
        rule: 'condition.it-targets',
      };
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'spellTargets', noun, count: 2 },
          span: { start: pos, end: two.pos },
          rule: 'condition.it-targets',
        },
        pos: two.pos,
      };
    }
    const r = sequence(
      pattern(/it targets an? /iu),
      map(spanned(map(permanentPhrase(false, 'all'), withoutZone)), (p) => p),
      // Bitter Downfall (CR 120.3, 601.2c): "that was dealt damage this turn", read from the turn log as the cost is determined.
      optional(
        map(pattern(new RegExp(` that was dealt damage this turn${BOUNDARY}`, 'iu')), () => true),
        false,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const phrase = r.value[1];
    // Savage Stomp (CR 601.2c, 109.4): "it targets a Dinosaur you control": the target is a permanent of the spell's controller. Another controller is not read.
    if (phrase.value.controller !== undefined && phrase.value.controller !== 'you') {
      return fail(ctx, pos);
    }
    if (r.value[2]) phrase.value = { ...phrase.value, dealtDamageThisTurn: true };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: phrase.value,
      upTo: false,
      plural: false,
      other: false,
      span: phrase.span,
      rule: 'condition.it-targets',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'spellTargets', noun },
        span: { start: pos, end: r.pos },
        rule: 'condition.it-targets',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.mana-from-type-spent`: "three or more mana from creatures was spent to cast it" (Inga and Esika, issue 1125; CR 601.2h, 106.3): of the mana paid for the cost of the
 * spell that caused a cast trigger, at least N came from sources of one card type (the types the source had as it made the mana). The engine's `manaSpentAtLeast` with `fromType`.
 * Not read: another card type than creatures or artifacts, a subtype ("from Treasures"), "fewer", "at most", the plural verb, "this spell", zero.
 */
export const CONDITION_MANA_FROM_TYPE_SPENT = defineRule<IrCondition>({
  id: 'condition.mana-from-type-spent',
  family: 'condition',
  leading: [],
  cites: [
    'CR 601.2h (Casting Spells)',
    'CR 106.3 (Mana)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    'three or more mana from creatures was spent to cast it',
    'two or more mana from artifacts was spent to cast it',
  ],
  rejects: [
    'three or fewer mana from creatures was spent to cast it',
    'three or more mana from creatures were spent to cast it',
    'three or more mana from Treasures was spent to cast it',
    'three or more mana from lands was spent to cast it',
    'three or more mana from creatures was spent to cast this spell',
    'zero or more mana from creatures was spent to cast it',
    'three or more mana from creatures was spent',
  ],
  parse: (ctx, pos) => {
    const n = quantity(ctx, pos);
    if (!n.ok) return n;
    if (n.value < 1) return fail(ctx, pos);
    const tail = spanned(
      pattern(/ or more mana from (creatures|artifacts) was spent to cast it(?![\p{L}\p{N}])/iu),
    )(ctx, n.pos);
    if (!tail.ok) return tail;
    const word = tail.value.value[1]?.toLowerCase();
    const fromType = word === 'creatures' ? 'creature' : 'artifact';
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'manaSpentAtLeast', count: n.value, fromType },
        span: { start: pos, end: tail.pos },
        rule: 'condition.mana-from-type-spent',
      },
      pos: tail.pos,
    };
  },
});

export const VRASKA_CONDITION_RULES = [
  CONDITION_IT_TARGETS,
  CONDITION_MANA_SPENT_AT_LEAST,
  CONDITION_MANA_FROM_TYPE_SPENT,
  CONDITION_CARD_LEFT_GRAVEYARD,
  CONDITION_DESCENDED_THIS_TURN,
  CONDITION_CARD_PUT_INTO_GRAVEYARD_THIS_TURN,
  CONDITION_CAST_FROM_GRAVEYARD,
  CONDITION_CAST_FROM_HAND,
  CONDITION_CAST_FROM_EXILE,
];
