/**
 * Validation of what D-095 adds to the AST: the additional costs of casting a spell (CR 118.8,
 * 601.2b), the alternative cost "without paying its mana cost" (CR 118.9), and the `costReduction`
 * static ability (CR 118.7, 601.2f). `validate.ts` composes these.
 */
import type { AlternativeCost, Cost, ObjectFilter, StaticEffect } from './types';
import { checkBattlefieldFilter } from './validate-attach';
import { isCount, isOneOf, issue, kindOf, type Out } from './validate-base';
import {
  checkCondition,
  checkCost,
  checkCosts,
  checkFilter,
  checkStateAmount,
  filterSome,
} from './validate-parts';

/** The costs a spell may have besides its mana cost (`CardFace.additionalCosts`). */
export const ADDITIONAL_COST_KINDS: readonly Cost['kind'][] = [
  'behold',
  'sacrifice',
  'discard',
  'payLife',
  'payXLife',
  'discardX',
  'exileFromHand',
  'exileAnyFromGraveyard',
  'exileFromGraveyard',
  'blight',
  'waterbend',
  'collectEvidence',
  'removeCountersReduction',
  'mana',
  'tapPermanents',
];

/**
 * CR 118.8, 601.2b: the additional costs of a face. The caster chooses what to sacrifice and discard
 * as the cost is paid, so one of each is allowed. "Pay X life" (`payXLife`, D-103) is allowed once: X is
 * announced as the spell is cast (CR 107.3a, 601.2b); so is "discard X cards" (`discardX`, D-386), alone in its kind. An {X} in an additional mana cost is not (the
 * announcement and the cost would need the same symbol counted twice).
 */
