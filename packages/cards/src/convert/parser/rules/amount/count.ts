/**
 * Counted amounts (stage P13, the engine's `Amount` `countOf`, D-095): "for each creature you
 * control" after a number of one, and "equal to the number of lands you control" after a verb that
 * takes a quantity. The count is of the objects a filter matches (CR 608.2c: counted as the
 * instruction runs). The words after "each" and "the number of" are a noun phrase of the kinds the
 * engine's filter can say, and since stage P28 (D-131) that is one family, shared by every amount that
 * counts or reads objects ("the number of ...", "for each ...", "the greatest power among ...", "the
 * total power of ...", "half the number of ..."):
 *
 * - permanents on the battlefield: types, subtypes, "other", a quality ("with power 4 or greater"), a
 *   controller or "on the battlefield"; a list of kinds joined by "and", "or" or "and/or" ("artifact
 *   and/or enchantment you control", "Angels and Clerics you control"), and "attacking you" ("creatures
 *   attacking you", CR 508.1b);
 * - cards in your hand, in your graveyard, in all graveyards or in your opponents' graveyards, of a type
 *   or a creature type ("Zombie card in your graveyard").
 *
 * A counter, a chosen type and "for each opponent" are not objects of that kind and are not read. "With flying" and
 * "nontoken" are parts of the engine's filter since D-133 (stage P29); a static ability refuses them in a count.
 */

import type { CardType } from '@commander-arena/engine';
import {
  choice,
  fail,
  literal,
  many,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrFilter, IrNoun } from '../../ir/types';
import { possessedNoun } from '../noun/controller';
import { ATTACHMENT_SUFFIX } from '../noun/danitha-g3';
import {
  BOUNDARY,
  CARD_TYPES,
  CHOSEN_SUFFIX,
  CONTROL_SUFFIX,
  NO_PARTS,
  PERMANENT_CARD_TYPES,
  PERMANENT_TYPES,
  permanentPhrase,
  toFilter,
  typeChoice,
  typeWords,
  WITH_FORETELL_SUFFIX,
} from '../noun/phrases';
import { withSubtypeClause } from '../noun/subtype-clause';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, family, spanned } from '../registry';

const ON_THE_BATTLEFIELD = pattern(new RegExp(` on the battlefield${BOUNDARY}`, 'iu'));
const OTHER_THAN_GRANTER = pattern(new RegExp(` other than ¤${BOUNDARY}`, 'u'));
const ATTACKING_YOU = pattern(new RegExp(` attacking you${BOUNDARY}`, 'iu'));
/**
 * " target opponent controls", " target player controls" (Hylda group 3, CR 109.4, 115.1): the permanents a player the text targets controls, "Draw a card for each tapped
 * creature target opponent controls". The player is a target of the ability, declared where the count is lowered (the engine's `controlledBy` of a target). Biomantic Mastery
 * (CR 115.1, 115.3): " another target player controls", a second player target that must differ from the player target before it (the lowering refuses it with none before it).
 */
const TARGET_PLAYER_CONTROLS = pattern(
  new RegExp(` ((?:another )?target (?:player|opponent)) controls${BOUNDARY}`, 'iu'),
);

/**
 * " its controller controls" (Observed Stasis, CR 109.4, 608.2c): the permanents of the controller of the object an earlier sentence names ("remove enchanted creature from combat. Then
 * draw a card for each tapped creature its controller controls."). The controller is a noun of `noun.its-controller` whose "it" the binding pass finds.
 */
const ITS_CONTROLLER_CONTROLS = pattern(new RegExp(` its controller controls${BOUNDARY}`, 'iu'));

/**
 * " that player controls" (Cavern-Hoard Dragon, CR 109.4, 608.2c): the permanents of the player an earlier noun of the text names, "create a Treasure token for each artifact that player
 * controls" after "deals combat damage to a player". The binding pass finds the player.
 */
const THAT_PLAYER_CONTROLS = pattern(new RegExp(` that player controls${BOUNDARY}`, 'iu'));

/** " those opponents control" (Call the Coppercoats, CR 109.4, 608.2c): the permanents of the opponents an earlier sentence chose as targets, which the binding pass finds. */
const THOSE_OPPONENTS_CONTROL = pattern(new RegExp(` those opponents control${BOUNDARY}`, 'iu'));

/** " they control": the permanents of the player an earlier noun of the text names (see `battlefield`). */
const THEY_CONTROL = pattern(new RegExp(` they control${BOUNDARY}`, 'iu'));

/** " that shares a creature type with it" (Titan of Littjara, CR 205.3m): the creature types of the source of the ability, which the lowering of the ability checks. */
const SHARES_CREATURE_TYPE_WITH_IT = pattern(
  new RegExp(` that shares a creature type with it${BOUNDARY}`, 'iu'),
);

/** " that entered this turn" (Tromell, Seymour's Butler, CR 400.7): the permanents that entered the battlefield during this turn and are still the same objects. */
const ENTERED_THIS_TURN = pattern(new RegExp(` that entered this turn${BOUNDARY}`, 'iu'));

/** " you own that your opponents control" (Zedruu the Greathearted, CR 108.3, 109.4): permanents the player owns that an opponent controls now. */
const OWNED_BUT_OPPONENTS_CONTROL = pattern(
  new RegExp(` you own that (?:your opponents control|an opponent controls)${BOUNDARY}`, 'iu'),
);

/** " but don't own" (The Horus Heresy, CR 108.3, 109.4): the permanents the player controls and does not own, counted from the owner of each (the engine's `notOwnedByYou`). */
const BUT_DONT_OWN = pattern(new RegExp(` but don['’]t own${BOUNDARY}`, 'iu'));

