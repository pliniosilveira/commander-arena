/**
 * Trigger rules of the Vraska EDHREC deck (stage P65, D-218): "Whenever one or more creatures attack" and "... artifact creatures you control attack"
 * (CR 508.1, 603.2c), "Whenever one or more tokens you control enter" (CR 603.2c, 603.6a) and "Whenever you cast or copy an instant or sorcery spell"
 * (Magecraft, CR 707.10, 601.2i).
 */

import { CREATURE_TYPES } from '@commander-arena/engine';
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun, IrTrigger } from '../../ir/types';
import { permanentPhrase, spellPhrase, withoutZone } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { makeNoun, youNoun } from './subjects';

/**
 * `trigger.attack-one-or-more`: "one or more creatures attack" (any player declares them) and "one or more artifact creatures you control attack" (CR 508.1,
 * 603.2c: the attackers are declared together and the ability triggers once for the declaration, however many creatures it holds). The engine's `attackBatch` with
 * `atLeast` 1: `who` is "any" for the first form and "you" for the second, whose kind of creature is the filter. Not read: a number, a controller other than
 * "you", a choice of types, "attacks", "attack you", another verb.
 */
export const TRIGGER_ATTACK_ONE_OR_MORE = defineRule<IrTrigger>({
  id: 'trigger.attack-one-or-more',
  family: 'trigger',
  leading: ['one'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: [
    'one or more creatures attack',
    'one or more artifact creatures you control attack',
    'one or more Angels you control attack',
    'one or more Demons you control attack a player',
    'one or more Dragons you control attack an opponent',
    'one or more goaded creatures attack',
    'one or more tokens you control attack a player',
    'one or more creature tokens you control attack',
    'one or more Devils you control attack one or more players',
  ],
  rejects: [
    'one or more goaded creatures attack a player',
    'one or more creatures attack you',
    'one or more creatures attacks',
    'one or more artifact creatures attack',
    'one or more artifact creatures your opponents control attack',
    'one or more creatures you control or planeswalkers attack',
    'two or more creatures attack',
    'one creature attacks',
    'one or more creatures you control attacked',
    'one or more',
    'one or more creatures attack a player',
    'one or more artifact creatures attack a player',
    'one or more Demons you control attack a player and',
    'one or more Demons you control attack a player or',
    'one or more Demons you control attack a players',
    'one or more Dragons you control attack an opponents',
    'one or more Dragons you control attack an opponent and',
    'one or more Dragons you control attack an opponent or',
    'one or more Dragons attack an opponent',
    'one or more creatures attack an opponent',
    'one or more tokens attack',
    'one or more tokens you control attack a player and',
    'one or more Devils attack one or more players',
    'one or more Devils you control attack one or more players and',
    'one or more Devils you control attack one or more players or',
    'one or more Devils you control attack one or more player',
    'one or more Devils you control attack two or more players',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.attack-one-or-more';
    const lead = literal('one or more ')(ctx, pos);
    if (!lead.ok) return lead;
    // Neyali, Suns' Vanguard (CR 111.1): "one or more tokens you control attack a player"; the kind of token is read only when no other reading of the phrase fits.
    const phrase = spanned(
      map(choice(permanentPhrase(true, 'all'), permanentPhrase(true, 'all', true)), withoutZone),
    )(ctx, lead.pos);
    if (!phrase.ok) return phrase;
    const verb = pattern(/ attack(?![\p{L}\p{N}])(?!\s+(?:you|or|and)(?![\p{L}\p{N}]))/iu)(
      ctx,
      phrase.pos,
    );
    if (!verb.ok) return verb;
    // Death Toll deck group B (CR 508.1b, 508.6): "attack a player": once for each player attacked as a player; said only of the creatures of "you control".
    const player = pattern(/ a player(?![\p{L}\p{N}])(?!\s+(?:and|or)(?![\p{L}\p{N}]))/iu)(
      ctx,
      verb.pos,
    );
    // Zurzoth, Chaos Rider (CR 508.1b, 508.6, 603.2c): "attack one or more players": one occurrence for the declaration, said only of the creatures of "you control".
    const players = pattern(
      / one or more players(?![\p{L}\p{N}'’])(?!\s+(?:and|or)(?![\p{L}\p{N}]))/iu,
    )(ctx, verb.pos);
    // Firkraag (CR 508.1b, 508.6): "attack an opponent": once for each opponent attacked, said only of the creatures of "you control".
    const opponent = pattern(/ an opponent(?![\p{L}\p{N}])(?!\s+(?:and|or)(?![\p{L}\p{N}]))/iu)(
      ctx,
      verb.pos,
    );
    const filter: IrFilter = phrase.value.value;
    if (
      filter.anyOf !== undefined ||
      (filter.controller !== undefined && filter.controller !== 'you')
    ) {
      return fail(ctx, pos);
    }
    const yours = filter.controller === 'you';
    const { controller: _controller, ...rest } = filter;
    void _controller;
    const plain = rest.types?.length === 1 && rest.types[0] === 'creature';
    const bare = plain && Object.keys(rest).every((k) => ['types', 'raw'].includes(k));
    // Kang (CR 701.15b, 508.1): "one or more goaded creatures attack": the goaded creatures of any player, a batch with the goaded filter.
    const goadedOnly =
      plain &&
      rest.goaded === true &&
      Object.keys(rest).every((k) => ['types', 'raw', 'goaded'].includes(k));
    // "One or more artifact creatures attack" with nobody named would be any player's: the engine's batch is the attackers of one player at a time, so only
    // "creatures" alone is said of every player; a kind of creature is said of "you control".
    if (!yours && !bare && !goadedOnly) return fail(ctx, pos);
    if ((player.ok || opponent.ok || players.ok) && !yours) return fail(ctx, pos);
    // " a player" followed by more words (" a players") is not read.
    if (!player.ok && /^ a player/iu.test(ctx.text.slice(verb.pos))) return fail(ctx, pos);
    if (!opponent.ok && /^ an opponent/iu.test(ctx.text.slice(verb.pos))) return fail(ctx, pos);
    if (!players.ok && /^ one or more players/iu.test(ctx.text.slice(verb.pos))) {
      return fail(ctx, pos);
    }
    const end = player.ok
      ? player.pos
      : opponent.ok
        ? opponent.pos
        : players.ok
          ? players.pos
          : verb.pos;
    const actor: IrNoun = yours
      ? makeNoun(id, { start: pos, end: pos }, 'you', { raw: '' })
      : makeNoun(id, { start: pos, end: pos }, 'eachPlayer', { raw: '' });
    const subject = { ...makeNoun(id, phrase.value.span, 'a', rest), plural: true };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor,
        atLeast: 1,
        ...(bare ? {} : { subject }),
        ...(player.ok ? { eachAttackedPlayer: true as const } : {}),
        ...(opponent.ok ? { eachAttackedOpponent: true as const } : {}),
        ...(players.ok ? { attackedPlayers: true as const } : {}),
        args: {},
        span: { start: pos, end: end },
        rule: id,
      },
      pos: end,
    };
  },
});

/** `trigger.you-attack-with-one-or-more`: one trigger for the declared attackers matching a creature filter. */
export const TRIGGER_YOU_ATTACK_WITH_ONE_OR_MORE = defineRule<IrTrigger>({
  id: 'trigger.you-attack-with-one-or-more',
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: [
    'you attack with one or more Birds',
    'you attack with one or more legendary creatures',
    'you attack with one or more non-Gnome creatures',
  ],
  rejects: [
    'you attack with one or more noncreature permanents',
    'you attack with one or more legendary permanents',
    'you attack with one or more legendary noncreature permanents',
    'you attack with one or more creatures',
    'you attack with two or more Birds',
    'you attack with one or more Birds or Elves',
    'you attack with one or more Birds and gain life',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.you-attack-with-one-or-more';
    const r = sequence(
      youNoun(id),
      literal(' attack with one or more '),
      spanned(map(permanentPhrase(true, 'all'), withoutZone)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, , phrase] = r.value;
    if (
      phrase.value.types?.some((type) => type !== 'creature') ||
      phrase.value.notTypes?.includes('creature') ||
      phrase.value.subtypes?.some((type) => !CREATURE_TYPES.includes(type)) ||
      // A group named by a creature type, or by "legendary creatures" (CR 205.4: a supertype); "legendary permanents" is not a group of creatures.
      // "non-Gnome creatures" (Anim Pakal): creatures that lack a creature type (CR 205.3m).
      phrase.value.notSubtypes?.some((type) => !CREATURE_TYPES.includes(type)) ||
      ((phrase.value.subtypes?.length ?? 0) === 0 &&
        !(phrase.value.types?.length === 1 && (phrase.value.notSubtypes?.length ?? 0) > 0) &&
        !(
          phrase.value.types?.length === 1 &&
          phrase.value.types[0] === 'creature' &&
          (phrase.value.supertypes?.length ?? 0) > 0
        ))
    ) {
      return fail(ctx, pos);
    }
    const { zone: _zone, ...filter } = phrase.value;
    void _zone;
    const subject = makeNoun(id, phrase.span, 'a', { ...filter, types: ['creature'] });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor,
        atLeast: 1,
        subject: { ...subject, plural: true },
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.opponents-tokens-enter`: "one or more tokens your opponents control enter" (Kambal, Profiteering Mayor; CR 603.2c, 603.6a): tokens made together enter together, and
 * the ability triggers once for them. The engine's `entersBatch` of tokens an opponent of the controller has. Not read: a kind of token, a single token, "enters".
 */
export const TRIGGER_OPPONENTS_TOKENS_ENTER = defineRule<IrTrigger>({
  id: 'trigger.opponents-tokens-enter',
  family: 'trigger',
  leading: ['one'],
  cites: ['CR 603.2c (Handling Triggered Abilities)', 'CR 603.6a (Handling Triggered Abilities)'],
  examples: ['one or more tokens your opponents control enter'],
  rejects: [
    'one or more tokens your opponents control enters',
    'one or more creature tokens your opponents control enter',
    'one or more tokens you control enter',
    'one or more tokens your opponents control enter tapped',
    'a token your opponents control enters',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.opponents-tokens-enter';
    const r = pattern(
      /one or more tokens your opponents control enter(?![\p{L}\p{N}])(?!\s+(?:tapped|untapped|or|and)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'entersBatch',
        subject: makeNoun(id, span, 'a', {
          raw: ctx.text.slice(pos, r.pos),
          types: [],
          token: true,
          controller: 'opponent',
        }),
        args: {},
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.enters-one-or-more`: "one or more tokens you control enter", "one or more creature tokens you control enter" (CR 603.2c, 603.6a: tokens made
 * together enter together, and the ability triggers once for them). The engine's `entersBatch`. Not read: a number, "a token", "enters", a controller other
 * than "you", a kind that is not a group of tokens.
 */
export const TRIGGER_ENTERS_ONE_OR_MORE = defineRule<IrTrigger>({
  id: 'trigger.enters-one-or-more',
  family: 'trigger',
  leading: ['one'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 603.6a (Handling Triggered Abilities)',
    'CR 111.1 (Tokens)',
  ],
  examples: [
    'one or more tokens you control enter',
    'one or more creature tokens you control enter',
  ],
  rejects: [
    'one or more tokens you control enters',
    'one or more tokens enter',
    'one or more tokens your opponents control enter',
    'one or more creatures you control enter',
    'one or more artifact tokens you control enter',
    'a token you control enters',
    'one or more tokens you control enter tapped',
    'one or more tokens you control enter or',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.enters-one-or-more';
    const r = sequence(
      literal('one or more '),
      family<IrNoun>('noun', { only: ['noun.token-permanents'] }),
      pattern(/ enter(?![\p{L}\p{N}])(?!\s+(?:tapped|untapped|or|and)(?![\p{L}\p{N}]))/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, noun] = r.value;
    const { zone: _zone, ...filter } = noun.filter;
    void _zone;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'entersBatch',
        subject: { ...noun, det: 'a', filter },
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.cast-or-copy`: "you cast or copy an instant or sorcery spell" (Magecraft, CR 707.10, 601.2i: a copy of a spell put onto the stack is not cast, so
 * the words name both). The engine's `castSpell` with `orCopy`. Not read: another player, "cast or copy" of anything but the spell phrase `trigger.cast`
 * reads, "or" with a third event.
 */
export const TRIGGER_CAST_OR_COPY = defineRule<IrTrigger>({
  id: 'trigger.cast-or-copy',
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 707.10 (Copying Objects)',
    'CR 601.2i (Casting Spells)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    'you cast or copy an instant or sorcery spell',
    'you cast or copy a noncreature spell',
  ],
  rejects: [
    'you cast an instant or sorcery spell',
    'you copy an instant or sorcery spell',
    'an opponent casts or copies an instant or sorcery spell',
    'you cast or copy spells',
    'you cast or copy ~',
    'you cast or copy an instant or sorcery spell or',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.cast-or-copy';
    const r = sequence(
      youNoun(id),
      literal(' cast or copy '),
      spanned(sequence(pattern(/an? /i), map(spellPhrase(), withoutZone))),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, , spell] = r.value;
    const subject = makeNoun(id, spell.span, 'a', spell.value[1]);
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'castOrCopy',
        subject,
        actor,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.enchanted-by-you-attack`: "one or more creatures that are enchanted by an Aura you control attack" (CR 508.1, 603.2c, 303.4e, D-651): once for the declaration
 * of any player, when at least one of the creatures declared has an Aura attached that the controller of the ability controls. The engine's `attackBatch` with `who` "any"
 * and the filter `enchantedByYou`. Not read: "attacks", "an Aura", Auras of another controller, "creature", a number, "attack you".
 */
export const TRIGGER_ENCHANTED_BY_YOU_ATTACK = defineRule<IrTrigger>({
  id: 'trigger.enchanted-by-you-attack',
  family: 'trigger',
  leading: ['one'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 303.4e (Auras)',
  ],
  examples: ['one or more creatures that are enchanted by an Aura you control attack'],
  rejects: [
    'one or more creatures that are enchanted by an Aura you control attacks',
    'one or more creatures that are enchanted by an Aura attack',
    'one or more creatures that are enchanted by an Aura your opponents control attack',
    'one or more creatures that are enchanted by Auras you control attack',
    'one or more creature that is enchanted by an Aura you control attacks',
    'one or more creatures that are enchanted attack',
    'two or more creatures that are enchanted by an Aura you control attack',
    'one or more creatures that are enchanted by an Aura you control attack you',
    'one or more permanents that are enchanted by an Aura you control attack',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.enchanted-by-you-attack';
    const r = pattern(
      /one or more creatures that are enchanted by an Aura you control attack(?![\p{L}\p{N}'’])(?!\s+(?:you|or|and)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const subject = {
      ...makeNoun(id, span, 'a', {
        types: ['creature'],
        enchantedByYou: true,
        raw: r.value[0],
      }),
      plural: true,
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor: makeNoun(id, { start: pos, end: pos }, 'eachPlayer', { raw: '' }),
        atLeast: 1,
        subject,
        args: {},
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.you-copy-a-spell`: "you copy a spell" and "you copy an instant spell" (Parnesse, the Subtle Brush; Kalamax, the Stormsire; CR 707.10, 603.2): the controller of the ability copies a
 * spell, whatever put the copy on the stack, and the spell that was copied is one of the kind named. The engine's `castSpell` with `copiedOnly`, its filter the kind of spell. Not read: "cast or copy"
 * (`trigger.cast-or-copy`), another player, plural spells, a spell of a zone ("from your graveyard"), a copy of anything but a spell.
 */
export const TRIGGER_YOU_COPY_A_SPELL = defineRule<IrTrigger>({
  id: 'trigger.you-copy-a-spell',
  family: 'trigger',
  leading: ['you'],
  cites: ['CR 707.10 (Copying Objects)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'you copy a spell',
    'you copy an instant spell',
    'you copy an instant or sorcery spell',
    'you copy a noncreature spell',
  ],
  rejects: [
    'you copy a spell or',
    'you copy an instant spell or',
    'you copy an instant or sorcery spell or',
    'you cast or copy a spell',
    'an opponent copies a spell',
    'an opponent copies an instant spell',
    'you copy spells',
    'you copy instant spells',
    'you copy ~',
    'you copy an instant',
    'you copy an instant spell from your graveyard',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.you-copy-a-spell';
    const r = sequence(
      youNoun(id),
      literal(' copy '),
      spanned(sequence(pattern(/an? /i), map(spellPhrase(), withoutZone))),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, , spell] = r.value;
    const subject = makeNoun(id, spell.span, 'a', spell.value[1]);
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'copy',
        subject,
        actor,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const EDHREC_TRIGGER_RULES = [
  TRIGGER_ATTACK_ONE_OR_MORE,
  TRIGGER_ENCHANTED_BY_YOU_ATTACK,
  TRIGGER_YOU_ATTACK_WITH_ONE_OR_MORE,
  TRIGGER_ENTERS_ONE_OR_MORE,
  TRIGGER_OPPONENTS_TOKENS_ENTER,
  TRIGGER_CAST_OR_COPY,
  TRIGGER_YOU_COPY_A_SPELL,
].map(quietly);