export function checkAdditionalCosts(costs: readonly Cost[], path: string, out: Out): void {
  if (!Array.isArray(costs) || costs.length === 0) {
    issue(out, path, 'additionalCosts must be a non-empty list when present');
    return;
  }
  let sacrifices = 0;
  let discards = 0;
  let xLife = 0;
  let xDiscard = 0;
  let beholds = 0;
  let blights = 0;
  let waterbends = 0;
  let evidences = 0;
  let counterReductions = 0;
  let graveyardExiles = 0;
  let taps = 0;
  costs.forEach((cost, i) => {
    const p = `${path}[${i}]`;
    checkCost(cost, p, out);
    if (!isOneOf(cost?.kind, ADDITIONAL_COST_KINDS)) {
      issue(out, p, `${kindOf(cost)} is not an additional cost a spell can have in this engine`);
      return;
    }
    switch (cost.kind) {
      case 'behold':
        beholds += 1;
        break;
      case 'sacrifice':
        sacrifices += 1;
        // "Sacrifice this" is a cost of a permanent's ability: a spell sacrifices something else.
        if (kindOf(cost.what) === 'this') {
          issue(out, `${p}.what`, 'a spell cannot sacrifice itself as an additional cost');
        }
        // CR 118.8, 701.21a (Bankrupt in Blood): "sacrifice two creatures" is a count of 2 or more, chosen among the permanents that match; not with X or "any number".
        if (
          cost.count !== undefined &&
          (!Number.isSafeInteger(cost.count) ||
            cost.count < 2 ||
            cost.countX === true ||
            cost.anyNumber === true)
        ) {
          issue(
            out,
            `${p}.count`,
            'a spell sacrifices a count of 2 or more permanents as an additional cost, not with X or any number',
          );
        }
        // CR 702.166a (Bargain): one permanent or none, of a filter, and the spell's one sacrifice.
        if (
          cost.bargain !== undefined &&
          (cost.bargain !== true ||
            kindOf(cost.what) === 'this' ||
            cost.count !== undefined ||
            cost.countX !== undefined ||
            cost.anyNumber !== undefined ||
            costs.some((c, j) => j !== i && c?.kind === 'sacrifice'))
        ) {
          issue(
            out,
            `${p}.bargain`,
            'bargain sacrifices one permanent of a filter or none, and is the only sacrifice cost of a spell',
          );
        }
        // D-583: "one or more" is the cost of an activated ability; a spell's optional sacrifice may choose none.
        if (cost.atLeastOne !== undefined) {
          issue(
            out,
            `${p}.atLeastOne`,
            'an additional cost of a spell may sacrifice any number, none included: no atLeastOne (D-583)',
          );
        }
        if (cost.countX === true && cost.anyNumber === true) {
          issue(out, `${p}.countX`, 'a sacrifice cost cannot be both X and any number');
        }
        if (cost.alongside !== undefined) {
          issue(
            out,
            `${p}.alongside`,
            'a sacrifice of several different permanents is the cost of an activated ability',
          );
        }
        if (cost.differentNames !== undefined) {
          issue(
            out,
            `${p}.differentNames`,
            'a sacrifice of permanents with different names is the cost of an activated ability',
          );
        }
        // D-491: "you may sacrifice one or more creatures" is the one sacrifice of the spell, chosen as the cost is paid (the engine's `sacrificeAny`).
        if (cost.anyNumber === true && costs.some((c, j) => j !== i && c?.kind === 'sacrifice')) {
          issue(
            out,
            `${p}.anyNumber`,
            'any number of permanents is the only sacrifice cost of a spell (D-491)',
          );
        }
        break;
      case 'discard':
        discards += 1;
        // D-207: a name picks out cards for the cost of an activated ability. A filter ("discard a land card", CR 701.9, 118.8) is read by a spell's cost too (`discardFilter`).
        if (
          cost.named !== undefined ||
          cost.sameNameAsControlled !== undefined ||
          cost.hand !== undefined ||
          cost.countX !== undefined ||
          cost.random !== undefined ||
          cost.manaValueOfTarget !== undefined
        ) {
          issue(
            out,
            p,
            'an additional cost discards any cards: no name and not the whole hand (D-207, D-626)',
          );
        }
        break;
      case 'payLife':
        if (isCount(cost.amount) && cost.amount < 1) {
          issue(out, `${p}.amount`, 'life paid must be at least 1');
        }
        break;
      case 'payXLife':
        xLife += 1;
        break;
      case 'discardX':
        xDiscard += 1;
        break;
      case 'exileFromHand':
        if (cost.filter.zone !== 'hand') {
          issue(out, `${p}.filter.zone`, 'an additional exile cost selects cards from hand');
        }
        break;
      case 'exileFromGraveyard':
        graveyardExiles += 1;
        // CR 118.8, 601.2b (Skaab Ruinator): "exile three creature cards from your graveyard" is a fixed number of cards chosen as the cost is paid; X is a cost of an ability.
        // CR 107.3a (Skeletal Scrying): "exile X cards from your graveyard" counts any cards, as many as the X announced for the spell.
        if (
          cost.countX !== undefined &&
          (cost.countX !== true ||
            cost.optional !== undefined ||
            Object.keys(cost.filter ?? {}).length > 0)
        ) {
          issue(out, `${p}.countX`, 'an additional cost exiles X graveyard cards of any kind');
        }
        // CR 607.2a (Redemptor Dreadnought): the card an optional cost exiles is exiled with the permanent the spell becomes; no other additional cost links.
        if (cost.linked !== undefined && cost.optional !== true) {
          issue(
            out,
            `${p}.linked`,
            'only the cost of an activated ability and an optional exile of a spell link the cards they exile',
          );
        }
        if (cost.optional === true && (cost.count !== 1 || cost.linked !== true)) {
          issue(
            out,
            `${p}.optional`,
            'an optional graveyard exile of a spell is one card, linked to the permanent the spell becomes',
          );
        }
        if (cost.filter?.zone !== undefined || cost.filter?.controller !== undefined) {
          issue(
            out,
            `${p}.filter`,
            "the cards exiled are in the caster's graveyard: no zone, no controller",
          );
        }
        break;
      case 'exileAnyFromGraveyard':
        // CR 118.8, 601.2b, 607.2a (Gorex, the Tombshell): "you may exile any number of creature cards from your graveyard": the caster's own graveyard (no zone, no controller in the
        // filter), chosen before the cost is worked out, alone among the graveyard exiles of a spell.
        graveyardExiles += 1;
        if (cost.filter?.zone !== undefined || cost.filter?.controller !== undefined) {
          issue(
            out,
            `${p}.filter`,
            "the cards exiled are in the caster's graveyard: no zone, no controller",
          );
        }
        if (cost.linked !== undefined && cost.linked !== true) {
          issue(out, `${p}.linked`, 'linked is true when present');
        }
        break;
      case 'blight':
        blights += 1;
        // CR 118.8, 701.68a: "you may blight 1" is the one form of a spell's additional blight; a mandatory one is not run.
        if (cost.optional !== true) {
          issue(
            out,
            p,
            'a blight as an additional cost of a spell is optional ("you may blight 1")',
          );
        }
        break;
      case 'waterbend':
        waterbends += 1;
        // CR 118.8: "you may waterbend {6}" is the one form of a spell's additional waterbend; a mandatory one is not run.
        if (cost.optional !== true) {
          issue(
            out,
            p,
            'a waterbend as an additional cost of a spell is optional ("you may waterbend {6}")',
          );
        }
        break;
      case 'collectEvidence':
        evidences += 1;
        // CR 118.8, 701.59a: "you may collect evidence 8" is the one form of a spell's additional collect evidence; a mandatory one is not run.
        if (cost.optional !== true) {
          issue(
            out,
            p,
            'collect evidence as an additional cost of a spell is optional ("you may collect evidence 8")',
          );
        }
        break;
      case 'removeCountersReduction':
        counterReductions += 1;
        break;
      case 'tapPermanents':
        taps += 1;
        // CR 118.3, 601.2b (New Blood): "tap an untapped Vampire you control" is one permanent, chosen as the spell is cast (the engine's `CastCost.tap`); a spell is not on the battlefield, so no "another".
        if (cost.count !== 1) {
          issue(out, `${p}.count`, 'a spell taps one permanent as an additional cost');
        }
        if (cost.filter?.other === true) {
          issue(
            out,
            `${p}.filter`,
            'a spell that is not on the battlefield has no "another" to tap',
          );
        }
        break;
      case 'mana':
        if (Array.isArray(cost.symbols) && cost.symbols.includes('X')) {
          issue(
            out,
            `${p}.symbols`,
            'an {X} in an additional mana cost is not supported (use payXLife for "pay X life")',
          );
        }
        break;
      default:
        break;
    }
  });
  if (sacrifices > 1) issue(out, path, 'more than one sacrifice cost is not supported');
  if (discards > 1) issue(out, path, 'more than one discard cost is not supported');
  if (xLife > 1) issue(out, path, 'more than one "pay X life" cost is not supported');
  if (beholds > 1) issue(out, path, 'more than one behold cost is not supported');
  if (blights > 1) issue(out, path, 'more than one blight cost is not supported');
  if (waterbends > 1) issue(out, path, 'more than one waterbend cost is not supported');
  if (evidences > 1) issue(out, path, 'more than one collect evidence cost is not supported');
  if (counterReductions > 1) {
    issue(out, path, 'more than one remove-counters cost that lowers the cost is not supported');
  }
  if (taps > 1) issue(out, path, 'more than one tap cost is not supported');
  if (graveyardExiles > 1) issue(out, path, 'more than one graveyard exile cost is not supported');
  // D-386: "discard X cards" is the one discard cost of the spell (the discard of N cards pays into the same cards).
  if (xDiscard > 1 || (xDiscard === 1 && discards > 0)) {
    issue(out, path, 'discard X cards is the only discard cost of a spell (D-386)');
  }
}

/**
 * CR 118.8, 601.2b (D-181): "As an additional cost to cast this spell, sacrifice an artifact or creature or pay {4}": two or three ways to pay, each a non-empty
 * list of the costs `additionalCosts` takes, and with the face's own `additionalCosts` at most one sacrifice and one discard. No "pay X life" and no {X}
 * (X is announced before the targets and the choice comes first), and no two ways are the same.
 */
