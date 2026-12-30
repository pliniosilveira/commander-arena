/**
 * Clause lowerings of stage P5: the continuous effects of a resolving spell or ability (CR 611.2a,
 * 613) and the flicker sentence. Same contract as effects.ts: each declares the engine features it
 * needs and is checked before it runs. Every continuous effect here lasts until end of turn, the
 * one duration the engine runs (`duration:untilEndOfTurn`), and the clause must state it.
 */
import type {
  CardType,
  Color,
  Effect,
  Keyword,
  ObjectFilter,
  ObjectSelector,
  PtAmount,
  Supertype,
} from '@commander-arena/engine';
import type { IrClause, IrTypeList } from '../ir/types';
import { grantedKeyword, keywordKind } from '../rules/keyword/vocabulary';
import { lowerAmount } from './amounts';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { missingFeatures } from './features';
import { stillNames } from './groups';
import { colorLetter, itemsOf, lowerFilter, objectSelectorOf } from './nouns';
import type { Lowering, LowerResult } from './types';

const END = 'untilEndOfTurn' as const;
const NEXT_TURN = 'untilYourNextTurn' as const;

/** "It" may be the permanent whose event caused the trigger (D-133): the continuous effects read it. */
const TRIGGER_SUBJECT = { triggerSubject: true } as const;

const endsWithTurn = (clause: IrClause) => clause.duration?.scope === 'untilEndOfTurn';
const endsWithYourNextTurn = (clause: IrClause) => clause.duration?.scope === 'untilYourNextTurn';

/**
 * "Target creature gains flying until end of turn" (CR 613.1f): a keyword without parameters the
 * engine can grant. The rule reads only those words; the lowering checks them again, so a keyword
 * that cannot be granted is never lowered whatever read it.
 */
