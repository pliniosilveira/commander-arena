/**
 * "Create a token that's a copy of target creature" (CR 707.2, 111.4): `createToken` with the
 * engine's `copyOf` source. The permanent copied is `this` (a copy of "~", or of "it" in an ability
 * about `~` alone), a declared target, or `triggerSubject`, the permanent whose event triggered the
 * ability ("it" after "Whenever another creature you control enters"). The parser writes what the
 * text says; the engine's `validateCard` refuses a source that could be an Aura or a land (CR
 * 303.4f, 614.12) and a trigger subject it cannot type, and that reason reaches the player.
 */
import {
  type Ability,
  CARD_TYPES,
  type CardType,
  type Color,
  type ObjectRef,
  type PlayerSelector,
} from '@commander-arena/engine';
import type { IrClause, IrNoun, IrToken } from '../ir/types';
import { isGrantable, keywordKind, plainKeyword } from '../rules/keyword/vocabulary';
import { lowerAmount } from './amounts';
import type { Effects } from './clauses';
import { missingFeatures } from './features';
import { colorLetter, objectRefOf } from './nouns';
import { lowerQuotedGrantedAbility } from './quoted-ability';
import type { LowerContext, LowerResult } from './types';

/** What a copy is made from; the same readings as any pronoun, plus the triggering permanent. */
function copySourceOf(noun: IrNoun, ctx: LowerContext): LowerResult<ObjectRef> {
  // "When you cast this spell, create a token that's a copy of it" (Osgood, CR 603.6, 707.2): "it" is the spell, this object, whose copiable values the token takes.
  if (noun.det === 'triggerSubject' && ctx.selfCast) {
    return { ok: true, value: { kind: 'this' }, rule: noun.rule };
  }
  if (noun.det === 'triggerSubject') {
    const missing = missingFeatures(['selector:triggerSubject']);
    if (missing.length > 0) return { ok: false, needs: missing, at: noun.span, rule: noun.rule };
    return { ok: true, value: { kind: 'triggerSubject' }, rule: noun.rule };
  }
  // Issue 104 (CR 707.2, 400.7j): "you may exile a creature card from your graveyard. If you do, create a token that's a copy of that card": the card the exile before it moved.
  if (noun.det === 'anaphor' && noun.ref === 'moved' && ctx.chosenExiled) {
    const missing = missingFeatures(['selector:moved']);
    if (missing.length > 0) return { ok: false, needs: missing, at: noun.span, rule: noun.rule };
    return { ok: true, value: { kind: 'moved' }, rule: noun.rule };
  }
  const ref = objectRefOf(noun, ctx);
  // Coiling Rebirth (CR 400.7, 707.2): "Return target creature card ... to the battlefield. Then ... create a token that's a copy of that creature": after the instruction that put the
  // target onto the battlefield, "that creature" is the new object there (as it is, with what it copied as it entered), the engine's `moved`, not the card it was in the graveyard.
  if (ref.ok && ref.value.kind === 'target' && ctx.movedOnto === ref.value.id) {
    const missing = missingFeatures(['selector:moved']);
    if (missing.length > 0) return { ok: false, needs: missing, at: noun.span, rule: noun.rule };
    return { ok: true, value: { kind: 'moved' }, rule: noun.rule };
  }
  return ref;
}