export function checkAdditionalCostChoice(
  choice: readonly (readonly Cost[])[],
  fixed: readonly Cost[],
  path: string,
  out: Out,
): void {
  if (!Array.isArray(choice) || choice.length < 2 || choice.length > 3) {
    issue(out, path, 'additionalCostChoice has two or three ways to pay');
    return;
  }
  choice.forEach((way, i) => {
    const p = `${path}[${i}]`;
    if (!Array.isArray(way) || way.length === 0) {
      issue(out, p, 'a way to pay is a non-empty list of costs');
      return;
    }
    // With the fixed additional costs, as they are paid together: one sacrifice and one discard at most.
    checkAdditionalCosts([...fixed, ...way], p, out);
    if (way.some((c) => c?.kind === 'payXLife' || c?.kind === 'discardX')) {
      issue(out, p, 'a choice of additional costs has no "pay X life" and no "discard X cards"');
    }
    if (way.some((c) => c?.kind === 'removeCountersReduction')) {
      issue(
        out,
        p,
        'a choice of additional costs has no cost that removes counters to lower the cost (it is announced before the choice)',
      );
    }
    if (way.some((c) => c?.kind === 'exileAnyFromGraveyard')) {
      issue(
        out,
        p,
        'a choice of additional costs has no exile of any number of graveyard cards (it is asked before the choice)',
      );
    }
    if (way.some((c) => c?.kind === 'tapPermanents')) {
      issue(
        out,
        p,
        'a choice of additional costs has no tap cost (the engine taps for a fixed cost only)',
      );
    }
    if (way.some((c) => c?.kind === 'behold' && c.optional === true)) {
      issue(out, p, 'a choice of additional costs has no optional behold');
    }
    if (
      way.some((c) => c?.kind === 'sacrifice' && (c.anyNumber !== undefined || c.countX === true))
    ) {
      issue(out, p, 'a choice of additional costs has no "you may sacrifice any number" (D-491)');
    }
  });
  const seen = new Set(choice.map((way) => JSON.stringify(way)));
  if (seen.size !== choice.length) {
    issue(out, path, 'two ways to pay are the same');
  }
}

/** The kinds a face may list (`CardFace.alternativeCosts`): `free` and the named, mana-paid ones (D-121). */
const ALTERNATIVE_KINDS: readonly AlternativeCost['kind'][] = [
  'free',
  'overload',
  'evoke',
  'dash',
  'warp',
  'bestow',
  'mutate',
  'spectacle',
  'freerunning',
  'prowl',
  'escape',
  'harmonize',
  'disturb',
  'impending',
  'madness',
  'miracle',
  'foretell',
  'morph',
  'disguise',
  'tapPermanents',
  'sacrificeFromGraveyard',
  'sacrificePermanents',
  'payLife',
  'payMana',
  'blitz',
  'awaken',
  'cleave',
  'sneak',
  'returnPermanents',
  'webSlinging',
];

/**
 * CR 118.9a: a face lists at most one alternative cost of each kind (the caster names the one that
 * applies as the spell is cast, CR 601.2b). A named alternative has a mana cost, with no {X}: the cost
 * is paid instead of the mana cost and an {X} in it would be announced (CR 107.3b, 702.96a).
 */