/**
 * " with a Communicator attached to them" (Starfleet Communicator, CR 301.5, 303.4, 205.3g): the permanents that have a permanent of that subtype attached to them. The subtype is one
 * capitalised word ("Aura", "Equipment", "Communicator"), "an" before a vowel, and the plural pronoun "them" agrees with the plural count.
 */
const WITH_ATTACHED = map(
  pattern(new RegExp(` with an? ([A-Z][a-z]+) attached to them${BOUNDARY}`, 'u')),
  (m) => m[1] ?? '',
);

/** The words a list of kinds is joined with, in the shapes English has: "A or B", "A, B, or C". */
const CONNECTORS = ['and/or', 'and', 'or'] as const;

/**
 * "artifact and/or enchantment", "Angels and Clerics", "creatures or lands": a list of two or more card types, or
 * of two or more subtypes, in one number (CR 205.2a, 205.3: an object with any of them matches). Two items are
 * joined by the connector alone, more by commas with the connector before the last; the connector is the same
 * throughout and an item is not repeated. The list stands for "an object of any of these kinds".
 */
function kindList(plural: boolean): Parser<readonly IrFilter[]> {
  const types: Parser<IrFilter> = map(
    pattern(new RegExp(`(${PERMANENT_TYPES})${plural ? 's' : ''}${BOUNDARY}`, 'iu')),
    (m): IrFilter => {
      const word = (m[1] ?? '').toLowerCase();
      return { types: [word], raw: word };
    },
  );
  const subtypes: Parser<IrFilter> = map(
    satisfy(SUBTYPE_WORD_NUMBERED, (word) =>
      plural ? word.plural !== false : word.plural !== true,
    ),
    (word): IrFilter => ({ subtypes: [word.subtype], raw: word.subtype }),
  );
  const sameKind = (items: readonly IrFilter[]) =>
    items.every((i) => i.types !== undefined) || items.every((i) => i.subtypes !== undefined);
  return (ctx, pos) => {
    for (const item of [types, subtypes]) {
      const first = item(ctx, pos);
      if (!first.ok) continue;
      const more = many(
        map(
          sequence(pattern(/(, (?:and\/or|and|or) | (?:and\/or|and|or) |, )/), item),
          ([separator, filter]) => ({ separator: separator[0], filter }),
        ),
      )(ctx, first.pos);
      if (!more.ok) continue;
      const items = more.value;
      const last = items[items.length - 1];
      if (last === undefined) continue;
      const connector = CONNECTORS.find((c) => last.separator.includes(` ${c} `));
      if (connector === undefined) continue;
      const shaped =
        items.slice(0, -1).every((i) => i.separator === ', ') &&
        (items.length > 1
          ? last.separator === `, ${connector} `
          : last.separator === ` ${connector} `);
      const all = [first.value, ...items.map((i) => i.filter)];
      const raw = all.map((f) => f.raw);
      if (!shaped || new Set(raw).size !== raw.length || !sameKind(all)) continue;
      return { ok: true, value: all, pos: more.pos };
    }
    return fail(ctx, pos);
  };
}

/**
 * Permanents: "creature you control", "other creature you control", "creature on the battlefield",
 * "creatures your opponents control", "artifact and/or enchantment you control", "creatures attacking you". A
 * phrase that names no controller must say "on the battlefield" (the words of Oracle text), so "for each
 * creature" alone is not read; "attacking you" names the objects by what they do and needs no more.
 */