/** Lowers the `copyOf` token of a `createToken` clause. */
export function lowerCopyToken(
  token: IrToken,
  copyOf: IrNoun,
  clause: IrClause,
  ctx: LowerContext,
  /** "Its controller creates a token that's a copy of it" (issue 145, CR 111.2): the player who creates the token, when it is not the controller of the ability. */
  by: { controller?: PlayerSelector } = {},
  /** "..., tapped and attacking that player" (CR 508.4, 508.6): how the copy enters, already checked by the caller (`tapped`, and the player it attacks). */
  entering: { tapped?: true; attacking?: { at: PlayerSelector; controllerChooses?: true } } = {},
): LowerResult<Effects> {
  const at = { at: token.span, rule: token.rule };
  const blocked = missingFeatures(['token:copyOf']);
  if (blocked.length > 0) return { ok: false, needs: blocked, ...at };
  const count = lowerAmount(token.count, ctx, clause.rule);
  if (!count.ok) return count;
  // Arcane Artisan (CR 707.2, 400.7j): the bare "a copy of that card" is read only for the card an instruction before it made the player exile and the engine names `moved`: the card of
  // another reading (the target of an exile, whose object the exile replaced) is not read.
  // Gyrus, Waker of Corpses (CR 400.7j, 608.2c): "exile target creature card ... from your graveyard. If you do, create a token that's a copy of that card": the binding pass names the
  // card by the target the exile took, and the card is the one that exile put into exile, the engine's `moved`. Only the bare "that card" reads it so: the copies with an exception
  // ("... a copy of it, except ...") of the same kind of exile keep the target as their source.
  const ofExiledTarget =
    token.rule === 'token.copy-that-card' &&
    copyOf.det === 'anaphor' &&
    ctx.chosenExiled &&
    copyOf.ref !== undefined &&
    copyOf.ref === ctx.exiledRef;
  if (
    token.rule === 'token.copy-that-card' &&
    !ofExiledTarget &&
    !(copyOf.det === 'anaphor' && copyOf.ref === 'moved' && ctx.chosenExiled)
  ) {
    return { ok: false, needs: [], ...at };
  }
  const missingMoved = ofExiledTarget ? missingFeatures(['selector:moved']) : [];
  if (missingMoved.length > 0) return { ok: false, needs: missingMoved, ...at };
  const object: LowerResult<ObjectRef> = ofExiledTarget
    ? { ok: true, value: { kind: 'moved' }, rule: copyOf.rule }
    : copySourceOf(copyOf, ctx);
  if (!object.ok) return object;
  // "..., except it's a 4/4 black Zombie" (D-382, CR 707.9b): the characteristics the copy has instead of the ones it copies.
  let exceptions: Record<string, unknown> = {};
  if (token.copyExcept !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    const colors: Color[] = [];
    for (const word of token.copyExcept.colors) {
      const letter = colorLetter(word);
      if (letter === undefined) return { ok: false, needs: [], ...at };
      colors.push(letter);
    }
    // Sauron, the Necromancer (CR 707.9a, 707.9b): "with menace": the keywords the copy has besides the abilities it copies.
    const keywordAbilities: Ability[] = [];
    for (const word of token.copyExcept.keywords ?? []) {
      const kind = keywordKind(word);
      if (kind === undefined || !isGrantable(kind)) return { ok: false, needs: [], ...at };
      keywordAbilities.push({ kind: 'keyword', keyword: plainKeyword(kind) });
    }
    exceptions = {
      setPt: { power: token.copyExcept.power, toughness: token.copyExcept.toughness },
      setColors: colors,
      setCreatureTypes: [...token.copyExcept.subtypes],
      ...(keywordAbilities.length === 0 ? {} : { abilities: keywordAbilities }),
    };
  }
  // "..., except it's a 4/4 Dragon creature with flying in addition to its other types" (Will of the Temur, issue 103, CR 707.9b): the values the copy has besides the ones it copies.
  if (token.copyExceptAdditive !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    const extra = token.copyExceptAdditive;
    const abilities: Ability[] = [];
    for (const word of extra.keywords) {
      const kind = keywordKind(word);
      if (kind === undefined || !isGrantable(kind)) return { ok: false, needs: [], ...at };
      abilities.push({ kind: 'keyword', keyword: plainKeyword(kind) });
    }
    const types = extra.cardTypes.filter((t): t is CardType => CARD_TYPES.includes(t as CardType));
    if (types.length !== extra.cardTypes.length) return { ok: false, needs: [], ...at };
    exceptions = {
      ...exceptions,
      setPt: { power: extra.power, toughness: extra.toughness },
      // Issue 105 (Saheeli, Radiant Creator): "a 5/5 artifact creature in addition to its other types" names no creature type.
      ...(extra.subtypes.length === 0 ? {} : { addSubtypes: [...extra.subtypes] }),
      // Haunting Imitation: "it's a Spirit in addition to its other types" names no card type.
      ...(types.length === 0 ? {} : { addTypes: types }),
      ...(abilities.length === 0 ? {} : { abilities }),
    };
    // Anikthea (CR 707.9b): "a 3/3 black Zombie creature in addition to its other types": the copy is exactly that color.
    if (extra.colors !== undefined) {
      const colors: Color[] = [];
      for (const word of extra.colors) {
        const letter = colorLetter(word);
        if (letter === undefined) return { ok: false, needs: [], ...at };
        colors.push(letter);
      }
      exceptions = { ...exceptions, setColors: colors };
    }
    // Ratadrabik of Urborg, The Jolly Balloon Man (CR 707.9b): "in addition to its other colors".
    if (extra.addColors !== undefined) {
      const colors: Color[] = [];
      for (const word of extra.addColors) {
        const letter = colorLetter(word);
        if (letter === undefined) return { ok: false, needs: [], ...at };
        colors.push(letter);
      }
      exceptions = { ...exceptions, addColors: colors };
    }
  }
  // "..., except its name is ~'s Warform" (Mishra, Eminent One, CR 707.9a, 707.9b): the name of the copy, with the card's own short name where the text said the tilde.
  if (token.copyName !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    if (token.copyName.includes('~') && ctx.selfName === '') return { ok: false, needs: [], ...at };
    exceptions = { ...exceptions, setName: token.copyName.split('~').join(ctx.selfName) };
  }
  if (token.copyLegendaryOnly !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    exceptions = { ...exceptions, legendary: true, setSubtypes: [token.copyLegendaryOnly] };
  }
  // "..., except it's legendary" (Adagia, CR 707.9b, 205.4a).
  if (token.copyIsLegendary === true) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    exceptions = { ...exceptions, legendary: true };
  }
  // "..., except it's not legendary and its starting loyalty is 1" (Galadriel deck group 3, CR 707.9b, 205.4a, 306.5b): the supertype and the loyalty of the copy.
  if (token.copyNotLegendary === true || token.copyStartingLoyalty !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    exceptions = {
      ...exceptions,
      ...(token.copyNotLegendary === true ? { notLegendary: true } : {}),
      ...(token.copyStartingLoyalty === undefined
        ? {}
        : { startingLoyalty: token.copyStartingLoyalty }),
    };
  }
  // "..., except it enters with an additional +1/+1 counter on it" (Littjara Mirrorlake, CR 707.9b, 614.1c, 122.6): the counters the token enters with.
  if (token.copyEntersWithCounters !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    exceptions = { ...exceptions, entersWithCounters: { ...token.copyEntersWithCounters } };
  }
  // "..., except it isn't legendary, it's an Illusion artifact in addition to its other types, and it has haste" (Reg Barclay, CR 707.9b, 205.4a): types and keywords besides the copied ones.
  if (token.copyAddsTypes !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    const extra = token.copyAddsTypes;
    const abilities: Ability[] = [];
    for (const word of extra.keywords) {
      const kind = keywordKind(word);
      if (kind === undefined || !isGrantable(kind)) return { ok: false, needs: [], ...at };
      abilities.push({ kind: 'keyword', keyword: plainKeyword(kind) });
    }
    const types = extra.cardTypes.filter((t): t is CardType => CARD_TYPES.includes(t as CardType));
    if (types.length !== extra.cardTypes.length) return { ok: false, needs: [], ...at };
    exceptions = {
      ...exceptions,
      // Feldon of the Third Path: "an artifact in addition to its other types" names no creature type.
      ...(extra.subtypes.length === 0 ? {} : { addSubtypes: [...extra.subtypes] }),
      // Irenicus's Vile Duplication: "the token has flying and it isn't legendary" names no type at all.
      ...(types.length === 0 ? {} : { addTypes: types }),
      ...(abilities.length === 0 ? {} : { abilities }),
    };
  }
  // "..., except it's an artifact and it loses all other card types" (Espers to Magicite, CR 707.9b): the card types the copy has instead of the ones it copies.
  if (token.copySetTypes !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    const types = token.copySetTypes.filter((t): t is CardType =>
      CARD_TYPES.includes(t as CardType),
    );
    if (types.length === 0 || types.length !== token.copySetTypes.length) {
      return { ok: false, needs: [], ...at };
    }
    exceptions = { ...exceptions, setTypes: types };
  }
  // "..., except the token is 1/1" (Endless Evil, CR 707.9b, 707.9d): only the power and the toughness of the copy are given.
  if (token.copySetPt !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    exceptions = { ...exceptions, setPt: { ...token.copySetPt } };
  }
  // "..., except it's 1/1 and it's a Nightmare in addition to its other types" (Nightmare Shepherd, CR 707.9b): creature types besides the copied ones.
  if (token.copyAddsSubtypes !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    if (token.copyAddsSubtypes.length === 0) return { ok: false, needs: [], ...at };
    exceptions = { ...exceptions, addSubtypes: [...token.copyAddsSubtypes] };
  }
  // "..., except their power is half that creature's power and their toughness is half ... Round up each time" (Saw in Half, CR 707.9b, 107.1a).
  if (token.copyHalfPt === true) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    exceptions = { ...exceptions, halfPt: true };
  }
  // "..., except they have \"When ~ enters, it fights up to one target creature you don't control.\"" (Aggressive Biomancy, CR 707.9b): quoted abilities the copies have besides the copied ones.
  if (token.copyAbilities !== undefined) {
    const missing = missingFeatures(['token:copyExceptions']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    const granted: Ability[] = [];
    for (const quoted of token.copyAbilities) {
      const lowered = lowerQuotedGrantedAbility(quoted, clause, ctx);
      if (!lowered.ok) return lowered;
      granted.push(lowered.value);
    }
    const kept = Array.isArray(exceptions.abilities) ? (exceptions.abilities as Ability[]) : [];
    exceptions = { ...exceptions, abilities: [...kept, ...granted] };
  }
  // "Create a tapped token that's a copy of ...": the token enters tapped (CR 110.5b).
  if (token.tapped === true) {
    const missing = missingFeatures(['token:tapped']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
  }
  // Hour of Eternity (CR 608.2c, 707.9b): "For each card exiled this way, create a token that's a copy of that card": the cards the exile before it moved, one at a time, each with
  // a copy of itself (`moved` inside `forEachObject` names that one card), so a card that was not exiled makes no token.
  if (
    object.value.kind === 'moved' &&
    typeof count.value === 'object' &&
    count.value.kind === 'movedCount'
  ) {
    const missing = missingFeatures(['effect:forEachObject', 'selector:moved']);
    if (missing.length > 0) return { ok: false, needs: missing, ...at };
    return {
      ok: true,
      value: [
        {
          kind: 'forEachObject',
          objects: { kind: 'moved' },
          effect: {
            kind: 'createToken',
            token: { kind: 'copyOf', object: object.value, ...exceptions },
            count: 1,
            ...(token.tapped === true ? { tapped: true as const } : {}),
            ...entering,
            ...by,
          },
        },
      ],
      rule: clause.rule,
    };
  }
  return {
    ok: true,
    value: [
      {
        kind: 'createToken',
        token: { kind: 'copyOf', object: object.value, ...exceptions },
        count: count.value,
        ...(token.tapped === true ? { tapped: true as const } : {}),
        ...entering,
        ...by,
      },
    ],
    rule: clause.rule,
  };
}