export function checkAlternativeCosts(
  alternatives: readonly AlternativeCost[],
  path: string,
  out: Out,
): void {
  if (!Array.isArray(alternatives) || alternatives.length === 0) {
    issue(out, path, 'alternativeCosts must be a non-empty list when present');
    return;
  }
  const seen = new Set<string>();
  alternatives.forEach((alt, i) => {
    const p = `${path}[${i}]`;
    if (!isOneOf(alt?.kind, ALTERNATIVE_KINDS)) {
      issue(out, p, `unknown alternative cost ${kindOf(alt)}`);
      return;
    }
    if (seen.has(alt.kind)) {
      issue(
        out,
        p,
        `more than one alternative cost of kind ${alt.kind} on a face is not supported`,
      );
    }
    seen.add(alt.kind);
    if (alt.kind !== 'free') {
      checkNamedAlternativeCost(
        alt.cost,
        `${p}.cost`,
        out,
        alt.kind === 'miracle' ||
          alt.kind === 'harmonize' ||
          // Street Spasm (CR 702.96a, 107.3a): "Overload {X}{X}{R}{R}".
          alt.kind === 'overload' ||
          alt.kind === 'madness' ||
          alt.kind === 'morph',
        alt.kind === 'madness',
      );
    }
    // CR 702.176a (issue 81): an impending cost says how many time counters the permanent enters with; no other kind has the field.
    const counters = (alt as { readonly counters?: unknown }).counters;
    if (alt.kind === 'impending' || alt.kind === 'awaken') {
      if (!Number.isSafeInteger(counters) || (counters as number) < 1) {
        issue(
          out,
          `${p}.counters`,
          `${alt.kind} names a positive whole number of counters (CR 702.176a, 702.113a)`,
        );
      }
    } else if (counters !== undefined) {
      issue(out, `${p}.counters`, `only impending and awaken name counters (${alt.kind} has none)`);
    }
    // CR 118.9, 118.4 (Snuff Out): a payLife cost says how much life, a positive whole number; no other kind has the field.
    const life = (alt as { readonly life?: unknown }).life;
    if (alt.kind === 'payLife') {
      if (!Number.isSafeInteger(life) || (life as number) < 1) {
        issue(out, `${p}.life`, 'payLife pays a positive whole number of life');
      }
    } else if (life !== undefined) {
      issue(out, `${p}.life`, `only payLife names life (${alt.kind} has none)`);
    }
    // CR 118.9, 119.7 (Invigorate): only a payMana cost has an opponent gain life, a positive whole number.
    const gains = (alt as { readonly opponentGainsLife?: unknown }).opponentGainsLife;
    if (
      gains !== undefined &&
      (alt.kind !== 'payMana' || !Number.isSafeInteger(gains) || (gains as number) < 1)
    ) {
      issue(
        out,
        `${p}.opponentGainsLife`,
        'only a payMana cost has an opponent gain life, a positive whole number',
      );
    }
    // CR 702.138a (D-124): an escape cost exiles at least one other card; no other kind has the field.
    const exile = (alt as { readonly exile?: unknown }).exile;
    if (alt.kind === 'escape') {
      if (!Number.isSafeInteger(exile) || (exile as number) < 1) {
        issue(out, `${p}.exile`, 'escape exiles a positive whole number of other cards');
      }
    } else if (exile !== undefined) {
      issue(out, `${p}.exile`, `only escape exiles cards (${alt.kind} has no exile)`);
    }
    // D-149: the permanents tapped as part of the cost are checked as the tap cost of an ability is (same fields, same rules).
    if (alt.kind === 'tapPermanents') {
      checkCost({ kind: 'tapPermanents', filter: alt.filter, count: alt.count }, p, out);
    } else if (alt.kind === 'sacrificeFromGraveyard' || alt.kind === 'sacrificePermanents') {
      // Issue 159: the permanents sacrificed as part of the cost: a filter of the caster's permanents and a number of them (at least 1).
      checkFilter(alt.filter, `${p}.filter`, out);
      if (!Number.isSafeInteger(alt.count) || alt.count < 1) {
        issue(out, `${p}.count`, `${alt.kind} sacrifices a positive whole number of permanents`);
      }
      // CR 702.119a: emerge sacrifices one permanent, whose mana value reduces the cost.
      const emerge = (alt as { readonly reduceByManaValue?: unknown }).reduceByManaValue;
      if (
        emerge !== undefined &&
        (emerge !== true || alt.kind !== 'sacrificePermanents' || alt.count !== 1)
      ) {
        issue(
          out,
          `${p}.reduceByManaValue`,
          'reduceByManaValue (emerge) is true, on a sacrificePermanents cost of one permanent',
        );
      }
    } else if (alt.kind === 'returnPermanents') {
      // Daze: the permanent returned as part of the cost, a filter of the caster's permanents (one is returned).
      checkFilter(alt.filter, `${p}.filter`, out);
    } else if (
      (alt as { readonly filter?: unknown }).filter !== undefined ||
      (alt as { readonly count?: unknown }).count !== undefined
    ) {
      issue(
        out,
        p,
        `only tapPermanents, sacrificeFromGraveyard, sacrificePermanents and returnPermanents name permanents (${alt.kind} has no filter or count)`,
      );
    }
    // CR 702.74a, 118.9 ("Evoke—Exile a red card from your hand"): an evoke cost may exile a card of the hand that matches a filter; no other kind has the field.
    const exileFromHand = (alt as { readonly exileFromHand?: ObjectFilter }).exileFromHand;
    // CR 118.9 (Force of Will, Force of Negation): a payLife or payMana cost may too.
    if (alt.kind === 'evoke' || alt.kind === 'payLife' || alt.kind === 'payMana') {
      if (exileFromHand !== undefined) {
        checkFilter(exileFromHand, `${p}.exileFromHand`, out);
        if (exileFromHand.zone !== 'hand') {
          issue(out, `${p}.exileFromHand.zone`, 'an exile cost selects cards from the hand');
        }
      }
    } else if (exileFromHand !== undefined) {
      issue(
        out,
        `${p}.exileFromHand`,
        `only evoke, payLife and payMana exile a card from the hand (${alt.kind} has none)`,
      );
    }
    // CR 118.9 (Commandeer): a payMana cost may exile several cards of the hand.
    const exileCount = (alt as { readonly exileFromHandCount?: unknown }).exileFromHandCount;
    if (
      exileCount !== undefined &&
      (alt.kind !== 'payMana' ||
        exileFromHand === undefined ||
        !Number.isSafeInteger(exileCount) ||
        (exileCount as number) < 2)
    ) {
      issue(
        out,
        `${p}.exileFromHandCount`,
        'a payMana cost that exiles from the hand may name a whole number of cards, at least 2',
      );
    }
    // CR 702.152a, 118.3 ("Blitz—{2}{R}{R}, Discard a card."): a blitz cost may discard cards of the hand, a positive whole number; no other kind has the field.
    const discard = (alt as { readonly discard?: unknown }).discard;
    if (alt.kind === 'blitz') {
      if (discard !== undefined && (!Number.isSafeInteger(discard) || (discard as number) < 1)) {
        issue(out, `${p}.discard`, 'a blitz cost discards a positive whole number of cards');
      }
    } else if (discard !== undefined) {
      issue(
        out,
        `${p}.discard`,
        `only blitz discards cards as part of its cost (${alt.kind} has none)`,
      );
    }
    // CR 702.37e, 118.3, 701.21a (Gift of Doom, "Morph—Sacrifice another creature."): a morph cost may sacrifice one permanent as the permanent is turned face up. The cost has no mana
    // and no {X} (it is {0}), and it is not a megamorph cost; the permanent is "another" one, since the face-down permanent itself is turned up by it.
    const sacrifice = (alt as { readonly turnUpSacrifice?: unknown }).turnUpSacrifice;
    if (sacrifice !== undefined) {
      if (alt.kind !== 'morph') {
        issue(
          out,
          `${p}.turnUpSacrifice`,
          `only a morph cost sacrifices a permanent as it is turned face up (${alt.kind} has none)`,
        );
      } else {
        checkFilter(sacrifice as ObjectFilter, `${p}.turnUpSacrifice`, out);
        if ((sacrifice as ObjectFilter).other !== true) {
          issue(out, `${p}.turnUpSacrifice`, 'a morph cost sacrifices another permanent (other)');
        }
        const onlyZero =
          alt.cost.length === 1 &&
          alt.cost[0]?.kind === 'mana' &&
          alt.cost[0].symbols.length === 1 &&
          alt.cost[0].symbols[0] === '0';
        if (!onlyZero || ('megamorph' in alt && alt.megamorph === true)) {
          issue(
            out,
            `${p}.turnUpSacrifice`,
            'a morph cost that sacrifices a permanent has {0} for its mana and is not a megamorph cost',
          );
        }
      }
    }
    // CR 702.37e, 118.3 ("Morph—Return two Islands you control to their owner's hand."): the permanents returned as the permanent is turned face up.
    const returned = (alt as { readonly turnUpReturn?: { filter: ObjectFilter; count: number } })
      .turnUpReturn;
    if (returned !== undefined) {
      const at = `${p}.turnUpReturn`;
      if (alt.kind !== 'morph') {
        issue(
          out,
          at,
          `only a morph cost returns permanents as it is turned face up (${alt.kind} has none)`,
        );
      } else {
        checkFilter(returned.filter, `${at}.filter`, out);
        if (!Number.isSafeInteger(returned.count) || returned.count < 1) {
          issue(out, `${at}.count`, 'a morph cost returns a positive whole number of permanents');
        }
        const onlyZero =
          alt.cost.length === 1 &&
          alt.cost[0]?.kind === 'mana' &&
          alt.cost[0].symbols.length === 1 &&
          alt.cost[0].symbols[0] === '0';
        if (
          !onlyZero ||
          sacrifice !== undefined ||
          ('megamorph' in alt && alt.megamorph === true)
        ) {
          issue(
            out,
            at,
            'a morph cost that returns permanents has {0} for its mana, no sacrifice and is not a megamorph cost',
          );
        }
      }
    }
    if (alt.condition !== undefined) checkCondition(alt.condition, `${p}.condition`, out);
  });
}