function battlefield(plural: boolean): Parser<{ filter: IrFilter; other: boolean }> {
  const kinds: Parser<IrFilter> = (ctx, pos) => {
    const list = kindList(plural)(ctx, pos);
    if (!list.ok) return list;
    const control = optional(CONTROL_SUFFIX, undefined)(ctx, list.pos);
    if (!control.ok) return control;
    const base = toFilter(
      'battlefield',
      { ...NO_PARTS, controller: control.value },
      ctx.text.slice(pos, control.pos),
    );
    return { ok: true, value: { ...base, anyOf: list.value }, pos: control.pos };
  };
  const phrase = choice(kinds, withSubtypeClause(permanentPhrase(plural, 'all', plural)));
  return (ctx, pos) => {
    const other = optional(
      map(literal('other '), () => true),
      false,
    )(ctx, pos);
    if (!other.ok) return other;
    const found = phrase(ctx, other.pos);
    if (!found.ok) return found;
    let end = found.pos;
    let filter: IrFilter = found.value;
    // D-426 (Danitha group 3): "Aura attached to it", "Aura you control that's attached to a creature": the permanents an attachment is on, which also names the
    // objects, so a phrase with no controller needs no "on the battlefield".
    const attached = plural
      ? { ok: true as const, value: null, pos: end }
      : optional(ATTACHMENT_SUFFIX, null)(ctx, end);
    if (!attached.ok) return attached;
    if (attached.value !== null) {
      filter = { ...filter, attachedTo: attached.value };
      end = attached.pos;
      // Animal Friend (CR 113.6, 109.1): "other than ¤", the Aura that gives the quoted ability the count is in.
      const except = OTHER_THAN_GRANTER(ctx, end);
      if (except.ok) {
        filter = { ...filter, notGranter: true };
        end = except.pos;
      }
      return {
        ok: true,
        value: { filter: { ...filter, raw: ctx.text.slice(pos, end) }, other: other.value },
        pos: end,
      };
    }
    const ownedOut =
      filter.controller === undefined ? quiet(OWNED_BUT_OPPONENTS_CONTROL)(ctx, end) : null;
    if (ownedOut?.ok === true) {
      return {
        ok: true,
        value: {
          filter: {
            ...filter,
            controller: 'opponent',
            ownedByYou: true,
            raw: ctx.text.slice(pos, ownedOut.pos),
          },
          other: other.value,
        },
        pos: ownedOut.pos,
      };
    }
    const attacking = optional(ATTACKING_YOU, null)(ctx, end);
    if (!attacking.ok) return attacking;
    if (attacking.value !== null) {
      // "creatures attacking you" is said of every player's creatures: a controller of its own is another phrase.
      if (filter.controller !== undefined) return fail(ctx, end);
      filter = { ...filter, attackingYou: true };
      end = attacking.pos;
    } else if (filter.attacking === true && filter.controller === undefined) {
      // CR 508.1k (Ghalta and Mavren): "other attacking creatures" names the objects by what they do, whoever controls them, and needs no "on the battlefield".
      // With "other": the creatures attacking besides the source. Without (Jazal Goldmane, "the number of attacking creatures"): every attacking creature.
      // CR 508.1k (Ghalta and Mavren, Galadhrim Ambush): "other attacking creatures" and "attacking creatures" name the objects by what they do, whoever controls them, and need no
      // "on the battlefield". With "other": the creatures attacking besides the source.
    } else if (filter.controller === undefined) {
      const targeted = TARGET_PLAYER_CONTROLS(ctx, end);
      const itsController = targeted.ok ? null : ITS_CONTROLLER_CONTROLS(ctx, end);
      // Death Toll deck, group D (CR 109.4, 608.2c): "the greatest power among creatures they control": "they" is the player the text names before, which the binding pass finds.
      const those =
        targeted.ok || itsController?.ok === true ? null : THOSE_OPPONENTS_CONTROL(ctx, end);
      const they =
        targeted.ok || itsController?.ok === true || those?.ok === true
          ? null
          : THEY_CONTROL(ctx, end);
      const thatPlayer =
        targeted.ok || itsController?.ok === true || those?.ok === true || they?.ok === true
          ? null
          : THAT_PLAYER_CONTROLS(ctx, end);
      if (itsController?.ok === true) {
        const start = end + 1;
        const controller: IrNoun = {
          kind: 'noun',
          det: 'controllerOf',
          filter: { raw: 'its controller' },
          upTo: false,
          plural: false,
          other: false,
          of: possessedNoun('noun.its-controller', 'its', start),
          span: { start, end: start + 'its controller'.length },
          rule: 'noun.its-controller',
        };
        filter = { ...filter, controller: { noun: controller } };
        end = itsController.pos;
      } else if (those?.ok === true) {
        const player = family<IrNoun>('noun', { only: ['noun.those-opponents'] })(ctx, end + 1);
        if (!player.ok) return fail(ctx, end);
        filter = { ...filter, controller: { noun: player.value } };
        end = those.pos;
      } else if (they?.ok === true) {
        const player = family<IrNoun>('noun', { only: ['noun.they'] })(ctx, end + 1);
        if (!player.ok) return fail(ctx, end);
        filter = { ...filter, controller: { noun: player.value } };
        end = they.pos;
        // Pact of the Serpent (CR 205.3m, 607.2d, 608.2d): "the number of creatures they control of the chosen type", the type chosen as the spell resolves.
        const chosen = optional(quiet(CHOSEN_SUFFIX), undefined)(ctx, end);
        if (chosen.ok && chosen.value !== undefined) {
          filter = { ...filter, chosen: chosen.value };
          end = chosen.pos;
        }
      } else if (thatPlayer?.ok === true) {
        const player = family<IrNoun>('noun', { only: ['noun.that-player'] })(ctx, end + 1);
        if (!player.ok) return fail(ctx, end);
        filter = { ...filter, controller: { noun: player.value } };
        end = thatPlayer.pos;
      } else if (targeted.ok) {
        const word = targeted.value[1] ?? '';
        // "another target opponent" is no wording the cards use: only "another target player" is read.
        if (/^another target opponent$/iu.test(word)) return fail(ctx, end);
        const start = end + 1;
        const player: IrNoun = {
          kind: 'noun',
          det: 'target',
          filter: {
            player: /^another /iu.test(word)
              ? 'otherThanTriggerPlayer'
              : /opponent$/iu.test(word)
                ? 'opponent'
                : 'any',
            raw: word,
          },
          upTo: false,
          plural: false,
          other: false,
          span: { start, end: start + word.length },
          rule: 'noun.player',
        };
        filter = { ...filter, controller: { noun: player } };
        end = targeted.pos;
      } else {
        const suffix = ON_THE_BATTLEFIELD(ctx, end);
        if (!suffix.ok) return suffix;
        end = suffix.pos;
      }
    }
    // Pact of the Serpent (CR 205.3m, 608.2d): "creatures they control of the chosen type": the suffix after a controller the phrase names in words.
    if (plural && filter.chosen === undefined && typeof filter.controller === 'object') {
      const chosenLate = quiet(CHOSEN_SUFFIX)(ctx, end);
      if (chosenLate.ok) {
        filter = { ...filter, chosen: chosenLate.value };
        end = chosenLate.pos;
      }
    }
    // Titan of Littjara (CR 205.3m): "each other creature you control that shares a creature type with it", counted for a creature phrase that names its controller.
    if (!plural && filter.controller !== undefined) {
      const shares = quiet(SHARES_CREATURE_TYPE_WITH_IT)(ctx, end);
      if (shares.ok) {
        filter = { ...filter, sharesCreatureTypeWithSource: true };
        end = shares.pos;
      }
    }
    // Tromell, Seymour's Butler (CR 400.7, 110.1): "nontoken creatures you control that entered this turn", counted from the turn log (the engine's `enteredThisTurn`).
    if (plural && filter.controller !== undefined) {
      const entered = quiet(ENTERED_THIS_TURN)(ctx, end);
      if (entered.ok) {
        filter = { ...filter, enteredThisTurn: true };
        end = entered.pos;
      }
    }
    // The Horus Heresy (CR 108.3): "for each creature you control but don't own", the permanents of the player whose owner is another player.
    if (filter.controller === 'you') {
      const notOwned = quiet(BUT_DONT_OWN)(ctx, end);
      if (notOwned.ok) {
        filter = { ...filter, notOwnedByYou: true };
        end = notOwned.pos;
      }
    }
    // Starfleet Communicator (CR 301.5, 303.4): "other creatures you control with a Communicator attached to them", a plural count of permanents that name their controller.
    if (plural && filter.controller !== undefined) {
      const withAttached = quiet(WITH_ATTACHED)(ctx, end);
      if (withAttached.ok) {
        filter = { ...filter, hasAttached: withAttached.value };
        end = withAttached.pos;
      }
    }
    // Shared Animosity (CR 508.1, 205.3m): "each other attacking creature that shares a creature type with it", whoever controls them: "other" and "it" are the creature the
    // trigger is about, which the lowering of the ability checks (the engine's `otherThanTriggerSubject` and `sharesCreatureTypeWith: 'triggerSubject'`).
    if (!plural && filter.controller === undefined && filter.attacking === true && other.value) {
      const shares = quiet(SHARES_CREATURE_TYPE_WITH_IT)(ctx, end);
      if (shares.ok) {
        return {
          ok: true,
          value: {
            filter: {
              ...filter,
              sharesCreatureTypeWithIt: true,
              otherThanIt: true,
              raw: ctx.text.slice(pos, shares.pos),
            },
            other: false,
          },
          pos: shares.pos,
        };
      }
    }
    return {
      ok: true,
      value: { filter: { ...filter, raw: ctx.text.slice(pos, end) }, other: other.value },
      pos: end,
    };
  };
}