export const GRANT_KEYWORD: Lowering<IrClause, Effects> = {
  head: 'grantKeyword',
  id: 'lower.grant-keyword',
  needs: ['effect:grantKeyword', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const word = arg(clause, 'keyword');
    // "... for as long as ~ remains on the battlefield" (stage P50, D-207, CR 611.2b): the duration of an ability of a permanent.
    const whileRemains = clause.duration?.scope === 'whileSelfRemains';
    // "... for as long as you control ~" (stage P68, D-229, CR 611.2b): ends as the permanent leaves or another player controls it.
    const whileControlling = clause.duration?.scope === 'whileYouControlSelf';
    const nextTurn = endsWithYourNextTurn(clause);
    // CR 611.2a (Waker of the Wilds): "That land becomes a 0/0 Elemental creature with haste." has no duration, so the keyword lasts as long as the permanent stays; only the sentence that says so.
    const forGood = clause.duration === undefined && arg(clause, 'forGood')?.kind === 'flag';
    if (
      word?.kind !== 'keywordName' ||
      (!endsWithTurn(clause) && !nextTurn && !whileRemains && !whileControlling && !forGood)
    ) {
      return failure(clause);
    }
    // CR 611.2a, 500.1: "gain indestructible until your next turn", a keyword without parameters; it ends as the next turn of the controller begins.
    if (nextTurn) {
      if (word.protection !== undefined) return failure(clause);
      const blocked = missingFeatures(['duration:untilYourNextTurn']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    if (whileRemains || whileControlling) {
      const blocked = missingFeatures([
        whileRemains ? 'duration:forAsLongAsThisRemains' : 'duration:forAsLongAsYouControlThis',
      ]);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    // CR 702.11d (Veil of Summer): "gain hexproof from blue and from black" until end of turn: the engine's `hexproofFrom` keyword with the colors named.
    if (word.hexproofFrom !== undefined) {
      if (!endsWithTurn(clause)) return failure(clause);
      const blocked = missingFeatures(['keyword:hexproofFrom']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      const colors = word.hexproofFrom.map(colorLetter);
      if (colors.length === 0 || colors.some((c) => c === undefined)) return failure(clause);
      const keyword: Keyword = { kind: 'hexproofFrom', colors: colors as Color[] };
      return eachObject(
        clause,
        ctx,
        (objects) => ({ kind: 'grantKeyword', objects, keyword, duration: END }),
        'objects',
        { ...TRIGGER_SUBJECT, token: true, eachMention: true, moved: true },
      );
    }
    // D-451, D-452 (CR 702.16): "gains protection from red", "gains protection from the color of your choice" until end of turn: the engine's `grantKeyword` of a
    // protection, whose color is asked as the effect resolves when the text leaves it to the controller. Only for the turn (the engine asks nothing for a longer duration).
    if (word.protection !== undefined) {
      if (!endsWithTurn(clause)) return failure(clause);
      const blocked = missingFeatures(['keyword:protection']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      const protection = word.protection;
      let keyword: Keyword;
      if ('cardTypes' in protection) {
        // Seasoned Dungeoneer (CR 702.16a, 205.2a): "gains protection from creatures", the engine's protection from card types.
        keyword = {
          kind: 'protection',
          from: 'cardType',
          types: protection.cardTypes as CardType[],
        };
      } else if ('choice' in protection) {
        // D-514 (CR 702.16a, 608.2d): the card type of the controller's choice, asked as the effect resolves, as the color is.
        keyword = {
          kind: 'protection',
          from:
            protection.choice === 'cardType'
              ? 'cardTypeOfChoice'
              : protection.choice === 'colorlessOrColor'
                ? 'colorlessOrColorOfChoice'
                : 'colorOfChoice',
        };
      } else {
        const colors = protection.colors.map(colorLetter);
        if (colors.some((c) => c === undefined) || colors.length === 0) return failure(clause);
        keyword = { kind: 'protection', from: 'color', colors: colors as Color[] };
      }
      return eachObject(
        clause,
        ctx,
        (objects) => ({ kind: 'grantKeyword', objects, keyword, duration: END }),
        'objects',
        { ...TRIGGER_SUBJECT, token: true, eachMention: true, moved: true },
      );
    }
    // D-472, D-473: a keyword without parameters, "afflict 3" or a landwalk; each word is one node of the engine's.
    const keyword = grantedKeyword(word.name);
    if (keyword === undefined) return failure(clause);
    if (
      keyword.kind === 'afflict' ||
      keyword.kind === 'mobilize' ||
      keyword.kind === 'firebending' ||
      keyword.kind === 'landwalk'
    ) {
      const blocked = missingFeatures([`keyword:${keyword.kind}`]);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'grantKeyword',
        objects,
        keyword,
        duration: whileRemains
          ? ('forAsLongAsThisRemains' as const)
          : whileControlling
            ? ('forAsLongAsYouControlThis' as const)
            : nextTurn
              ? ('untilYourNextTurn' as const)
              : forGood
                ? ('permanent' as const)
                : END,
      }),
      'objects',
      { ...TRIGGER_SUBJECT, token: true, eachMention: true, moved: true },
    );
  },
};

/**
 * "Target creature can't be blocked this turn" (CR 509.1b, 611.2a): the engine's `restrict` on the
 * one creature the clause names. "This turn" ends in the cleanup step like "until end of turn"
 * (CR 514.2). Only the restrictions an effect can give for a turn are lowered (the engine's
 * `RESTRICTABLE_BY_EFFECT`); the rule reads no others, and the lowering checks again.
 */
export const RESTRICT: Lowering<IrClause, Effects> = {
  head: 'restrict',
  id: 'lower.restrict',
  needs: ['effect:restrict', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const given = arg(clause, 'restriction');
    const scope = clause.duration?.scope;
    if (given?.kind !== 'restrictionKind') return failure(clause);
    // "for as long as you control ~" (stage P45, D-197, CR 611.2b): the duration of an ability of a permanent.
    const whileControlling = scope === 'whileYouControlSelf';
    // "for as long as ~ remains on the battlefield" (issue 103, CR 611.2b): "it can't attack or block" with the duration of the effect that took the permanent.
    const whileRemains = scope === 'whileSelfRemains';
    // "attacks this combat if able" (issue 144, CR 506.1, 508.1d): the requirement of one combat, the engine's `thisCombat`.
    const thisCombat = scope === 'thisCombat';
    // "attacks during its controller's next combat phase if able" (Sizzling Soloist, CR 508.1d, 611.2a): the engine's `untilItsControllersNextCombat`.
    const controllersCombat = scope === 'untilItsControllersNextCombat';
    // "for as long as ~ remains tapped" (Immovable Rod, CR 611.2b): "can't attack or block" while the permanent with the ability stays tapped.
    const whileTapped = scope === 'whileSelfTapped';
    // "Until your next turn, target creature can't be blocked" (Sly Instigator, CR 611.2a, 500.1): the engine's `untilYourNextTurn`, with `cantBeBlocked`, `cantAttack` or `cantBlock`.
    const nextTurn = scope === 'untilYourNextTurn';
    if (
      scope !== 'thisTurn' &&
      scope !== 'untilEndOfTurn' &&
      !whileControlling &&
      !whileRemains &&
      !thisCombat &&
      !controllersCombat &&
      !nextTurn &&
      !whileTapped
    ) {
      return failure(clause);
    }
    if (controllersCombat) {
      if (given.restriction !== 'attacksEachCombat') return failure(clause);
      const blocked = missingFeatures(['duration:untilItsControllersNextCombat']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    if (whileTapped) {
      if (given.restriction !== 'cantAttack' && given.restriction !== 'cantBlock') {
        return failure(clause);
      }
      const blocked = missingFeatures(['duration:forAsLongAsThisRemainsTapped']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    if (nextTurn) {
      // Kaito, Dancing Shadow (CR 611.2a, 500.1): "can't attack or block until your next turn" too, the engine's `untilYourNextTurn` of `cantAttack` and `cantBlock`.
      if (
        given.restriction !== 'cantBeBlocked' &&
        given.restriction !== 'cantAttack' &&
        given.restriction !== 'cantBlock'
      ) {
        return failure(clause);
      }
      const blocked = missingFeatures(['duration:untilYourNextTurn']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    if (thisCombat) {
      if (given.restriction !== 'attacksEachCombat') return failure(clause);
      const blocked = missingFeatures(['duration:thisCombat']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    if (whileControlling || whileRemains) {
      const blocked = missingFeatures([
        whileRemains ? 'duration:forAsLongAsThisRemains' : 'duration:forAsLongAsYouControlThis',
      ]);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    const { restriction } = given;
    if (
      restriction !== 'cantBlock' &&
      // "can't attack or block this turn" (Endbringer, issue 115, CR 508.1a): `cantAttack` for the turn too.
      (restriction !== 'cantAttack' ||
        (!whileRemains &&
          !whileTapped &&
          !nextTurn &&
          scope !== 'thisTurn' &&
          scope !== 'untilEndOfTurn')) &&
      restriction !== 'cantBeBlocked' &&
      restriction !== 'attacksEachCombat' &&
      restriction !== 'mustBeBlocked' &&
      restriction !== 'mustBeBlockedByAll' &&
      restriction !== 'mustBlock' &&
      // CR 609.4, 702.3b, 510.1a: "can attack this turn as though it didn't have defender", "assigns combat damage equal to its toughness rather than its power".
      restriction !== 'canAttackAsThoughNoDefender' &&
      restriction !== 'assignsDamageByToughness' &&
      // CR 510.1a: "~ assigns no combat damage this turn" (Ophidian).
      restriction !== 'assignsNoCombatDamage'
    ) {
      return failure(clause);
    }
    // "can't be blocked this turn except by Spirits" (CR 509.1b): the creatures that can't block, as the engine's `restrict.blockers`.
    let blockers: ObjectFilter | undefined;
    if (given.blockers !== undefined) {
      if (restriction !== 'cantBeBlocked') return failure(clause);
      const blocked = missingFeatures(['selector:restrictBlockers']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      const lowered = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: given.blockers,
        upTo: false,
        plural: true,
        other: false,
        span: clause.span,
        rule: clause.rule,
      });
      if (!lowered.ok) return lowered;
      blockers = lowered.value;
    }
    // One chosen creature (the engine's `restrict` of a target, as its fixtures write it), or every
    // creature of a group as the effect begins (`each`, CR 611.2c).
    const noun = operand(clause, 'objects');
    // CR 609.4, 611.2c (Wakestone Gargoyle): "Creatures you control with defender can attack this turn as though they didn't have defender": the group is read when the rule asks, not fixed as the
    // effect resolves, so the engine's `restrictGroup` (a creature that matches later in the turn is affected too).
    if (
      (restriction === 'canAttackAsThoughNoDefender' ||
        restriction === 'assignsDamageByToughness') &&
      noun?.kind === 'noun' &&
      noun.det === 'each'
    ) {
      if (scope !== 'thisTurn' && scope !== 'untilEndOfTurn') return failure(clause);
      const blocked = missingFeatures(['effect:restrictGroup']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      const { zone: _zone, ...rest } = noun.filter;
      const creatures = lowerFilter({ ...noun, filter: rest });
      if (!creatures.ok) return creatures;
      const effect: Effect = {
        kind: 'restrictGroup',
        creatures: creatures.value,
        restriction,
        duration: END,
      };
      return { ok: true, value: [effect], rule: clause.rule };
    }
    // Stage P53 (D-212): "~ and that creature each ... attack this turn if able": each of the nouns of a list is one of those.
    const named = noun === undefined ? [] : noun.kind === 'nounList' ? noun.items : [noun];
    if (
      named.length === 0 ||
      !named.every((n) => ['target', 'each', 'self', 'anaphor', 'triggerSubject'].includes(n.det))
    ) {
      return failure(clause);
    }
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'restrict',
        objects,
        restriction,
        ...(blockers === undefined ? {} : { blockers }),
        duration: whileControlling
          ? 'forAsLongAsYouControlThis'
          : whileRemains
            ? 'forAsLongAsThisRemains'
            : whileTapped
              ? 'forAsLongAsThisRemainsTapped'
              : thisCombat
                ? 'thisCombat'
                : controllersCombat
                  ? 'untilItsControllersNextCombat'
                  : nextTurn
                    ? 'untilYourNextTurn'
                    : END,
      }),
      'objects',
      // "That token attacks this combat if able": the token the sentence before made (the noun is bound by the earlier instruction).
      thisCombat ? { ...TRIGGER_SUBJECT, token: true } : TRIGGER_SUBJECT,
    );
  },
};

/** "Target creature loses all abilities until end of turn" (CR 613.1f). */
export const LOSE_ALL_ABILITIES: Lowering<IrClause, Effects> = {
  head: 'loseAllAbilities',
  id: 'lower.lose-all-abilities',
  needs: ['effect:loseAllAbilities', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    // "... for as long as ~ remains on the battlefield" (issue 103, CR 611.2b): the duration of an ability of a permanent.
    const whileRemains = clause.duration?.scope === 'whileSelfRemains';
    // "Until your next turn, up to two target creatures each have base power and toughness 0/3 and lose all abilities" (Will Kenrith, CR 611.2a, 500.1).
    const nextTurn = endsWithYourNextTurn(clause);
    // "For as long as ~ remains tapped, another target permanent loses all abilities" (Immovable Rod, CR 611.2b).
    const whileTapped = clause.duration?.scope === 'whileSelfTapped';
    // Oko (CR 611.2a): the rule said there is no duration on purpose (`lasting`).
    const lasting = clause.duration === undefined && arg(clause, 'lasting')?.kind === 'flag';
    if (!lasting && !endsWithTurn(clause) && !whileRemains && !nextTurn && !whileTapped) {
      return failure(clause);
    }
    if (whileTapped) {
      const blocked = missingFeatures(['duration:forAsLongAsThisRemainsTapped']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    if (whileRemains || nextTurn) {
      const blocked = missingFeatures([
        whileRemains ? 'duration:forAsLongAsThisRemains' : 'duration:untilYourNextTurn',
      ]);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'loseAllAbilities',
        objects,
        duration: lasting
          ? ('permanent' as const)
          : whileRemains
            ? ('forAsLongAsThisRemains' as const)
            : whileTapped
              ? ('forAsLongAsThisRemainsTapped' as const)
              : nextTurn
                ? ('untilYourNextTurn' as const)
                : END,
      }),
      'objects',
      TRIGGER_SUBJECT,
    );
  },
};

/** "Until end of turn, creatures your opponents control lose hexproof and shroud and can't have hexproof or shroud" (CR 702.11b, 702.18a, D-649). */
export const LOSE_HEXPROOF_SHROUD: Lowering<IrClause, Effects> = {
  head: 'loseHexproofShroud',
  id: 'lower.lose-hexproof-shroud',
  needs: ['effect:loseHexproofShroud', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    if (!endsWithTurn(clause)) return failure(clause);
    return eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'loseHexproofShroud', objects, duration: END }),
      'objects',
      TRIGGER_SUBJECT,
    );
  },
};

/**
 * "Permanents your opponents control lose hexproof and indestructible until end of turn" (CR 613.1f, 611.2c): the engine's `loseKeywordEffect`, one for each keyword of the
 * list (parameterless keywords only: `keywordKind` knows them).
 */
export const LOSE_KEYWORDS: Lowering<IrClause, Effects> = {
  head: 'loseKeywords',
  id: 'lower.lose-keywords',
  needs: ['effect:loseKeywordEffect', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const words = arg(clause, 'keywords');
    if (!endsWithTurn(clause) || words?.kind !== 'keywordList') return failure(clause);
    const kinds: Keyword['kind'][] = [];
    for (const name of words.names) {
      const kind = keywordKind(name);
      if (kind === undefined) return failure(clause);
      kinds.push(kind);
    }
    const effects: Effect[] = [];
    for (const keyword of kinds) {
      const lowered = eachObject(clause, ctx, (objects) => ({
        kind: 'loseKeywordEffect',
        objects,
        keyword,
        duration: END,
      }));
      if (!lowered.ok) return lowered;
      effects.push(...lowered.value);
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/** "Target creature has base power and toughness 4/4 until end of turn" (CR 613.4b). */
export const SET_PT: Lowering<IrClause, Effects> = {
  head: 'setPt',
  id: 'lower.set-pt',
  needs: ['effect:setPt', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const base = arg(clause, 'basePt');
    // No duration (Admiral Brass, CR 611.2a): only "it", for as long as the permanent stays; the engine's `permanent`. Also any number of targets (The Bears of Littjara).
    const noun = arg(clause, 'objects');
    const lasting =
      clause.duration === undefined &&
      noun?.kind === 'noun' &&
      (arg(clause, 'lasting')?.kind === 'flag' ||
        noun.det === 'anaphor' ||
        noun.anyNumber === true ||
        // Gigantoplasm (CR 611.2a, 613.4b): "~ has base power and toughness X/X" with no duration lasts while the permanent does.
        (noun.det === 'self' && base?.kind === 'basePt' && base.x === true));
    // Will Kenrith (CR 611.2a, 500.1): "until your next turn" ends as the next turn of the controller begins.
    const nextTurn = endsWithYourNextTurn(clause);
    if (base?.kind !== 'basePt' || (!endsWithTurn(clause) && !lasting && !nextTurn)) {
      return failure(clause);
    }
    if (nextTurn) {
      const blocked = missingFeatures(['duration:untilYourNextTurn']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    // "base power and toughness X/X" (CR 107.3a, 613.4b): the X the ability announced, read as the effect resolves.
    let power: PtAmount = base.power;
    let toughness: PtAmount | null = base.toughness;
    // "base power becomes equal to the number of Towns you control" (CR 613.4b, 608.2h): the amount is read as the effect resolves; the toughness stays.
    if (base.powerOnly === true && base.amount !== undefined) {
      const amount = lowerAmount(base.amount, ctx, clause.rule);
      if (!amount.ok) return amount;
      power = amount.value;
      toughness = null;
    }
    if (base.x === true) {
      const x = lowerAmount({ kind: 'x', span: base.span }, ctx, clause.rule);
      if (!x.ok) return x;
      power = x.value;
      toughness = x.value;
    }
    // "become equal to ~'s power and toughness" (CR 613.4b, 611.2c): read from the source as the effect resolves, then fixed.
    if (base.fromSource === true) {
      const missing = missingFeatures(['amount:powerOf', 'amount:toughnessOf']);
      if (missing.length > 0) {
        return { ok: false, needs: missing, at: clause.span, rule: clause.rule };
      }
      power = { kind: 'powerOf', of: { kind: 'this' } };
      toughness = { kind: 'toughnessOf', of: { kind: 'this' } };
    }
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'setPt',
        objects,
        power,
        toughness,
        duration: lasting ? 'permanent' : nextTurn ? 'untilYourNextTurn' : END,
      }),
      'objects',
      // Ahoy Mateys deck, Admiral Brass (CR 400.7): "it" after "return target ... to the battlefield" is the permanent that came back, a new object, which the engine's `moved` names.
      { ...TRIGGER_SUBJECT, moved: true },
    );
  },
};

/** "Until end of turn, creatures you control ... gain all creature types" (CR 205.3m, 613.1d): every creature type added to the objects, in layer 4. */
export const GAIN_ALL_CREATURE_TYPES: Lowering<IrClause, Effects> = {
  head: 'gainAllCreatureTypes',
  id: 'lower.gain-all-creature-types',
  needs: ['effect:setTypes', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    // No duration (Oko, Lorwyn Liege, CR 611.2a, 205.3m): "Up to one target creature gains all creature types." lasts for good, the engine's `permanent`.
    const lasting = clause.duration === undefined;
    if (!endsWithTurn(clause) && !lasting) return failure(clause);
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'setTypes',
        objects,
        allCreatureTypes: true,
        duration: lasting ? 'permanent' : END,
      }),
      'objects',
      TRIGGER_SUBJECT,
    );
  },
};

/** "Target creature loses all creature types until end of turn" (Amoeboid Changeling, CR 205.3m, 613.1d): every creature type taken from the objects, in layer 4. */
export const LOSE_ALL_CREATURE_TYPES: Lowering<IrClause, Effects> = {
  head: 'loseAllCreatureTypes',
  id: 'lower.lose-all-creature-types',
  needs: ['effect:setTypes', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    if (!endsWithTurn(clause)) return failure(clause);
    return eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'setTypes', objects, loseCreatureTypes: true, duration: END }),
      'objects',
      TRIGGER_SUBJECT,
    );
  },
};

/**
 * "Target creature becomes a blue Frog with base power and toughness 1/1 until end of turn": one
 * effect per layer it touches, in the order types (CR 613.1d), colors (CR 613.1e), then base power
 * and toughness (CR 613.4b), for the one object the subject names. The creature types replace the
 * creature types and keep the card types (CR 205.1a, 205.3d), which is `setTypes` with `subtypes`
 * only; the engine refuses a type that is not a creature type.
 */
export const BECOMES: Lowering<IrClause, Effects> = {
  head: 'becomes',
  id: 'lower.becomes',
  needs: ['effect:setTypes', 'effect:setColors', 'effect:setPt', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    const types = arg(clause, 'types');
    const colors = arg(clause, 'colors');
    const base = arg(clause, 'basePt');
    const nextTurn = endsWithYourNextTurn(clause);
    // No duration (CR 611.2a): for good, when the rule that read the words said so (`lasting`); also "They become 6/6 Elemental creatures" of the permanents an earlier sentence
    // named (Nissa, Sage Animist; not a color there) and "each creature you control becomes a Phyrexian in addition to its other types" (Breach the Multiverse).
    const lasting =
      clause.duration === undefined &&
      (arg(clause, 'lasting')?.kind === 'flag' ||
        (subject?.kind === 'noun' &&
          subject.det === 'anaphor' &&
          arg(clause, 'colors') === undefined) ||
        (types?.kind === 'typeList' && types.lasting === true));
    if (subject === undefined || (!endsWithTurn(clause) && !nextTurn && !lasting)) {
      return failure(clause);
    }
    if (types !== undefined && types.kind !== 'typeList') return failure(clause);
    if (colors !== undefined && colors.kind !== 'colorSpec') return failure(clause);
    if (base !== undefined && base.kind !== 'basePt') return failure(clause);
    // CR 611.2a, 500.1 (Sylvan Awakening): "until your next turn" is run by `setTypes`, `setColors` and `setPt`; not with all creature types.
    if (nextTurn) {
      if (types?.allCreatureTypes === true) return failure(clause);
      const blocked = missingFeatures(['duration:untilYourNextTurn']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    const letters: Color[] = [];
    for (const word of colors?.colors ?? []) {
      const letter = colorLetter(word);
      if (letter === undefined) return failure(clause);
      letters.push(letter);
    }
    // "becomes an X/X ... creature, where X is ..." (Cactus Preserve, CR 107.3a, 613.4b): the X the sentence defines, worked out as the effect resolves.
    let pt: { power: PtAmount; toughness: PtAmount } | undefined;
    if (base?.amount !== undefined) {
      const x = lowerAmount(base.amount, ctx, clause.rule);
      if (!x.ok) return x;
      pt = { power: x.value, toughness: x.value };
    } else if (base?.x === true) {
      const x = lowerAmount({ kind: 'x', span: base.span }, ctx, clause.rule);
      if (!x.ok) return x;
      pt = { power: x.value, toughness: x.value };
    } else if (base !== undefined && base.ownManaValue !== true) {
      pt = { power: base.power, toughness: base.toughness };
    }
    const effects: Effect[] = [];
    for (const item of itemsOf(subject)) {
      const objects = objectSelectorOf(item, ctx, TRIGGER_SUBJECT);
      if (!objects.ok) return objects;
      // "... each equal to its mana value" (CR 202.3, 613.4b): the mana value of the one target, read as the effect resolves.
      if (base?.ownManaValue === true) {
        if (objects.value.kind !== 'target') return failure(clause);
        const amount: PtAmount = { kind: 'manaValueOf', of: objects.value };
        pt = { power: amount, toughness: amount };
      }
      // CR 608.2c (Rise and Shine): a noncreature permanent that becomes a creature for good is remembered, as the words that named it stop describing it.
      const remember =
        lasting &&
        item.filter.notTypes?.includes('creature') === true &&
        types?.cardTypes?.includes('creature') === true;
      const made = becoming(
        objects.value,
        types,
        colors && letters,
        pt,
        lasting ? 'permanent' : nextTurn ? NEXT_TURN : END,
        colors?.additive === true,
        remember,
      );
      // CR 611.2c: a group is read again by each effect, so an effect that changes what the group asks about must be the last one.
      if (made.slice(0, -1).some((before) => !stillNames(before, objects.value))) {
        return failure(clause);
      }
      effects.push(...made);
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Target land becomes the basic land type of your choice until end of turn" (Tideshaper Mystic; CR 305.7, 608.2d, 611.2c): the engine's `chooseCreatureType` of `basicLandType` (asked as it
 * resolves) and a `setTypes` with `chosenBasicLandType` for the land the subject names, until end of turn.
 */
export const BECOMES_CHOSEN_BASIC_LAND_TYPE: Lowering<IrClause, Effects> = {
  head: 'becomesChosenBasicLandType',
  id: 'lower.becomes-chosen-basic-land-type',
  needs: ['effect:chooseCreatureType', 'selector:chooseBasicLandType', 'effect:setTypes'],
  takesDuration: true,
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    if (subject === undefined || !endsWithTurn(clause)) return failure(clause);
    const items = itemsOf(subject);
    const only = items.length === 1 ? items[0] : undefined;
    if (only === undefined) return failure(clause);
    const objects = objectSelectorOf(only, ctx, TRIGGER_SUBJECT);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [
        { kind: 'chooseCreatureType', basicLandType: true },
        { kind: 'setTypes', objects: objects.value, chosenBasicLandType: true, duration: END },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "~ becomes the creature type of your choice until end of turn" (Mistform Stalker; CR 205.3m, 608.2d, 611.2c): the engine's `chooseCreatureType` (asked as it resolves) and a `setTypes`
 * with `chosenCreatureType` for the creature the subject names, until end of turn.
 */
export const BECOMES_CHOSEN_CREATURE_TYPE: Lowering<IrClause, Effects> = {
  head: 'becomesChosenCreatureType',
  id: 'lower.becomes-chosen-creature-type',
  needs: ['effect:chooseCreatureType', 'effect:setTypes'],
  takesDuration: true,
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    if (subject === undefined || !endsWithTurn(clause)) return failure(clause);
    const items = itemsOf(subject);
    const only = items.length === 1 ? items[0] : undefined;
    if (only === undefined) return failure(clause);
    const objects = objectSelectorOf(only, ctx, TRIGGER_SUBJECT);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [
        { kind: 'chooseCreatureType' },
        { kind: 'setTypes', objects: objects.value, chosenCreatureType: true, duration: END },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Until end of turn, you may have ~ become an X/X Insect artifact creature with flying, where X is the result" (Ebony Fly; CR 611.2a, 613.1d, 613.1f, 613.4b, 608.2d): the engine's `may` of
 * the continuous effects `becomes` and a keyword grant make (`setTypes`, `setPt`, `grantKeyword`), asked as the effect resolves, after the roll whose result X is.
 */
export const MAY_BECOME_CREATURE: Lowering<IrClause, Effects> = {
  head: 'mayBecomeCreature',
  id: 'lower.may-become-creature',
  needs: [
    'effect:may',
    'effect:sequence',
    'effect:setTypes',
    'effect:setPt',
    'effect:grantKeyword',
    'duration:untilEndOfTurn',
  ],
  takesDuration: true,
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    const word = arg(clause, 'keyword');
    if (subject?.kind !== 'noun' || subject.det !== 'self' || word?.kind !== 'keywordName') {
      return failure(clause);
    }
    const becomes = BECOMES.lower({ ...clause, verb: 'becomes' }, ctx);
    if (!becomes.ok) return becomes;
    const grant = GRANT_KEYWORD.lower(
      { ...clause, verb: 'grantKeyword', args: { objects: subject, keyword: word } },
      ctx,
    );
    if (!grant.ok) return grant;
    return {
      ok: true,
      value: [
        { kind: 'may', effect: { kind: 'sequence', effects: [...becomes.value, ...grant.value] } },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Until end of turn, each planeswalker you control becomes a 4/4 red Dragon creature" (Sarkhan the Masterless; CR 613.1d, 613.1e, 613.4b, 611.2a, 205.1a): the group is fixed as each
 * effect begins, so the colors come before the types (the objects are still the planeswalkers then), and the types, with the base power and toughness, are one effect that replaces the card types
 * (the permanent is no longer a planeswalker, and keeps its loyalty counters and abilities).
 */
export const BECOMES_CREATURE_GROUP: Lowering<IrClause, Effects> = {
  head: 'becomesCreatureGroup',
  id: 'lower.becomes-creature-group',
  needs: ['effect:setTypes', 'effect:setColors', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    const types = arg(clause, 'types');
    const colors = arg(clause, 'colors');
    const base = arg(clause, 'basePt');
    if (subject === undefined || !endsWithTurn(clause)) return failure(clause);
    if (types?.kind !== 'typeList' || colors?.kind !== 'colorSpec' || base?.kind !== 'basePt') {
      return failure(clause);
    }
    const letters: Color[] = [];
    for (const word of colors.colors) {
      const letter = colorLetter(word);
      if (letter === undefined) return failure(clause);
      letters.push(letter);
    }
    const effects: Effect[] = [];
    for (const item of itemsOf(subject)) {
      const objects = objectSelectorOf(item, ctx, TRIGGER_SUBJECT);
      if (!objects.ok) return objects;
      if (objects.value.kind !== 'each') return failure(clause);
      effects.push(
        { kind: 'setColors', objects: objects.value, colors: letters, duration: END },
        {
          kind: 'setTypes',
          objects: objects.value,
          types: (types.cardTypes ?? []) as CardType[],
          ...(types.subtypes.length === 0 ? {} : { subtypes: types.subtypes }),
          basePt: { power: base.power, toughness: base.toughness },
          duration: END,
        },
      );
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};

function becoming(
  objects: ObjectSelector,
  types: IrTypeList | undefined,
  colors: readonly Color[] | undefined,
  base: { power: PtAmount; toughness: PtAmount } | undefined,
  duration: typeof END | typeof NEXT_TURN | 'permanent',
  additiveColors = false,
  remember = false,
): Effect[] {
  const out: Effect[] = [];
  // "Each noncreature artifact you control becomes a 4/4 artifact creature" (stage P64, D-217, CR 611.2c, 613.4b): a group is fixed once, as the effect begins, so its
  // types and its base power and toughness are one effect (a second one would read "noncreature" again, after the first made them creatures).
  if (
    types?.cardTypes?.includes('creature') === true &&
    types.replacesCreatureTypes !== true &&
    base !== undefined &&
    (objects.kind === 'each' || remember) &&
    colors === undefined &&
    typeof base.power === 'number' &&
    typeof base.toughness === 'number'
  ) {
    return [
      {
        kind: 'setTypes',
        objects,
        types: types.cardTypes as CardType[],
        // "... 3/3 Construct Assassin artifact creatures in addition to their other types" (Vihaan, Goldwaker): the creature types come with the card types, in the same effect.
        ...(types.subtypes.length === 0 ? {} : { subtypes: types.subtypes }),
        ...(types.additive === true ? { additive: true as const } : {}),
        basePt: { power: base.power, toughness: base.toughness },
        duration,
        ...(remember ? { remember: true as const } : {}),
      },
    ];
  }
  // "becomes a Golem artifact creature" (CR 205.1b): the creature types it had are removed first, and the ones listed added with the card types.
  if (types?.replacesCreatureTypes === true) {
    out.push({ kind: 'setTypes', objects, loseCreatureTypes: true, duration });
  }
  if (types !== undefined) {
    // "an artifact creature" adds to the types the object has (CR 205.1b); creature types alone
    // replace the creature types and keep the card types (CR 205.1a, 205.3d).
    out.push({
      kind: 'setTypes',
      objects,
      ...(types.cardTypes === undefined ? {} : { types: types.cardTypes as CardType[] }),
      ...(types.subtypes.length === 0 ? {} : { subtypes: types.subtypes }),
      ...(types.additive === true ? { additive: true as const } : {}),
      ...(types.supertypes === undefined || types.additive !== true
        ? {}
        : { supertypes: types.supertypes as Supertype[] }),
      duration,
    });
    // CR 205.4a, 205.1a (Sarkhan, the Dragonspeaker): "becomes a legendary 4/4 red Dragon creature" replaces the card types and adds the supertype: a second, additive effect of the
    // same layer (the engine adds supertypes only with types it adds).
    if (types.supertypes !== undefined && types.additive !== true) {
      out.push({
        kind: 'setTypes',
        objects,
        ...(types.cardTypes === undefined ? {} : { types: types.cardTypes as CardType[] }),
        ...(types.subtypes.length === 0 ? {} : { subtypes: types.subtypes }),
        additive: true,
        supertypes: types.supertypes as Supertype[],
        duration,
      });
    }
    // CR 205.3m, 613.1d: "with all creature types" is the layer 4 effect of its own (the engine keeps it apart from the types listed).
    if (types.allCreatureTypes === true) {
      out.push({ kind: 'setTypes', objects, allCreatureTypes: true, duration });
    }
  }
  if (colors !== undefined) {
    out.push({
      kind: 'setColors',
      objects,
      colors,
      duration,
      ...(additiveColors ? { additive: true as const } : {}),
    });
  }
  if (base !== undefined) {
    out.push({
      kind: 'setPt',
      objects,
      power: base.power,
      toughness: base.toughness,
      duration,
    });
  }
  return out;
}

/**
 * "Exile target creature, then return it to the battlefield under its owner's control": an `exile`
 * and a `moveToZone` of `moved`, the new object the exile made (CR 400.7, 400.7j), onto the
 * battlefield under the owner's or your control (CR 110.2), tapped when the text says so. The
 * engine refuses it when the target could be an Aura (CR 303.4f).
 */
export const FLICKER: Lowering<IrClause, Effects> = {
  head: 'flicker',
  id: 'lower.flicker',
  needs: ['effect:exile', 'effect:moveToZone', 'selector:moved'],
  lower(clause, ctx): LowerResult<Effects> {
    const what = operand(clause, 'objects');
    const to = arg(clause, 'to');
    if (what?.kind !== 'noun' || to?.kind !== 'zoneSpec') return failure(clause);
    if (to.zone !== 'battlefield' || to.whose === undefined) return failure(clause);
    // CR 712.14a: "... then return him to the battlefield transformed under his owner's control": the permanent comes back with its back face up.
    if (to.transformed === true) {
      const blocked = missingFeatures(['ability:enterTransformed']);
      if (blocked.length > 0) return failure(clause, blocked);
    }
    // Hylda group 3 (Ojutai Exemplars): "Exile ~, then return it ...": the permanent with the ability, which must still be there to be exiled; a spell, or an ability whose
    // permanent is gone by now (a "dies" trigger), has nothing to flicker.
    if (what.det === 'self' && (ctx.owner === 'spell' || ctx.selfGone)) return failure(clause);
    // Gossip's Talent (CR 603.2, 400.7, 400.7j): "Whenever a creature you control deals combat damage to a player, you may exile it, then return it ...": "it" is the permanent the
    // event is about (the engine's `triggerSubject`), still on the battlefield as the ability resolves. Not after a trigger whose subject left it (a dies or leaves trigger).
    const subject = what.det === 'triggerSubject';
    if (subject && (ctx.diesTrigger || ctx.itIsCard || what.plural)) return failure(clause);
    const objects = objectSelectorOf(what, ctx, subject ? { triggerSubject: true } : {});
    if (!objects.ok) return objects;
    const back: Effect = {
      kind: 'moveToZone',
      objects: { kind: 'moved' },
      to: 'battlefield',
      ...(to.tapped === true ? { tapped: true } : {}),
      ...(to.transformed === true ? { transformed: true as const } : {}),
      // Lilysplash Mentor (CR 122.6): "with a +1/+1 counter on it".
      ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
      controller: to.whose,
    };
    return {
      ok: true,
      value: [{ kind: 'exile', objects: objects.value }, back],
      rule: clause.rule,
    };
  },
};

/**
 * "When ~ dies, you may return it to the battlefield under its owner's control at the beginning of your next upkeep." (D-284, CR 603.7, 603.7c, 400.7, 603.10a):
 * the engine's `delayedTrigger` at the controller's next upkeep whose effect moves the card the creature became in the graveyard (`triggerCard`), which is looked
 * for when the delayed ability is created and found again when it triggers. "It" must be the card of a creature that died (`ctx.itDied`: a trigger of `~` dying), not
 * one that left the battlefield some other way, which may be anywhere: the return is not lowered after anything else (`ctx.lowered`, D-287). The "you may" is the ability's own choice; a player asked in a `playersMay` that they do themselves is not the "you" of "your" (refused by the text check of `lowerPlayersMay`, D-287).
 */
export const DELAYED_RETURN_AT_UPKEEP: Lowering<IrClause, Effects> = {
  head: 'delayedReturnAtUpkeep',
  id: 'lower.delayed-return-at-upkeep',
  needs: [
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:triggerCard',
    'selector:triggerSubject',
  ],
  lower(clause, ctx): LowerResult<Effects> {
    const what = operand(clause, 'objects');
    const to = arg(clause, 'to');
    if (what?.kind !== 'noun' || to?.kind !== 'zoneSpec') return failure(clause);
    if (to.zone !== 'battlefield' || to.whose === undefined || to.tapped === true) {
      return failure(clause);
    }
    // D-287: "it" is the dying creature only as the first instruction: after a token made or a card discarded, "it" may name that object instead.
    if (what.det !== 'triggerSubject' || !ctx.itDied || ctx.lowered > 0) return failure(clause);
    // D-287 (CR 608.2d, 603.7): "your next upkeep" is the controller's; for a player asked ("each opponent may return it ...") the engine's `you` is that player. The text check
    // of `lowerPlayersMay` refuses every such sentence (it says "your"), so this is read only when the controller acts (the ability's own "you may", or "may have you").
    const back: Effect = {
      kind: 'moveToZone',
      objects: { kind: 'triggerCard' },
      to: 'battlefield',
      controller: to.whose,
    };
    return {
      ok: true,
      value: [{ kind: 'delayedTrigger', at: { step: 'upkeep', whose: 'you' }, effect: back }],
      rule: clause.rule,
    };
  },
};

/**
 * "Exile up to one target creature or land you control. If you do, return it to the battlefield under its owner's control at the beginning of the next
 * end step." (stage P48, D-205, CR 603.7, 603.7c, 400.7j): the engine's `delayedTrigger` at the end step of each turn whose effect moves what the
 * exile before it moved (`moved`). "It" must be a target an `exile` of the same text sent away; after anything else (a destroy, a sacrifice, a
 * graveyard card) the return is not lowered. The engine refuses a target that could be an Aura (CR 303.4f), as for the flicker.
 */
export const DELAYED_RETURN: Lowering<IrClause, Effects> = {
  head: 'delayedReturn',
  id: 'lower.delayed-return',
  needs: ['effect:delayedTrigger', 'effect:moveToZone', 'selector:moved'],
  lower(clause, ctx): LowerResult<Effects> {
    const what = operand(clause, 'objects');
    const to = arg(clause, 'to');
    if (what?.kind !== 'noun' || to?.kind !== 'zoneSpec') return failure(clause);
    if (to.zone !== 'battlefield' || to.whose === undefined) return failure(clause);
    // The counter (Parting Gust) is put only on the card an exile of the same text moved; the other branches do not carry it.
    if (
      to.counters !== undefined &&
      (what.det === 'triggerSubject' ||
        what.det === 'sacrificed' ||
        what.det === 'equipped' ||
        what.det === 'enchanted')
    ) {
      return failure(clause);
    }
    // Liliana, Defiant Necromancer (CR 603.7, 603.7c, 603.10a, 400.7, 110.2; rules text unchecked): "Whenever a creature dies, return it to the battlefield under your control at the
    // beginning of the next end step": "it" is the card the creature of the trigger became, the first and only instruction of a dies trigger (as `delayedReturnToBattlefield` says it of "that card").
    // Resurrection Orb (CR 603.7, 603.10a, 303.4): "Whenever equipped creature dies, return that card ...": "that card" is the card the host became, the object the trigger is about, said with the
    // words of the attachment the binding pass gave it.
    if (
      what.det === 'triggerSubject' ||
      ((what.det === 'equipped' || what.det === 'enchanted') && ctx.diesTrigger === true)
    ) {
      if (!ctx.diesTrigger || ctx.lowered > 0 || to.tapped === true || clause.optional) {
        return failure(clause);
      }
      return {
        ok: true,
        value: [
          {
            kind: 'delayedTrigger',
            at: { step: 'endStep', whose: 'each' },
            effect: {
              kind: 'moveToZone',
              objects: { kind: 'triggerCard' },
              to: 'battlefield',
              controller: to.whose,
            },
          },
        ],
        rule: clause.rule,
      };
    }
    // The Guardian of Forever (CR 400.7j, 602.2b, 603.7c, 110.2a): "{4}, Sacrifice another nontoken creature: Return that card to the battlefield under its owner's control at the beginning of the
    // next end step.": "that card" is the card the cost sacrificed (the binding pass gives it `det` `sacrificed`), found in the graveyard at the end step as the engine's `sacrificedCostCard`.
    if (what.det === 'sacrificed') {
      if (
        ctx.sacrificedRef !== null ||
        to.whose !== 'owner' ||
        to.tapped === true ||
        to.endStepOf !== undefined ||
        clause.optional
      ) {
        return failure(clause);
      }
      return {
        ok: true,
        value: [
          {
            kind: 'delayedTrigger',
            at: { step: 'endStep', whose: 'each' },
            effect: {
              kind: 'moveToZone',
              objects: { kind: 'sacrificedCostCard' },
              to: 'battlefield',
              controller: 'owner',
            },
          },
        ],
        rule: clause.rule,
      };
    }
    // Lae'zel's Acrobatics: after an exile of a whole group (`ctx.exiledAll`), "those cards" name no target (the binding pass gives them the mention of the group) and are `moved`.
    const ofGroup = ctx.exiledAll && what.det === 'anaphor' && what.plural;
    if (
      !ofGroup &&
      (what.det !== 'anaphor' || what.ref === undefined || what.ref !== ctx.exiledRef)
    ) {
      return failure(clause);
    }
    const back: Effect = {
      kind: 'moveToZone',
      objects: { kind: 'moved' },
      to: 'battlefield',
      ...(to.tapped === true ? { tapped: true } : {}),
      ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
      controller: to.whose,
    };
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: to.endStepOf === 'owner' ? 'owner' : 'each' },
          effect: back,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "When enchanted creature dies, return this card to the battlefield at the beginning of the next end step." (D-657, CR 603.7, 603.7c, 400.7, 303.4f): the engine's `delayedTrigger`
 * at the end step of each turn whose effect puts the card of the Aura that has the ability (`thisCard`, in the graveyard by then) onto the battlefield under the control of the
 * controller of the ability, where it chooses what it enchants (`rules/aura-entry.ts`). Refused anywhere but the "dies" trigger of the attached creature.
 */
export const DELAYED_RETURN_THIS_CARD: Lowering<IrClause, Effects> = {
  head: 'delayedReturnThisCard',
  id: 'lower.delayed-return-this-card',
  needs: ['effect:delayedTrigger', 'effect:moveToZone', 'selector:thisCard'],
  lower(clause, ctx): LowerResult<Effects> {
    if (!ctx.auraDies) return failure(clause);
    const back: Effect = {
      kind: 'moveToZone',
      objects: { kind: 'thisCard' },
      to: 'battlefield',
      controller: 'you',
    };
    return {
      ok: true,
      value: [{ kind: 'delayedTrigger', at: { step: 'endStep', whose: 'each' }, effect: back }],
      rule: clause.rule,
    };
  },
};

/**
 * "When enchanted creature dies, return that card to the battlefield under its owner's control. Return this card to the battlefield attached to that creature at the beginning of the next
 * end step." (issue 89, Gift of Immortality; CR 603.7, 603.7c, 400.7, 303.4f, 303.4g): the engine's `delayedTrigger` at the end step of each turn whose effect puts the card of the Aura that
 * has the ability (`thisCard`) onto the battlefield attached to the creature the return before it put there (`moved`, bound as the delayed ability is created). Refused anywhere but right
 * after that return, in the "dies" trigger of the attached creature.
 */
export const DELAYED_RETURN_THIS_CARD_ATTACHED: Lowering<IrClause, Effects> = {
  head: 'delayedReturnThisCardAttached',
  id: 'lower.delayed-return-this-card-attached',
  needs: [
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:thisCard',
    'ability:delayedReturnAttached',
  ],
  lower(clause, ctx): LowerResult<Effects> {
    if (!ctx.auraDies || !ctx.returnedDyingCard) return failure(clause);
    const back: Effect = {
      kind: 'moveToZone',
      objects: { kind: 'thisCard' },
      to: 'battlefield',
      controller: 'you',
      attachTo: { kind: 'moved' },
    };
    return {
      ok: true,
      value: [{ kind: 'delayedTrigger', at: { step: 'endStep', whose: 'each' }, effect: back }],
      rule: clause.rule,
    };
  },
};

/** A dies trigger can schedule its trigger card to its owner's hand at the next end step (D-599). */
export const DELAYED_RETURN_TO_HAND: Lowering<IrClause, Effects> = {
  head: 'delayedReturnToHand',
  id: 'lower.delayed-return-to-hand',
  needs: [
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:triggerCard',
    'selector:triggerSubject',
  ],
  lower(clause, ctx): LowerResult<Effects> {
    const what = operand(clause, 'objects');
    const to = arg(clause, 'to');
    if (what?.kind !== 'noun' || to?.kind !== 'zoneSpec' || to.zone !== 'hand') {
      return failure(clause);
    }
    if (what.det !== 'triggerSubject' || !ctx.diesTrigger || ctx.lowered > 0) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: { kind: 'moveToZone', objects: { kind: 'triggerCard' }, to: 'hand' },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Whenever ~ or another nontoken creature you control dies, return that card to the battlefield under your control at the beginning of the next end step." (issue 81, Avacyn, Angel
 * of Horror; CR 603.7, 603.10a, 400.7): the engine's `delayedTrigger` at the end step of each turn whose effect puts the card of the trigger onto the battlefield under the control
 * of the controller of the ability. Only the first and only instruction of a "dies" trigger, as the return to the hand is.
 */
export const DELAYED_RETURN_TO_BATTLEFIELD: Lowering<IrClause, Effects> = {
  head: 'delayedReturnToBattlefield',
  id: 'lower.delayed-return-to-battlefield',
  needs: [
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:triggerCard',
    'selector:triggerSubject',
  ],
  lower(clause, ctx): LowerResult<Effects> {
    const what = operand(clause, 'objects');
    const to = arg(clause, 'to');
    if (what?.kind !== 'noun' || to?.kind !== 'zoneSpec' || to.zone !== 'battlefield') {
      return failure(clause);
    }
    if (what.det !== 'triggerSubject' || !ctx.diesTrigger || ctx.lowered > 0) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'triggerCard' },
            to: 'battlefield',
            controller: 'you',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Whenever you sacrifice a Desert and whenever a Desert card is put into your graveyard from your hand or library, put that card onto the battlefield under your control at the
 * beginning of your next end step." (Desert Warfare; CR 603.7, 603.7c, 400.7, 110.2a): the engine's `delayedTrigger` at the controller's next end step whose effect puts the card of the
 * trigger (`triggerCard`: the card the sacrificed permanent became, or the card put into the graveyard) onto the battlefield under the controller's control; a card that left the
 * graveyard before then is a new object and stays where it is. Only the first and only instruction of a trigger whose events are all of these two kinds.
 */
export const DELAYED_PUT_THAT_CARD: Lowering<IrClause, Effects> = {
  head: 'delayedPutThatCard',
  id: 'lower.delayed-put-that-card',
  needs: [
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:triggerCard',
    'selector:triggerSubject',
  ],
  lower(clause, ctx): LowerResult<Effects> {
    const what = operand(clause, 'objects');
    const to = arg(clause, 'to');
    if (what?.kind !== 'noun' || to?.kind !== 'zoneSpec' || to.zone !== 'battlefield') {
      return failure(clause);
    }
    if (what.det !== 'triggerSubject' || !ctx.graveyardCardOfEvent || ctx.lowered > 0) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'you' },
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'triggerCard' },
            to: 'battlefield',
            controller: 'you',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose a player with the most life or tied for most life" (The Black Gate, CR 608.2d, 119.1): the engine's `choosePlayer`; the player is what the instructions after it call "that player".
 */
export const CHOOSE_PLAYER: Lowering<IrClause, Effects> = {
  head: 'choosePlayer',
  id: 'lower.choose-player',
  needs: ['effect:choosePlayer'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'choosePlayer', among: 'mostLife' }], rule: clause.rule };
  },
};

/**
 * "Choose an opponent." (Slithermuse, CR 608.2d, 102.2): the engine's `choosePlayer` among the opponents of the controller; the player is what the instructions after it call "that player".
 */
export const CHOOSE_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'chooseOpponent',
  id: 'lower.choose-opponent',
  needs: ['effect:choosePlayer'],
  lower(clause, ctx) {
    // Boreas Charger (CR 608.2d): "who controls more lands than you": the candidates are the opponents with more lands, and "the difference" after it counts lands.
    if (clause.args.moreThanYou !== undefined) {
      ctx.comparedStat = 'lands';
      return {
        ok: true,
        value: [{ kind: 'choosePlayer', among: 'opponent', moreThanYou: 'lands' }],
        rule: clause.rule,
      };
    }
    // CR 607.2d (Triarch Stalker): an ability that ends with "choose an opponent" has no later instruction that reads the choice, so the permanent keeps it for what its other abilities
    // call "the last chosen player" (`choosePlayer.remember`).
    const lastWords = /(?:^|[.,] ?)choose an opponent\.?$/iu.test(ctx.text.trim());
    return {
      ok: true,
      value: [
        { kind: 'choosePlayer', among: 'opponent', ...(lastWords ? { remember: true } : {}) },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Target creature can't be blocked by creatures that player controls this turn" (The Black Gate, CR 509.1b, 611.2a): the engine's `cantBeBlockedByPlayer` of the player a
 * `choosePlayer` before it in the same ability chose. With no such instruction before it "that player" is nobody the engine can name: refused.
 */
export const CANT_BE_BLOCKED_BY_CHOSEN_PLAYER: Lowering<IrClause, Effects> = {
  head: 'cantBeBlockedByChosenPlayer',
  id: 'lower.cant-be-blocked-by-chosen-player',
  needs: ['effect:cantBeBlockedByPlayer', 'selector:chosenPlayer', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    if (!ctx.choseAPlayer || clause.duration?.scope !== 'thisTurn') return failure(clause);
    const noun = operand(clause, 'objects');
    if (noun?.kind !== 'noun' || noun.det !== 'target') return failure(clause);
    const objects = objectSelectorOf(noun, ctx, TRIGGER_SUBJECT);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [
        { kind: 'cantBeBlockedByPlayer', objects: objects.value, player: { kind: 'chosenPlayer' } },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Change the text of that creature by replacing all instances of one creature type with Vampire" (New Blood, CR 612.1, 612.2, 613.1c): the engine's `chooseCreatureType`, the
 * controller choosing the type to replace as the effect resolves, then the layer 3 `changeText` on the permanent the clause names, with no end (CR 611.2a).
 */
export const CHANGE_TEXT: Lowering<IrClause, Effects> = {
  head: 'changeText',
  id: 'lower.change-text',
  needs: ['effect:changeText', 'effect:chooseCreatureType'],
  lower(clause, ctx) {
    const to = clause.args.to;
    if (to?.kind !== 'name') return failure(clause);
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'changeText', objects, to: to.name, duration: 'permanent' }),
      'objects',
    );
    if (!lowered.ok) return lowered;
    return { ...lowered, value: [{ kind: 'chooseCreatureType' }, ...lowered.value] };
  },
};