/**
 * The cost of a named alternative cost: a mana cost, with no {X} (the engine pays no other kind, D-121). Miracle may have an {X}
 * (D-274, CR 107.3a: it is announced as the spell is cast), and so may Harmonize, Madness (Avacyn's Judgment, "Madness {X}{R}") and Overload (Street Spasm, "Overload {X}{X}{R}{R}"):
 * the alternatives whose {X} is announced as the spell is cast for them.
 * A morph cost may have an {X} too (Bane of the Living, "Morph {X}{B}{B}", CR 702.37e): it is not paid as the card is cast (that is {3}) but announced as the permanent is turned face up.
 */
export function checkNamedAlternativeCost(
  cost: readonly Cost[],
  path: string,
  out: Out,
  allowX = false,
  /** Madness (CR 702.35a, "Madness—{2}{B}, Pay 8 life."): one `payLife` of a fixed amount may follow the mana. */
  allowLife = false,
): void {
  checkCosts(cost, path, out);
  if (!Array.isArray(cost)) return;
  let lifeCosts = 0;
  cost.forEach((c, i) => {
    if (allowLife && c?.kind === 'payLife') {
      lifeCosts += 1;
      if (lifeCosts > 1 || typeof c.amount !== 'number' || !(c.amount >= 1)) {
        issue(out, `${path}[${i}]`, 'a madness cost pays life once, a whole number of at least 1');
      }
    } else if (c?.kind !== 'mana') {
      issue(out, `${path}[${i}]`, 'an alternative cost may be mana only in this engine');
    } else if (!allowX && c.symbols?.includes('X')) {
      issue(out, `${path}[${i}]`, 'X in an alternative cost is not supported');
    }
  });
}

/**
 * CR 601.2c, 601.2f: a cost that reads the targets applies once when one of them is right for it (`rules/target-classes.ts`), which each target says on its own. "Only this creature" and
 * "a creature and a player" take the whole set of targets, and no cost reads that.
 */
function checkCostTargets(spells: ObjectFilter, path: string, out: Out): void {
  if (
    filterSome(
      spells,
      (f) =>
        f.targetsOnly !== undefined ||
        f.targetsOnlyPermanentOrPlayer !== undefined ||
        (f.targetsObject !== undefined && f.targetsPlayer !== undefined),
    )
  ) {
    issue(out, `${path}.spells`, 'a cost reads each target on its own: one that it targets');
  }
}

/**
 * CR 118.7a, 601.2f: a reduction of generic mana. `spells` is `this` (the spell's own ability, CR
 * 113.6d) or a filter describing spells on the stack. The amount is a positive number or a count.
 */
export function checkCostReduction(
  s: Extract<StaticEffect, { kind: 'costReduction' }>,
  path: string,
  out: Out,
): void {
  // CR 702.34a, 601.2f (Visions of Glory): "costs {X} less to cast this way" is the spell's own reduction, for its flashback cost.
  if (
    s.forAlternative !== undefined &&
    (s.forAlternative === 'flashback'
      ? kindOf(s.spells) !== 'this'
      : s.forAlternative !== 'blitz' || kindOf(s.spells) === 'this')
  ) {
    issue(
      out,
      `${path}.forAlternative`,
      "forAlternative is flashback on the spell's own reduction, or blitz on a reduction by filter",
    );
  }
  // CR 113.6 (issue 81, Eminence): "in the command zone" is for a reduction of other spells, not the spell's own `this` ability.
  if (s.inCommandZone !== undefined && (s.inCommandZone !== true || kindOf(s.spells) === 'this')) {
    issue(out, `${path}.inCommandZone`, 'inCommandZone is true, and only on a reduction by filter');
  }
  if (
    s.perChosenColor !== undefined &&
    (s.perChosenColor !== true || kindOf(s.spells) === 'this' || typeof s.amount !== 'number')
  ) {
    issue(
      out,
      `${path}.perChosenColor`,
      'perChosenColor is true, on a reduction by filter of a whole number for each color',
    );
  }
  if (kindOf(s.spells) !== 'this') {
    const filter = s.spells as ObjectFilter;
    // D-424 (CR 601.2c, 601.2f): "Aura spells you cast that target enchanted creature cost {3} less": the targets are chosen before the cost is determined, so the outer
    // filter may say what the spell targets; the object it targets is a permanent, described by a filter of its own.
    const { targetsObject, ...spell } = filter;
    checkFilter(spell, `${path}.spells`, out);
    checkCostTargets(filter, path, out);
    if (targetsObject !== undefined) {
      // CR 601.2c, 601.2f, 113.6 (Elderwood Scion): `isSource` is "~", the permanent with the ability, as for `costIncrease`.
      checkFilter(targetsObject, `${path}.spells.targetsObject`, out, undefined, undefined, {
        inTargets: true,
      });
      if (
        filterSome(targetsObject, (f) => f.zone !== undefined && f.zone !== 'battlefield') ||
        filterSome(targetsObject, (f) => f.targetsObject !== undefined)
      ) {
        issue(
          out,
          `${path}.spells.targetsObject`,
          'the object a spell targets is a permanent on the battlefield, described without a zone of its own',
        );
      }
    }
    if (filterSome(spell, (f) => f.zone !== undefined || f.stackKind !== undefined)) {
      issue(
        out,
        `${path}.spells`,
        'the filter describes a spell being cast: zone and stackKind are not set',
      );
    }
  }
  const amount = s.amount;
  if (typeof amount === 'number') {
    if (!isCount(amount) || amount < 1) {
      issue(out, `${path}.amount`, 'a cost reduction must be a positive integer');
    }
  } else if (
    kindOf(amount) === 'powerOf' &&
    kindOf((amount as { of?: unknown }).of) === 'this' &&
    kindOf(s.spells) !== 'this'
  ) {
    // D-420 (CR 601.2f, 208.1): "Aura and Equipment spells you cast cost {X} less to cast, where X is this creature's power": the power of the permanent
    // with the ability, read as the cost is determined. A spell's own reduction has no such permanent ("this" is the spell).
  } else if (
    kindOf(amount) === 'commanderCasts' &&
    (amount as { of?: unknown }).of === 'spell' &&
    kindOf(s.spells) !== 'this'
  ) {
    // CR 903.8, 601.2f (Myth Unbound): "costs {1} less to cast for each time it's been cast from the command zone": the times the spell being cast was, a reduction of other spells.
  } else if (
    kindOf(amount) === 'exiledAsCost' ||
    (kindOf(amount) === 'multiple' && kindOf((amount as { of?: unknown }).of) === 'exiledAsCost')
  ) {
    // A spell may reduce its own cost by the number of cards chosen for its optional exile cost.
  } else {
    // D-131: a count, or any amount that reads the game as the spell is cast (total power, devotion, counters on this
    // permanent, ...): worked out at CR 601.2f.
    checkStateAmount(amount, `${path}.amount`, out, 'a cost reduction');
  }
}