/**
 * Cards of a zone: "card in your hand", "creature cards in your graveyard", "Zombie card in your graveyard",
 * "card in all graveyards", "creature cards in your opponents' graveyards" (a card outside the battlefield is
 * the object of its owner, CR 400.3, so "your opponents'" is the opponents as owners).
 */
const inTargetPlayersZone: Parser<{
  zone: 'hand' | 'graveyard';
  controller: { readonly noun: IrNoun };
}> = (ctx, pos) => {
  // CR 108.3, 404.1: a card in a hand or a graveyard is the object of its owner; "target player's graveyard" (Corpse Augur) is the owner a target names.
  const r = pattern(/ in (target (?:player|opponent))['’]s (hand|graveyard)(?![\p{L}\p{N}])/iu)(
    ctx,
    pos,
  );
  if (!r.ok) return r;
  const word = r.value[1] ?? '';
  const start = pos + ' in '.length;
  const player: IrNoun = {
    kind: 'noun',
    det: 'target',
    filter: { player: /opponent$/iu.test(word) ? 'opponent' : 'any', raw: word },
    upTo: false,
    plural: false,
    other: false,
    span: { start, end: start + word.length },
    rule: 'noun.player',
  };
  const zone = (r.value[2] ?? '').toLowerCase() === 'hand' ? 'hand' : 'graveyard';
  return { ok: true, value: { zone, controller: { noun: player } }, pos: r.pos };
};

/**
 * " in that player's graveyard" (The Mouth of Sauron, CR 108.3, 404.1): the graveyard of the player an earlier instruction of the text targeted ("target player mills three cards.
 * Then amass Orcs X, where X is the number of instant and sorcery cards in that player's graveyard"). The owner is an anaphor the binding pass resolves to that target.
 */
const inThatPlayersGraveyard: Parser<{
  zone: 'graveyard';
  controller: { readonly noun: IrNoun };
}> = (ctx, pos) => {
  const r = pattern(/ in (that (?:player|opponent))['’]s graveyard(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  const word = r.value[1] ?? '';
  const start = pos + ' in '.length;
  const player: IrNoun = {
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: word },
    upTo: false,
    plural: false,
    other: false,
    span: { start, end: start + word.length },
    rule: 'noun.player',
  };
  return { ok: true, value: { zone: 'graveyard', controller: { noun: player } }, pos: r.pos };
};

/**
 * " in defending player's hand" (Mr. Foxglove, CR 508.5, 108.3, 402.1): the hand of the player the attacking creature with the ability attacks (or the controller of the planeswalker, the
 * protector of the battle it attacks). The engine refuses it outside an ability of an attacking creature.
 */
const inDefendingPlayersHand: Parser<{
  zone: 'hand';
  controller: { readonly noun: IrNoun };
}> = (ctx, pos) => {
  const r = pattern(/ in (defending player)['’]s hand(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  const word = r.value[1] ?? '';
  const start = pos + ' in '.length;
  const player: IrNoun = {
    kind: 'noun',
    det: 'defendingPlayer',
    filter: { raw: word },
    upTo: false,
    plural: false,
    other: false,
    span: { start, end: start + word.length },
    rule: 'noun.player',
  };
  return { ok: true, value: { zone: 'hand', controller: { noun: player } }, pos: r.pos };
};

function cards(plural: boolean, are = false): Parser<IrFilter> {
  const itsControllerGraveyard: Parser<{
    zone: 'hand' | 'graveyard';
    controller: { readonly noun: IrNoun; readonly orPlaneswalkerController?: true };
  }> = (ctx, pos) => {
    // Righteous Authority (CR 108.3, 402.1): "for each card in its controller's hand": the cards in the hand of the controller of the permanent the Aura is attached to.
    const r = pattern(/ in its controller['’]s (hand|graveyard)(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const start = pos + 4;
    const of = possessedNoun('noun.its-controller', 'its', start);
    const controller: IrNoun = {
      kind: 'noun',
      det: 'controllerOf',
      filter: { raw: "its controller's" },
      upTo: false,
      plural: false,
      other: false,
      of,
      span: { start, end: start + 14 },
      rule: 'noun.its-controller',
    };
    const zone = (r.value[1] ?? '').toLowerCase() === 'hand' ? 'hand' : 'graveyard';
    return { ok: true, value: { zone, controller: { noun: controller } }, pos: r.pos };
  };
  // Guiltfeeder (CR 108.3, 404.1): "for each card in their graveyard": the cards the player of the instruction owns ("defending player loses 1 life for each card in their graveyard"); the
  // lowering names that player, and refuses the words where the instruction has no one player.
  const theirZone: Parser<{
    zone: 'hand' | 'graveyard';
    controller: { readonly noun: IrNoun };
  }> = (ctx, pos) => {
    const r = pattern(/ in their (hand|graveyard)(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const start = pos + ' in '.length;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'their' },
      upTo: false,
      plural: false,
      other: false,
      span: { start, end: start + 'their'.length },
      rule: 'noun.their-zone',
    };
    const zone = (r.value[1] ?? '').toLowerCase() === 'hand' ? 'hand' : 'graveyard';
    return { ok: true, value: { zone, controller: { noun } }, pos: r.pos };
  };
  const where = choice<{
    zone: 'hand' | 'graveyard' | 'library' | 'exile';
    /** "exiled with ~" (Negative Zone Portal, CR 607.2a): the cards the permanent exiled with its linked ability. */
    exiledWithSelf?: true;
    controller?:
      | 'you'
      | 'opponent'
      | 'chosenPlayer'
      | { readonly noun: IrNoun; readonly orPlaneswalkerController?: true };
  }>(
    map(literal(' in your hand'), () => ({ zone: 'hand' as const, controller: 'you' as const })),
    // Negative Zone Portal (CR 607.2a): "four or more creature cards exiled with ~", the cards in exile the source's linked ability exiled.
    map(pattern(new RegExp(` exiled with ~${BOUNDARY}`, 'iu')), () => ({
      zone: 'exile' as const,
      exiledWithSelf: true as const,
    })),
    map(literal(' in your graveyard'), () => ({
      zone: 'graveyard' as const,
      controller: 'you' as const,
    })),
    // Issue 145 (Invincible Hymn, CR 401.1): "the number of cards in your library".
    map(literal(' in your library'), () => ({
      zone: 'library' as const,
      controller: 'you' as const,
    })),
    map(literal(' in all graveyards'), () => ({ zone: 'graveyard' as const })),
    // Avatar of Woe: "ten or more creature cards total in all graveyards": the same cards, counted together.
    map(literal(' total in all graveyards'), () => ({ zone: 'graveyard' as const })),
    // Rite of Flame (CR 404.1): "in each graveyard", the graveyards of every player, as "in all graveyards".
    map(literal(' in each graveyard'), () => ({ zone: 'graveyard' as const })),
    // Sewer Nemesis (CR 607.2d, 108.3): "the number of cards in the chosen player's graveyard": the cards the player this permanent chose as it entered owns.
    map(pattern(/ in the chosen player['’]s graveyard(?![\p{L}\p{N}])/iu), () => ({
      zone: 'graveyard' as const,
      controller: 'chosenPlayer' as const,
    })),
    // Realm Seekers (CR 108.3, 402.1): "the total number of cards in all players' hands", the hands of every player, each card its owner's.
    map(pattern(/ in all players['’] hands/), () => ({ zone: 'hand' as const })),
    // "for each creature card in your opponents' graveyards": a singular card, the graveyards of all the opponents.
    map(pattern(/ in your opponents['’] graveyards/), () => ({
      zone: 'graveyard' as const,
      controller: 'opponent' as const,
    })),
    itsControllerGraveyard,
    theirZone,
    // Prismari deck, group 2 (D-649, CR 108.3): "for each card in target opponent's hand": the cards a player the text targets owns, in their hand.
    inTargetPlayersZone,
    inThatPlayersGraveyard,
    inDefendingPlayersHand,
  );
  // Scouring Swarm (CR 603.4): "seven or more land cards are in your graveyard": the zone said after "are", not "in" alone.
  const zoneOf = are ? map(sequence(literal(' are'), where), ([, place]) => place) : where;
  // Creature types before the card types ("Zombie creature card"), each in the singular.
  const words = map(
    sequence(
      many(
        map(
          sequence(
            choice(
              satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
              // CR 205.3k (Gran-Gran): "three or more Lesson cards in your graveyard": a spell type of instants and sorceries, read in a count of cards only (a card, never a permanent).
              map(literal('Lesson'), () => ({ subtype: 'Lesson', plural: false })),
            ),
            literal(' '),
          ),
          ([w]) => w.subtype,
        ),
      ),
      optional(
        map(sequence(typeWords(CARD_TYPES, false), literal(' ')), ([w]) => w),
        [] as string[],
      ),
    ),
    ([subtypes, types]) => ({ subtypes, types }),
  );
  // D-518 (Hylda deck, group 2): "two or more instant and/or sorcery cards in your graveyard": one card is any of the card types, joined by "or" or "and/or".
  const union: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      // Prismari deck, group 2 (D-655): "instant and sorcery card in your graveyard", the card types joined by "and", the singular noun of a "for each".
      choice(
        // Bygone Marvels (CR 110.1, 205.2a): "permanent cards" are the cards of any permanent type.
        map(pattern(new RegExp(`permanent(?= cards?${BOUNDARY})`, 'iu')), () => [
          ...PERMANENT_CARD_TYPES,
        ]),
        typeChoice(CARD_TYPES, false, 'and/or'),
        typeChoice(CARD_TYPES),
        typeChoice(CARD_TYPES, false, 'and'),
      ),
      literal(' '),
      pattern(new RegExp(`card${plural ? 's' : ''}${BOUNDARY}`, 'iu')),
      zoneOf,
      pattern(new RegExp(BOUNDARY, 'u')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [kinds, , , place] = r.value;
    // "exiled with ~" is read for one card noun only (`single`): a union of types would drop the link to the source.
    if (place.exiledWithSelf === true) return fail(ctx, pos);
    const raw = ctx.text.slice(pos, r.pos);
    const simpleController =
      typeof place.controller === 'object' || place.controller === 'chosenPlayer'
        ? undefined
        : place.controller;
    const base = toFilter(place.zone, { ...NO_PARTS, controller: simpleController }, raw);
    const anyOf = kinds.map((t): IrFilter => ({ types: [t], raw: t }));
    return {
      ok: true,
      value: {
        ...base,
        ...(place.controller === undefined ||
        (typeof place.controller !== 'object' && place.controller !== 'chosenPlayer')
          ? {}
          : { controller: place.controller }),
        anyOf,
        card: true,
      },
      pos: r.pos,
    };
  };
  // Crypt of Agadeem (CR 105.2, 205.2a): "for each black creature card in your graveyard": colors before the card types, each in the singular.
  const colors = many(
    map(pattern(/(white|blue|black|red|green) /iu), (m) => (m[1] ?? '').toLowerCase()),
  );
  // The Grey Havens (CR 205.4): "legendary creature cards in your graveyard": the supertype words before the card types.
  const supertypes = many(
    map(pattern(/(legendary|basic|snow) /iu), (m) => (m[1] ?? '').toLowerCase()),
  );
  const single: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      colors,
      supertypes,
      // Wreck Hunter (CR 205.2a): "for each nonland card in that player's graveyard": a card that is not a land card.
      // Flame On! (CR 205.2a): "noncreature, nonland cards in your graveyard": cards that are none of the card types named, in a list of "non" words.
      many(
        map(
          pattern(
            /non(artifact|creature|enchantment|instant|land|planeswalker|sorcery|battle)(?:, | )/iu,
          ),
          (m) => (m[1] ?? '').toLowerCase() as CardType,
        ),
      ),
      words,
      pattern(new RegExp(`card${plural ? 's' : ''}${BOUNDARY}`, 'iu')),
      // Rite of Flame (CR 201.2): "card named ~", a card with the name of the card the text is on (`namedSelf`).
      optional(
        quiet(map(pattern(new RegExp(` named ~${BOUNDARY}`, 'u')), () => true as const)),
        false as const,
      ),
      // Zenith Flare (CR 702.29a): "cards with a cycling ability in your graveyard", a card that lists the keyword, read from the card in any zone.
      optional(quiet(WITH_FORETELL_SUFFIX), undefined),
      zoneOf,
      pattern(new RegExp(BOUNDARY, 'u')),
      // Revivify (CR 700.4, 404.1): "creature cards in your graveyard that were put there from the battlefield this turn": the cards that went there from the battlefield this turn.
      optional(
        quiet(
          map(
            pattern(
              new RegExp(
                ` that ${plural ? 'were' : 'was'} put there from the battlefield this turn${BOUNDARY}`,
                'iu',
              ),
            ),
            () => true as const,
          ),
        ),
        false as const,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [
      colorWords,
      supertypeWords,
      nonTypes,
      { subtypes, types },
      ,
      namedSelf,
      withKeyword,
      place,
      ,
      putThere,
    ] = r.value;
    if (nonTypes.length > 0 && types.length > 0) return fail(ctx, pos);
    if (putThere && place.zone !== 'graveyard') return fail(ctx, pos);
    const raw = ctx.text.slice(pos, r.pos);
    const simpleController =
      typeof place.controller === 'object' || place.controller === 'chosenPlayer'
        ? undefined
        : place.controller;
    const base = toFilter(
      place.zone,
      {
        ...NO_PARTS,
        types,
        notTypes: nonTypes,
        colors: colorWords,
        supertypes: supertypeWords,
        controller: simpleController,
      },
      raw,
    );
    return {
      ok: true,
      value: {
        ...base,
        ...(place.controller === undefined ||
        (typeof place.controller !== 'object' && place.controller !== 'chosenPlayer')
          ? {}
          : { controller: place.controller }),
        ...(subtypes.length > 0 ? { subtypes } : {}),
        ...(place.exiledWithSelf === true ? { exiledWithSelf: true as const } : {}),
        ...(withKeyword === 'foretell' ? { hasForetell: true as const } : {}),
        ...(withKeyword === 'mutate' ? { hasMutate: true as const } : {}),
        ...(withKeyword === 'cycling' ? { hasCycling: true as const } : {}),
        ...(putThere ? { putFromBattlefieldThisTurn: true as const } : {}),
        ...(namedSelf ? { namedSelf: true as const } : {}),
        card: true,
      },
      pos: r.pos,
    };
  };
  return choice(union, single);
}

/**
 * The cards a condition says "are in" a zone ("seven or more land cards are in your graveyard", Scouring Swarm, CR 603.4): the noun of `counted` for the cards of a zone, said with "are in"
 * where `counted` says "in".
 */
export function countedAre(rule: string): Parser<IrNoun> {
  const phrase = cards(true, true);
  return (ctx, pos) => {
    const r = phrase(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: r.value,
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule,
    };
    return { ok: true, value: noun, pos: r.pos };
  };
}

/** What a count is of, as the group noun it is: `det` `each`, the filter and `other`. */
export function counted(rule: string, plural: boolean): Parser<IrNoun> {
  // Boneyard Mycodrax (CR 604.3, 400.3): "other creature cards in your graveyard": the cards of a zone that are not the source itself (the engine's `other`, read for the
  // card the ability is on wherever it is, since a characteristic-defining ability works in the graveyard too, CR 604.3a).
  const otherCards: Parser<{ filter: IrFilter; other: boolean }> = (ctx, pos) => {
    const lead = literal('other ')(ctx, pos);
    if (!lead.ok) return lead;
    const found = cards(plural)(ctx, lead.pos);
    return found.ok
      ? { ok: true, value: { filter: found.value, other: true }, pos: found.pos }
      : found;
  };
  const phrase = choice(
    battlefield(plural),
    otherCards,
    map(cards(plural), (filter) => ({ filter, other: false })),
  );
  return (ctx, pos) => {
    const r = phrase(ctx, pos);
    if (!r.ok) return r;
    const { filter, other } = r.value;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural,
      other,
      span: { start: pos, end: r.pos },
      rule,
    };
    return { ok: true, value: noun, pos: r.pos };
  };
}

/** "<head> <counted noun>" as a `countOf` amount: the head is what introduces the count ("for each ", ...). */
export function countAmount(id: string, head: Parser<unknown>, plural: boolean): Parser<IrAmount> {
  return (ctx, pos) => {
    const r = spanned(sequence(head, counted(id, plural)))(ctx, pos);
    if (!r.ok) return r;
    const [, of] = r.value.value;
    return {
      ok: true,
      value: { kind: 'countOf', of, span: r.value.span },
      pos: r.pos,
    };
  };
}

/**
 * `amount.for-each`: "for each creature you control", "for each other creature you control", "for
 * each creature on the battlefield", "for each card in your hand", "for each creature card in
 * your graveyard", "for each artifact and/or enchantment you control", "for each creature attacking you" (CR
 * 608.2c: the instruction counts the objects as it runs; CR 109 and 205 are what a filter matches). It
 * follows a quantity ("Draw a card for each ...", "gain 1 life for each ...", "costs {1} less to cast for each
 * ...", "gain 2 life for each ...": a quantity above one multiplies the count) and makes the count the amount.
 * The noun is singular; the phrase must name a controller, "on the battlefield", "attacking you" or a zone.
 */
export const AMOUNT_FOR_EACH = defineRule<IrAmount>({
  id: 'amount.for-each',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 109.1 (Objects)',
    'CR 205.2a (Card Types)',
  ],
  examples: [
    'for each creature you control',
    // The Horus Heresy (CR 108.3): the creatures you control and another player owns.
    "for each creature you control but don't own",
    'for each creature you control but don’t own',
    // Swarmyard Massacre (CR 205.3d): the creatures you control that have one of the creature types named.
    "for each creature you control that's an Insect, Rat, Spider, or Squirrel",
    "for each creature you control that's a Squirrel",
    'for each creature on the battlefield',
    'for each other creature you control',
    'for each artifact you control',
    'for each land you control',
    'for each card in your hand',
    'for each creature card in your graveyard',
    'for each card in all graveyards',
    'for each nonland permanent your opponents control',
    'for each Elf you control',
    'for each Plant creature you control',
    'for each Swamp you control',
    'for each artifact and/or enchantment you control',
    'for each Angel or Cleric you control',
    'for each creature attacking you',
    // CR 508.1k (Tesak, Judith's Hellhound): every attacking creature, whoever controls it.
    'for each attacking creature',
    'for each Zombie card in your graveyard',
    'for each creature you control with power 4 or greater',
    'for each creature card in your opponents’ graveyards',
    'for each tapped creature target opponent controls',
    'for each creature target player controls',
    // Biomantic Mastery (CR 115.1, 115.3): a second player target, different from the one before it.
    'for each creature another target player controls',
    // Prismari deck, group 2 (D-649, CR 108.3): the cards in the hand of a player the text targets.
    'for each card in target opponent’s hand',
    'for each card in target player’s hand',
    // Righteous Authority (CR 108.3, 402.1): the cards in the hand of the controller of the permanent an Aura is attached to.
    'for each card in its controller’s hand',
    'for each creature card in target player’s graveyard',
    'for each card in target opponent’s graveyard',
    'for each instant and sorcery card in your graveyard',
    'for each instant or sorcery card in your graveyard',
    'for each black creature card in your graveyard',
    'for each black card in your graveyard',
    // Revivify (CR 700.4): a card of your graveyard that went there from the battlefield this turn.
    'for each creature card in your graveyard that was put there from the battlefield this turn',
    // Wreck Hunter (CR 205.2a, 700.4): a card that is not a land, of the graveyard of the player an earlier instruction targeted.
    "for each nonland card in that player's graveyard that was put there from the battlefield this turn",
  ],
  rejects: [
    'for each',
    "for each creature you control but don't",
    "for each creature but don't own",
    'for each black creature cards in your graveyard',
    'for each creature',
    'for each creatures you control',
    'for each opponent',
    'for each burden counter on ~',
    'for each color among permanents you control',
    'for each target creature',
    'for each card in target opponents’ hand',
    'for each card in its owner’s hand',
    'for each card in its controller’s library',
    'for each card in its controller’s',
    'for each card in target creature’s hand',
    'for each card in target creature’s graveyard',
    'for each instant and sorcery cards in your graveyard',
    'each creature you control',
    'for every creature you control',
    'for each artifact and creature and land you control',
    'for each artifact and/or enchantment',
    'for each creature you control attacking you',
    'for each creature card in your opponent’s graveyard',
    'for each creature target opponents control',
    'for each creature target creature controls',
    'for each creature target opponent controls on the battlefield',
    'for each tapped creatures target opponent controls',
    'for each creature another target opponent controls',
    'for each creature another target players control',
  ],
  parse: countAmount('amount.for-each', literal('for each '), false),
});

/**
 * `amount.number-of`: "the number of cards in its controller's graveyard", "equal to the number of lands you control", "equal to the number of creatures
 * on the battlefield", "equal to the number of cards in your hand", "equal to the number of creature
 * cards in your graveyard", "equal to the number of creatures attacking you". After "gain life",
 * "lose life" and "deals damage to ...": the amount is the count (CR 119.3, 120.3; counted as the
 * instruction runs, CR 608.2c). The noun is plural.
 */
export const AMOUNT_NUMBER_OF = defineRule<IrAmount>({
  id: 'amount.number-of',
  family: 'amount',
  leading: ['equal', 'the'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 109.1 (Objects)',
    'CR 205.2a (Card Types)',
  ],
  examples: [
    "the number of cards in its controller's graveyard",
    'equal to the number of lands you control',
    'equal to the number of creatures on the battlefield',
    'equal to the number of cards in your hand',
    // Realm Seekers (CR 402.1): the hands of all players.
    'the total number of cards in all players’ hands',
    'equal to the number of cards in all players’ hands',
    'equal to the number of creature cards in your graveyard',
    'equal to the number of other creatures you control',
    // Zedruu the Greathearted (CR 108.3): permanents the player owns that an opponent controls.
    'the number of permanents you own that your opponents control',
    'equal to the number of artifacts you control',
    'equal to the number of Elves you control',
    'equal to the number of Treasures you control',
    // Bloodtithe Harvester (CR 111.1, 205.3g): the tokens of a subtype or a type, the type word in the singular before "tokens".
    'the number of Blood tokens you control',
    'equal to the number of artifact tokens you control',
    'equal to the number of tokens you control',
    // Starfleet Communicator (CR 301.5, 303.4): the creatures that have an attachment of the subtype.
    'equal to the number of other creatures you control with a Communicator attached to them',
    'the number of creatures you control with an Aura attached to them',
    'equal to the number of creatures you control of the chosen type',
    'equal to the number of creatures you control of that type',
    // Pact of the Serpent (CR 109.4, 205.3m): the controller named by "they", the player a target before names.
    'the number of creatures they control of the chosen type',
    'equal to the number of creatures they control of the chosen type',
    'equal to the number of creature cards in your opponents’ graveyards',
    'equal to the number of creatures attacking you',
    // Galadhrim Ambush (CR 508.1k): every attacking creature, whoever controls it.
    'equal to the number of attacking creatures',
    'equal to the number of creatures with flying you control',
    'equal to the number of Zombies you control',
    'equal to the number of nontoken creatures you control',
    'equal to the number of tapped creatures target opponent controls',
    // Prismari deck, group 2 (D-649, CR 108.3): the cards in the hand of a player the text targets.
    'equal to the number of cards in target opponent’s hand',
    'equal to the number of creature cards in target player’s graveyard',
    // Revivify (CR 700.4): the cards of your graveyard that went there from the battlefield this turn.
    'the number of creature cards in your graveyard that were put there from the battlefield this turn',
    // Boneyard Mycodrax (CR 604.3, 400.3): the cards of a zone besides the card the ability is on.
    'equal to the number of other creature cards in your graveyard',
    'equal to the number of other cards in your hand',
  ],
  rejects: [
    'equal to the number of other creature cards',
    'equal to the number of other other creature cards in your graveyard',
    'equal to the number of other',
    'equal to the number of',
    'equal to the number of creatures',
    'equal to the number of creature you control',
    'equal to the number of creatures you control with a Communicator attached to it',
    'equal to the number of creatures you control with Communicator attached to them',
    'equal to the number of creatures with a Communicator attached to them',
    'the number of Blood tokens',
    'the number of Blood token you control',
    'equal to the number of cards in all players’ hand',
    'the total number of',
    'equal to the number of colors in your commanders’ color identity',
    'equal to the number of cards in target opponents’ hand',
    'equal to its power',
    'the number of',
    'the number of creature cards in your hand that were put there from the battlefield this turn',
    'the number of creature cards in your graveyard that was put there from the battlefield this turn',
  ],
  parse: countAmount(
    'amount.number-of',
    choice(
      literal('equal to the number of '),
      literal('the number of '),
      // Realm Seekers: "the total number of cards in all players' hands" counts as "the number of" does.
      literal('the total number of '),
    ),
    true,
  ),
});

/**
 * `amount.for-each-token`: "for each creature token you control", "for each Spawn token you control" (Magnus the Red, CR 111.1, 608.2c, 601.2f), "for each token you control" (For the
 * Common Good): the tokens a controller controls, of a type when one is named, counted one by one. A token is no card, and a permanent that is not a token counts nothing. Not read: no "token" (`amount.for-each`), no controller, the plural
 * ("tokens"), a count that needs another word after the phrase.
 */
export const AMOUNT_FOR_EACH_TOKEN = defineRule<IrAmount>({
  id: 'amount.for-each-token',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 111.1 (Tokens)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each creature token you control',
    'for each Spawn token you control',
    'for each artifact token you control',
    // For the Common Good (CR 111.1): every token, whatever its types.
    'for each token you control',
  ],
  rejects: [
    'for each creature you control',
    'for each creature token',
    'for each creature tokens you control',
    'for each token',
    'for each creature token on the battlefield',
  ],
  parse: (ctx, pos) => {
    const head = literal('for each ')(ctx, pos);
    if (!head.ok) return head;
    const phrase = permanentPhrase(false, 'all', true)(ctx, head.pos);
    if (!phrase.ok) return fail(ctx, pos);
    const filter = phrase.value;
    // The words must have said "token" after a type or a subtype, and a controller.
    if (filter.token !== true || filter.controller === undefined) return fail(ctx, pos);
    if (!/(?<![\p{L}\p{N}])token(?= you control)/iu.test(ctx.text.slice(head.pos, phrase.pos)))
      return fail(ctx, pos);
    const span = { start: pos, end: phrase.pos };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span: { start: head.pos, end: phrase.pos },
      rule: 'amount.for-each-token',
    };
    return { ok: true, value: { kind: 'countOf', of: noun, span }, pos: phrase.pos };
  },
});

export const COUNT_AMOUNT_RULES = [AMOUNT_FOR_EACH, AMOUNT_NUMBER_OF, AMOUNT_FOR_EACH_TOKEN];