/** The colors of a `colorCostReduction` (CR 105.1): colorless is no color, so it is not one of them. */
const REDUCIBLE_COLORS = ['W', 'U', 'B', 'R', 'G'] as const;

/** Chorus of the Conclave (CR 118.8, 601.2b): the optional cost is given to spells of the permanent's controller, described as a spell being cast (no zone or stack kind). */
export function checkPayAnyManaForCounters(
  s: Extract<StaticEffect, { kind: 'payAnyManaForCounters' }>,
  path: string,
  out: Out,
): void {
  if (
    typeof s.spells !== 'object' ||
    s.spells === null ||
    s.spells.controller !== 'you' ||
    filterSome(s.spells, (f) => f.zone !== undefined || f.stackKind !== undefined)
  ) {
    issue(
      out,
      `${path}.spells`,
      'the filter describes the spells its controller casts: no zone or stackKind',
    );
    return;
  }
  checkFilter(s.spells, `${path}.spells`, out);
}

/**
 * Issue 115 (Morophon, the Boundless; CR 601.2f, 118.7): a reduction of colored mana only. `spells` describes a spell being cast, as a `costReduction`'s filter does (no zone
 * or stack kind); `colors` lists one to five different colors.
 */
export function checkColorCostReduction(
  s: Extract<StaticEffect, { kind: 'colorCostReduction' | 'payLifeColorReduction' }>,
  path: string,
  out: Out,
): void {
  if (s.kind === 'payLifeColorReduction') {
    // CR 119.4, 118.8: a positive whole amount of life, paid by the player who casts the spell, so only the spells of the controller of the permanent (CR 601.2b).
    if (!Number.isInteger(s.life) || s.life < 1) {
      issue(out, `${path}.life`, 'the life of the additional cost is a positive whole number');
    }
    if (
      typeof s.spells !== 'object' ||
      s.spells === null ||
      'kind' in s.spells ||
      s.spells.controller !== 'you'
    ) {
      issue(
        out,
        `${path}.spells`,
        'the additional cost is given to the spells its controller casts',
      );
    }
  }
  if (typeof s.spells !== 'object' || s.spells === null || 'kind' in s.spells) {
    issue(out, `${path}.spells`, 'the spells a colored reduction applies to are a filter');
  } else {
    const { targetsObject: _targets, ...spell } = s.spells;
    checkFilter(spell, `${path}.spells`, out);
    if (
      _targets !== undefined ||
      filterSome(spell, (f) => f.zone !== undefined || f.stackKind !== undefined)
    ) {
      issue(
        out,
        `${path}.spells`,
        'the filter describes a spell being cast: zone, stackKind and targetsObject are not set',
      );
    }
  }
  if (
    !Array.isArray(s.colors) ||
    s.colors.length === 0 ||
    !s.colors.every((c) => isOneOf(c, REDUCIBLE_COLORS)) ||
    new Set(s.colors).size !== s.colors.length
  ) {
    issue(out, `${path}.colors`, 'a colored reduction names one to five different colors');
  }
}

/**
 * CR 601.2f, 601.2c (D-149): "Spells your opponents cast that target this creature cost {2} more to cast." `spells` describes a spell being cast, as a `costReduction`'s
 * filter does (zone and stackKind are not set; `targetsObject` may say what it targets, `isSource` being the permanent with the ability); `amount` is a positive number of generic mana.
 */
export function checkCostIncrease(
  s: Extract<StaticEffect, { kind: 'costIncrease' }>,
  path: string,
  out: Out,
): void {
  const { targetsObject, ...spell } = (s.spells ?? {}) as ObjectFilter;
  // A member of a disjunction may read what the spell targets ("that target you or a permanent you control"): the filter describes a spell being cast.
  checkFilter(spell, `${path}.spells`, out, undefined, undefined, { onStack: true });
  checkCostTargets((s.spells ?? {}) as ObjectFilter, path, out);
  if (targetsObject !== undefined) {
    checkFilter(targetsObject, `${path}.spells.targetsObject`, out, undefined, undefined, {
      inTargets: true,
    });
    if (
      filterSome(targetsObject, (f) => f.zone !== undefined && f.zone !== 'battlefield') ||
      filterSome(targetsObject, (f) => f.targetsObject !== undefined)
    ) {
      issue(
        out,
        `${path}.spells.targetsObject`,
        'the object a spell targets is a permanent on the battlefield, described without a zone of its own',
      );
    }
  }
  if (filterSome(spell, (f) => f.zone !== undefined || f.stackKind !== undefined)) {
    issue(
      out,
      `${path}.spells`,
      'the filter describes a spell being cast: zone and stackKind are not set',
    );
  }
  if (!isCount(s.amount) || s.amount < 1) {
    issue(out, `${path}.amount`, 'a cost increase must be a positive integer');
  }
  if (s.life !== undefined && s.life !== true) {
    issue(out, `${path}.life`, 'life is true or absent');
  }
  if (s.exceptOnCastersTurn !== undefined && s.exceptOnCastersTurn !== true) {
    issue(out, `${path}.exceptOnCastersTurn`, 'exceptOnCastersTurn is true or absent');
  }
}

/**
 * CR 601.2f, 602.2b (Kopala, Warden of Waves): "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate." `activators` is `opponents`; `targeting`
 * describes the object the activation targets (a permanent on the battlefield, no zone of its own, read with the permanent that has this ability as the source); `amount` is a positive
 * number of generic mana.
 */
export function checkAbilityCostIncrease(
  s: Extract<StaticEffect, { kind: 'abilityCostIncrease' }>,
  path: string,
  out: Out,
): void {
  if (s.activators !== 'opponents' && s.activators !== 'anyone') {
    issue(out, `${path}.activators`, 'a cost increase of abilities is for the opponents or anyone');
  }
  // Oppressive Rays (CR 601.2f, 602.2b, 605.1a): "Activated abilities of enchanted creature cost {3} more": every ability of the objects, whoever activates it.
  if ((s.activators === 'anyone') !== (s.objects !== undefined)) {
    issue(out, `${path}.objects`, 'anyone goes with objects, and objects with anyone');
  }
  if (s.objects !== undefined) {
    checkBattlefieldFilter(s.objects, `${path}.objects`, out);
    if (s.targeting !== undefined || s.duringYourTurn !== undefined) {
      issue(out, `${path}.objects`, 'objects excludes targeting and duringYourTurn');
    }
  }
  if (s.targeting !== undefined) {
    checkFilter(s.targeting, `${path}.targeting`, out, undefined, undefined, { inTargets: true });
  }
  if (
    s.targeting !== undefined &&
    (filterSome(s.targeting, (f) => f.zone !== undefined && f.zone !== 'battlefield') ||
      filterSome(s.targeting, (f) => f.targetsObject !== undefined))
  ) {
    issue(
      out,
      `${path}.targeting`,
      'the object an ability targets is a permanent on the battlefield, described without a zone of its own',
    );
  }
  if (!isCount(s.amount) || s.amount < 1) {
    issue(out, `${path}.amount`, 'a cost increase must be a positive integer');
  }
}

/**
 * D-641, CR 601.2f: "~ costs {2}{R} more to cast for each target beyond the first": the cost is mana only, with no X (it is paid once for each such target, as the spell is cast).
 */
export function checkCostPerExtraTarget(
  s: Extract<StaticEffect, { kind: 'costPerExtraTarget' }>,
  path: string,
  out: Out,
): void {
  checkCosts(s.cost, `${path}.cost`, out);
  if (!Array.isArray(s.cost) || s.cost.length === 0) {
    issue(out, `${path}.cost`, 'a cost per extra target needs a cost to pay');
    return;
  }
  s.cost.forEach((c, i) => {
    if (c?.kind !== 'mana') {
      issue(out, `${path}.cost[${i}]`, 'a cost per extra target may be mana only in this engine');
    } else if (c.symbols?.includes('X')) {
      issue(out, `${path}.cost[${i}]`, 'X in a cost per extra target is not supported');
    }
  });
}

/**
 * D-425, CR 601.2f, 602.2b, 702.6a: "Equip abilities you activate that target enchanted creature cost {3} less to activate." `abilities` is `equip`; `targeting` describes the
 * object the activation targets (a permanent on the battlefield: the source of this ability is the permanent that has it, so `hostOfSource` is the permanent it is attached to);
 * `amount` is read as `costReduction`'s is.
 */
export function checkAbilityCostReduction(
  s: Extract<StaticEffect, { kind: 'abilityCostReduction' }>,
  path: string,
  out: Out,
): void {
  if (s.abilities === 'ofObjects') {
    checkObjectsAbilityReduction(s, path, out);
    return;
  }
  if (
    s.abilities === 'firstTargetingYourCreature' ||
    s.abilities === 'boast' ||
    s.abilities === 'cycling' ||
    s.abilities === 'ninjutsu' ||
    s.abilities === 'unlock'
  ) {
    // CR 602.2b (Professor Hojo, Dragonkin Berserker's Boast): the amount alone, read as a cost reduction's is.
    if (typeof s.amount === 'number') {
      if (!isCount(s.amount) || s.amount < 1) {
        issue(out, `${path}.amount`, 'a cost reduction must be a positive integer');
      }
    } else {
      checkStateAmount(s.amount, `${path}.amount`, out, 'a cost reduction');
    }
    return;
  }
  if (s.abilities !== 'equip') {
    issue(
      out,
      `${path}.abilities`,
      'only Equip abilities or the abilities of some objects are named (abilities: "equip" or "ofObjects")',
    );
  }
  // Fighter Class: "Equip abilities you activate cost {2} less to activate" names no target: `targeting` is left out, for Equip abilities only.
  const unaimed = s.targeting === undefined && s.abilities === 'equip';
  if (
    !unaimed &&
    (s.targeting === undefined || s.targeting === null || typeof s.targeting !== 'object')
  ) {
    issue(out, `${path}.targeting`, 'an ability cost reduction needs a filter of what it targets');
  } else if (s.targeting !== undefined) {
    // Helitrooper: "that target this creature" is `isSource`, the permanent with the ability, read here as in the filter of what a spell targets.
    checkFilter(s.targeting, `${path}.targeting`, out, undefined, undefined, { sourceOk: true });
    if (
      filterSome(
        s.targeting,
        (f) => f.zone !== undefined || f.stackKind !== undefined || f.targetsObject !== undefined,
      )
    ) {
      issue(
        out,
        `${path}.targeting`,
        'the object an ability targets is a permanent on the battlefield: no zone, stackKind or targetsObject',
      );
    }
  }
  if (typeof s.amount === 'number') {
    if (!isCount(s.amount) || s.amount < 1) {
      issue(out, `${path}.amount`, 'a cost reduction must be a positive integer');
    }
  } else {
    checkStateAmount(s.amount, `${path}.amount`, out, 'a cost reduction');
  }
}

/**
 * D-461, CR 601.2f, 118.7, 113.6b: "Activated abilities of creature cards in your graveyard cost {1} less to activate." `objects` describes the object with the ability, a card in
 * the graveyard (the zone is named, the only one besides the battlefield where an ability works; `controller` is relative to the permanent with this ability); `amount` is read as
 * `costReduction`'s is.
 */
function checkObjectsAbilityReduction(
  s: Extract<StaticEffect, { kind: 'abilityCostReduction'; abilities: 'ofObjects' }>,
  path: string,
  out: Out,
): void {
  if (s.objects === undefined || s.objects === null || typeof s.objects !== 'object') {
    issue(out, `${path}.objects`, 'an ability cost reduction needs a filter of the objects');
  } else {
    checkFilter(s.objects, `${path}.objects`, out);
    // CR 113.6b: the abilities of cards in a graveyard or of permanents on the battlefield are the ones named (Sam: "Foods you control"; issue 345: creatures, with a floor).
    if (s.objects.zone !== 'graveyard' && s.objects.zone !== 'battlefield') {
      issue(
        out,
        `${path}.objects.zone`,
        'the abilities of cards in a graveyard or of permanents are the ones named (zone: "graveyard" or "battlefield")',
      );
    }
    // Tezzeret (CR 602.2b, 605.1a): "the first activated ability of an artifact you activate each turn": the artifacts of the controller on the battlefield.
    if (s.firstOfArtifactEachTurn !== undefined) {
      if (
        s.firstOfArtifactEachTurn !== true ||
        s.objects.zone !== 'battlefield' ||
        s.objects.controller !== 'you' ||
        !(s.objects.types ?? []).includes('artifact') ||
        s.minTotal !== undefined
      ) {
        issue(
          out,
          `${path}.firstOfArtifactEachTurn`,
          "firstOfArtifactEachTurn is true, for the artifacts the controller has on the battlefield (zone 'battlefield', controller 'you', types with artifact), with no floor",
        );
      }
    }
    if (s.minTotal !== undefined && (!isCount(s.minTotal) || s.minTotal < 1)) {
      issue(
        out,
        `${path}.minTotal`,
        'the floor of the mana left in the cost is a positive integer',
      );
    }
    if (
      filterSome(
        s.objects,
        (f) =>
          f.stackKind !== undefined || f.targetsObject !== undefined || f.attachedTo !== undefined,
      )
    ) {
      issue(
        out,
        `${path}.objects`,
        'the object with the ability is a card in a graveyard or a permanent: no stackKind, targetsObject or attachedTo',
      );
    }
  }
  if (typeof s.amount === 'number') {
    if (!isCount(s.amount) || s.amount < 1) {
      issue(out, `${path}.amount`, 'a cost reduction must be a positive integer');
    }
  } else if (s.amount?.kind === 'powerOf') {
    // Issue 345 (CR 601.2f): "where X is ~'s power", read as the ability is activated, never while `derive` works.
    if (s.minTotal === undefined || kindOf(s.amount.of) !== 'this') {
      issue(
        out,
        `${path}.amount`,
        'a cost reduction reads the power of this permanent only, with a floor (minTotal)',
      );
    }
  } else {
    checkStateAmount(s.amount, `${path}.amount`, out, 'a cost reduction');
  }
}

/**
 * CR 508.1h (D-125): the cost of "can't attack you unless their controller pays [cost] for each creature":
 * mana only, at least one symbol, no {X} (nobody announces X when attacking), and `planeswalkers` true or absent.
 */
export function checkAttackTax(
  s: Extract<StaticEffect, { kind: 'attackTax' }>,
  path: string,
  out: Out,
): void {
  if (!Array.isArray(s.cost) || s.cost.length === 0) {
    issue(out, `${path}.cost`, 'an attack tax needs a cost');
    return;
  }
  checkCosts(s.cost, `${path}.cost`, out);
  let symbols = 0;
  s.cost.forEach((c, i) => {
    if (c?.kind !== 'mana') {
      issue(out, `${path}.cost[${i}]`, 'an attack tax may be mana only in this engine');
    } else if (Array.isArray(c.symbols)) {
      symbols += c.symbols.length;
      if (c.symbols.includes('X'))
        issue(out, `${path}.cost[${i}]`, 'X in an attack tax is not supported');
    }
  });
  if (symbols === 0 && s.cost.every((c) => c?.kind === 'mana')) {
    issue(out, `${path}.cost`, 'an attack tax needs at least one mana symbol');
  }
  if (s.planeswalkers !== undefined && s.planeswalkers !== true) {
    issue(out, `${path}.planeswalkers`, 'planeswalkers is true or absent');
  }
  if (s.planeswalkersOnly !== undefined && s.planeswalkersOnly !== true) {
    issue(out, `${path}.planeswalkersOnly`, 'planeswalkersOnly is true or absent');
  }
  if (s.planeswalkersOnly === true && s.planeswalkers === true) {
    issue(out, `${path}.planeswalkersOnly`, 'planeswalkersOnly excludes planeswalkers');
  }
  if (s.perCounter !== undefined && s.perCounter !== true) {
    issue(out, `${path}.perCounter`, 'perCounter is true or absent');
  }
  if (s.times !== undefined) {
    if (s.perCounter === true) issue(out, `${path}.times`, 'times excludes perCounter');
    checkStateAmount(s.times, `${path}.times`, out, 'an attack tax');
  }
  // Oppressive Rays (CR 508.1d, 508.1h): the creatures taxed whatever they attack.
  if (s.anyDefender !== undefined && s.anyDefender !== true) {
    issue(out, `${path}.anyDefender`, 'anyDefender is true or absent');
  }
  if ((s.creatures === undefined) !== (s.anyDefender === undefined)) {
    issue(out, `${path}.creatures`, 'creatures and anyDefender go together');
  }
  if (s.creatures !== undefined) {
    checkBattlefieldFilter(s.creatures, `${path}.creatures`, out);
    if (
      s.planeswalkers !== undefined ||
      s.planeswalkersOnly !== undefined ||
      s.perCounter !== undefined ||
      s.times !== undefined
    ) {
      issue(
        out,
        `${path}.creatures`,
        'a tax of some creatures at any defender has no planeswalkers, perCounter or times',
      );
    }
  }
}
