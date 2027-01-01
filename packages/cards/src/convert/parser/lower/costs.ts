/**
 * Costs to the engine's `Cost` (CR 118, 602.1): one lowering per IR cost, each naming the engine
 * cost kind it becomes so the caller can check it against `costKinds` (an activated ability) or
 * `manaAbilityCostKinds` (a mana ability, CR 605.1a).
 */
import type { Cost, ObjectFilter } from '@commander-arena/engine';
import type { IrCost } from '../ir/types';
import { lowerAmount } from './amounts';
import { type FeatureRef, missingFeatures } from './features';
import { lowerFilter } from './nouns';
import { type LowerFailure, type LowerResult, newContext } from './types';

function failure(cost: IrCost, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: cost.span, rule: cost.rule };
}

/**
 * What a lowering allows beyond the plain costs: a hybrid mana symbol (an activated ability's cost)
 * and X (stage P16, D-103: the cost of an ordinary activated ability and an additional cost of a
 * spell, where X is announced, CR 107.3a; not a keyword's cost and not a mana ability's).
 */
export interface CostOptions {
  readonly hybrid?: boolean;
  readonly x?: boolean;
  /**
   * The costs of an ordinary activated ability (stage P29, D-133): "Tap three untapped Zombies you control" and "Sacrifice
   * two artifacts" are costs of that kind of ability only, not of a keyword, a mana ability or an additional cost.
   */
  readonly ordinary?: boolean;
  /** The cost of a mana ability (stage P51, D-208): "Mill a card" is paid as the mana ability is activated (CR 605.3). */
  readonly mana?: boolean;
  /** The cost an "unless you pay" asks of the player (stage P51, D-209): "{E}{E}" is paid there and nowhere else. */
  readonly unless?: boolean;
  /** The offer "you may pay that much life" of a life gain trigger (D-364, CR 119.4): the life gained is paid, and nowhere else. */
  readonly eventLife?: boolean;
  /** "Discard X cards" (Hashaton group 10, D-386, provisional, CR 107.3a, 701.9): an additional cost of a spell, where X is announced; nowhere else. */
  readonly discardX?: boolean;
  /** A spell's additional cost (CR 118.8), where Behold is paid; not a cost of an activated ability. */
  readonly additional?: boolean;
  /** The cost of Ward (CR 702.21a): "Blight 2" is paid as the ward ability resolves (D-407, CR 701.68a), alone. */
  readonly ward?: boolean;
  /** "As an additional cost to cast ~, you may blight 1" (CR 118.8, 701.68a): the optional blight of a spell's additional cost; nowhere else. */
  readonly optionalBlight?: boolean;
  /** "As an additional cost to cast ~, you may waterbend {6}" (CR 118.8): the optional waterbend of a spell's additional cost; nowhere else. */
  readonly optionalWaterbend?: boolean;
  /** "As an additional cost to cast ~, you may collect evidence 8" (CR 701.59a, 118.8): the optional collect evidence of a spell's additional cost; nowhere else. */
  readonly optionalEvidence?: boolean;
  /** The cost of a Flashback keyword (CR 702.34a, 118.9): "Sacrifice three creatures" is paid as the spell is cast, by the engine's alternative cost; nowhere else but an activated ability. */
  readonly flashback?: boolean;
}

/**
 * One cost. A hybrid mana symbol ({R/W}, CR 107.4e) is lowered where the caller allows it: the cost of
 * a mana ability (stage P14) and of an ordinary activated ability (stage P15), which the engine's
 * planner pays; the cost of a keyword (Cycling, Equip) has none, and is dropped whole. A sacrifice of a noun is "sacrifice a creature": the controller chooses among the
 * matching permanents they control (CR 701.21a); a count above one ("Sacrifice two artifacts", stage P29) is the cost
 * of an ordinary activated ability only, where the engine pays it.
 */
export function lowerCost(cost: IrCost, options: CostOptions = {}): LowerResult<Cost> {
  const ok = (value: Cost): LowerResult<Cost> => ({ ok: true, value, rule: cost.rule });
  switch (cost.kind) {
    case 'mana':
      if (options.hybrid !== true && cost.symbols.some((symbol) => symbol.includes('/'))) {
        return failure(cost);
      }
      if (options.x !== true && cost.symbols.includes('X')) return failure(cost);
      // CR 107.4f (D-390): a Phyrexian symbol ({B/P}) is paid with the mana or 2 life by the planner of an ordinary activation (and of a tax paid by the attackers,
      // `lowerPlayRule`), never in the cost of a mana ability: the engine's `manaAbilityCostKinds` takes generic, colored and hybrid mana only.
      if (options.mana === true && cost.symbols.some((symbol) => symbol.endsWith('/P'))) {
        return failure(cost);
      }
      return ok({ kind: 'mana', symbols: [...cost.symbols] });
    case 'tap':
      return ok({ kind: 'tap' });
    case 'forage':
      // CR 701.61a: only the cost of an ordinary activated ability, which `lowerActivated` reads itself.
      return failure(cost);
    case 'untap':
      return ok({ kind: 'untap' });
    case 'payLife': {
      if (cost.amount.kind === 'number') {
        return cost.amount.value >= 1
          ? ok({ kind: 'payLife', amount: cost.amount.value })
          : failure(cost);
      }
      // "Pay that much life" (D-364, CR 119.4): the life that caused the trigger, in the offer of a "you may pay" only.
      if (cost.amount.kind === 'triggerDamage') {
        if (options.eventLife !== true) return failure(cost);
        const blocked = missingFeatures(['amount:triggerDamage']);
        return blocked.length > 0
          ? failure(cost, blocked)
          : ok({ kind: 'payLife', amount: { kind: 'triggerDamage' } });
      }
      // "Pay life equal to the number of colors in your commanders' color identity" (stage P30, D-135, CR 119.4): an amount the
      // engine works out as the ability is activated; only the cost of an ordinary activated ability takes one.
      if (options.ordinary !== true) return failure(cost);
      const amount = lowerAmount(cost.amount, newContext('ability', []), cost.rule);
      return amount.ok ? ok({ kind: 'payLife', amount: amount.value }) : amount;
    }
    case 'payXLife':
      return options.x === true ? ok({ kind: 'payXLife' }) : failure(cost);
    case 'discardX':
      // CR 107.3a, 601.2b (D-386): "discard X cards" is announced as the spell is cast; the engine runs it as an additional cost of a spell only.
      if (options.discardX === true) return ok({ kind: 'discardX' });
      // Issue 101 (Gix, CR 107.3a, 602.2b): in the cost of an ordinary activated ability it is the `discard` cost with `countX`, the X announced as the ability is activated.
      return options.ordinary === true
        ? ok({ kind: 'discard', count: 0, countX: true })
        : failure(cost);
    case 'blight':
      // CR 701.68a (D-407): Blight 1 is paid as the cost of an ordinary activated ability: the player chooses the creature as it is activated.
      if (options.optionalBlight === true) {
        // CR 118.8, 701.68a: "you may blight 1" as an additional cost to cast a spell; the cast is possible without paying it.
        const blocked = missingFeatures(['cost:blight', 'ability:optionalBlight']);
        return blocked.length > 0
          ? failure(cost, blocked)
          : ok({ kind: 'blight', count: cost.count, optional: true });
      }
      // CR 702.21a, 701.68a: "Ward—Blight 2" is paid as the ward ability resolves.
      return options.ordinary === true || options.ward === true
        ? ok({ kind: 'blight', count: cost.count })
        : failure(cost);
    case 'waterbend': {
      // CR 701.67a, 602.2b: "Waterbend {6}: Draw a card." as the cost of an ordinary activated ability.
      // CR 702.21a: "Ward—Waterbend {4}" is paid as the ward ability resolves (rules/pay-unless.ts).
      if (options.ward === true) return ok({ kind: 'waterbend', amount: cost.amount });
      if (options.optionalWaterbend !== true) {
        if (options.ordinary !== true) return failure(cost);
        const unsupported = missingFeatures(['cost:waterbend', 'ability:activatedWaterbend']);
        return unsupported.length > 0
          ? failure(cost, unsupported)
          : ok({ kind: 'waterbend', amount: cost.amount });
      }
      // CR 118.8: "you may waterbend {6}" as an additional cost to cast a spell; the cast is possible without paying it.
      const blocked = missingFeatures(['cost:waterbend', 'ability:optionalWaterbend']);
      return blocked.length > 0
        ? failure(cost, blocked)
        : ok({ kind: 'waterbend', amount: cost.amount, optional: true });
    }
    case 'collectEvidence': {
      // CR 118.8, 701.59a: "you may collect evidence 8" as an additional cost to cast a spell; the cast is possible without paying it. Nowhere else.
      if (options.optionalEvidence !== true) return failure(cost);
      const blocked = missingFeatures(['cost:collectEvidence', 'ability:optionalCollectEvidence']);
      return blocked.length > 0
        ? failure(cost, blocked)
        : ok({ kind: 'collectEvidence', amount: cost.amount, optional: true });
    }
    case 'unattachThis':
      // CR 701.3d, 118.3 (Sunforger): the cost of an ordinary activated ability only; a mana ability, a spell's additional cost and a keyword's cost are refused.
      if (options.ordinary !== true) return failure(cost);
      return missingFeatures(['cost:unattachThis']).length > 0
        ? failure(cost, missingFeatures(['cost:unattachThis']))
        : ok({ kind: 'unattachThis' });
    case 'exert':
      // CR 701.43a (issue 144): the cost of a mana ability only; an ordinary activated ability's `costKinds` does not list it, so that reading is refused with its feature.
      return ok({ kind: 'exert' });
    case 'removeCounters':
      // Issue 114 (Hourglass of the Lost, CR 107.3a, 602.2b): "Remove X time counters from ~": the X announced for an ordinary activated ability, the counters off its own permanent.
      if (cost.amount.kind === 'x' && options.ordinary === true) {
        return ok({ kind: 'removeCounters', counter: cost.counter, count: 1, countX: true });
      }
      // CR 107.3, 118.3, 122.1, 605.3b (Crucible of the Spirit Dragon): "Remove X storage counters from ~" in a mana ability, which uses no stack to announce an X: the number the activation
      // removes, the engine's `removeCountersAnyNumber`; only a mana ability whose mana is "X mana in any combination of colors" (all five or listed) keeps it (`lowerManaAbility`).
      if (cost.amount.kind === 'x' && options.mana === true && options.ordinary !== true) {
        return ok({ kind: 'removeCountersAnyNumber', counter: cost.counter });
      }
      return cost.amount.kind === 'number' && cost.amount.value >= 1
        ? ok({ kind: 'removeCounters', counter: cost.counter, count: cost.amount.value })
        : failure(cost);
    case 'removeAnyCounters': {
      // CR 118.3, 122.1, 602.2b: counters of any kind, the player choosing which. "Remove a counter from ~" is also the cost of a keyword's ability (Equip); every other reading is the cost of an
      // ordinary activated ability, where the engine asks which counters.
      if (cost.what === null && !cost.x) {
        return cost.count >= 1 ? ok({ kind: 'removeCounters', count: cost.count }) : failure(cost);
      }
      if (options.ordinary !== true || cost.count < 1) return failure(cost);
      const filter = cost.what === null ? null : lowerFilter(cost.what);
      if (filter !== null && !filter.ok) return filter;
      if (cost.fromOne && filter === null) return failure(cost);
      return ok({
        kind: 'removeCounters',
        count: cost.count,
        ...(cost.x ? { countX: true as const } : {}),
        ...(filter === null ? {} : { among: filter.value }),
        ...(cost.fromOne ? { fromOne: true as const } : {}),
        ...(cost.kinds === undefined ? {} : { kinds: cost.kinds }),
      });
    }
    case 'removeCountersAmong': {
      // "Remove two +1/+1 counters from among creatures you control" (CR 118.3, 122.1): the engine's `removeCounters` with `among`, a cost of an ordinary activated ability.
      if (options.ordinary !== true) return failure(cost);
      const filter = lowerFilter(cost.what);
      if (!filter.ok) return filter;
      if (cost.count < 1) return failure(cost);
      return ok({
        kind: 'removeCounters',
        counter: cost.counter,
        count: cost.count,
        among: filter.value,
        ...(cost.anyKind === true ? { anyKind: true as const } : {}),
      });
    }
    case 'sacrifice': {
      const { what } = cost;
      // "... unless they sacrifice that many permanents of their choice" (Archfiend of Spite, CR 701.21a, 118.12a, 608.2c): the damage of the trigger, in an `unlessPays` only.
      if (cost.thatMany === true) {
        if (
          options.unless !== true ||
          what.det !== 'a' ||
          what.count !== undefined ||
          cost.also !== undefined ||
          cost.differentNames === true
        ) {
          return failure(cost);
        }
        const filter = lowerFilter(what);
        return filter.ok
          ? ok({ kind: 'sacrifice', what: filter.value, countAmount: { kind: 'triggerDamage' } })
          : filter;
      }
      // CR 201.2: "with different names" needs two or more permanents chosen by a filter, nothing else (the checks follow the other readings).
      if (
        cost.differentNames === true &&
        (what.det !== 'a' ||
          cost.also !== undefined ||
          what.count?.kind !== 'number' ||
          what.anyNumber === true)
      ) {
        return failure(cost);
      }
      if (what.det === 'self' && cost.also === undefined) {
        return ok({ kind: 'sacrifice', what: { kind: 'this' } });
      }
      // "Sacrifice a Swamp and a Forest" (CR 701.21a, 118.3): a different permanent for each part, the cost of an ordinary activated ability.
      if (cost.also !== undefined) {
        if (options.ordinary !== true) return failure(cost);
        // "Sacrifice ~ and a legendary artifact" (Mount Doom): the permanent itself is the first part, a different permanent pays each of the others.
        if (what.det === 'self') {
          const others: ObjectFilter[] = [];
          for (const part of cost.also) {
            // "Sacrifice ~ and thirteen Blood tokens" (CR 701.21a, 118.3): one part for each permanent, all with the same filter.
            if (part.det !== 'a' || (part.count !== undefined && part.count.kind !== 'number')) {
              return failure(cost);
            }
            const { count: counted, ...described } = part;
            const filter = lowerFilter(counted === undefined ? part : described);
            if (!filter.ok) return filter;
            const times = counted?.kind === 'number' ? counted.value : 1;
            for (let n = 0; n < times; n += 1) others.push(filter.value);
          }
          return ok({ kind: 'sacrifice', what: { kind: 'this' }, alongside: others });
        }
        const parts = [what, ...cost.also];
        if (parts.some((part) => part.det !== 'a' || part.count !== undefined)) {
          return failure(cost);
        }
        const filters = parts.map((part) => lowerFilter(part));
        const [first, ...rest] = filters;
        if (first === undefined || !first.ok) return first ?? failure(cost);
        const others: ObjectFilter[] = [];
        for (const filter of rest) {
          if (!filter.ok) return filter;
          others.push(filter.value);
        }
        return ok({ kind: 'sacrifice', what: first.value, alongside: others });
      }
      // "Sacrifice X creatures" (D-488, CR 107.3a, 602.2b): the X announced as the ability is activated; the cost of an ordinary activated ability only.
      if (what.det === 'a' && what.count?.kind === 'x') {
        // "Sacrifice X other creatures" (Champion of Stray Souls, CR 109.1): the permanent with the ability is not one of them, the filter's `other`.
        // Springjack Pasture (CR 605.3b): or of a mana ability that makes X mana (`lowerManaAbility` checks the pairing).
        if (options.ordinary !== true && options.discardX !== true && options.mana !== true) {
          return failure(cost);
        }
        if (what.other && options.ordinary !== true) return failure(cost);
        const { count: _counted, ...described } = what;
        const filter = lowerFilter(described);
        return filter.ok ? ok({ kind: 'sacrifice', what: filter.value, countX: true }) : filter;
      }
      // "Sacrifice one or more artifacts" (D-583, CR 602.2b, 701.21a): at least one, chosen as the cost of an ordinary activated ability is paid.
      if (what.det === 'a' && what.anyNumber === true && what.atLeastOne === true) {
        if (options.ordinary !== true || what.count !== undefined) return failure(cost);
        const { anyNumber: _any, atLeastOne: _least, ...described } = what;
        const filter = lowerFilter(described);
        return filter.ok
          ? ok({ kind: 'sacrifice', what: filter.value, anyNumber: true, atLeastOne: true })
          : filter;
      }
      // "Sacrifice two artifacts" (stage P29, D-133): the engine's `count` of an activated ability's cost.
      const many = what.count?.kind === 'number' ? what.count.value : 1;
      if (what.det !== 'a' || (what.count !== undefined && what.count.kind !== 'number')) {
        return failure(cost);
      }
      // "Sacrifice three artifact tokens with different names" (Transmutation Font, CR 201.2, 701.21a): the engine's `differentNames`, two or more permanents chosen as the cost of an
      // ordinary activated ability is paid. One permanent has no other to differ from.
      if (cost.differentNames === true) {
        if (many < 2 || options.ordinary !== true) return failure(cost);
        const filter = lowerFilter(what);
        return filter.ok
          ? ok({ kind: 'sacrifice', what: filter.value, count: many, differentNames: true })
          : filter;
      }
      if (
        many > 1 &&
        options.ordinary !== true &&
        // "Ward—Sacrifice three nonland permanents." (Valgavoth, CR 702.21a, 701.21a): the payer chooses that many as the ward ability resolves.
        options.ward !== true &&
        // "unless you sacrifice two lands" (Cosmic Larva, CR 701.21a, 118.3, 118.12a): the payer of an `unlessPays` chooses that many.
        options.unless !== true &&
        options.flashback !== true &&
        options.additional !== true
      ) {
        return failure(cost);
      }
      const filter = lowerFilter(what);
      return filter.ok
        ? ok({ kind: 'sacrifice', what: filter.value, ...(many > 1 ? { count: many } : {}) })
        : filter;
    }
    case 'tapPermanents': {
      // "Tap three untapped Zombies you control" (stage P29, D-133, CR 118.3): the engine's `tapPermanents`, a cost of an
      // ordinary activated ability; D-625: of a mana ability too ("{T}, Tap an untapped creature you control: Add one mana of any color", "Tap two untapped Foods you control: ...").
      // CR 118.3, 601.2b (New Blood): and one permanent as an additional cost of a spell.
      // CR 702.34a, 118.9 (Battle Screech, "Flashback—Tap three untapped white creatures you control."): and the cost of a flashback keyword.
      if (
        options.ordinary !== true &&
        options.flashback !== true &&
        options.mana !== true &&
        !(options.additional === true && cost.count === 1 && !cost.what.other)
      ) {
        return failure(cost);
      }
      const filter = lowerFilter(cost.what);
      return filter.ok
        ? ok({ kind: 'tapPermanents', filter: filter.value, count: cost.count })
        : filter;
    }
    case 'exilePermanent': {
      // "Exile a face-down permanent you control face up" (Primordial Mist, CR 118.3, 406.3, 708.9): the engine's `exilePermanent`, a cost of an ordinary activated ability, or of a
      // mana ability (Food Chain, CR 605.3b).
      if (options.ordinary !== true && options.mana !== true) return failure(cost);
      const filter = lowerFilter(cost.what);
      return filter.ok ? ok({ kind: 'exilePermanent', filter: filter.value }) : filter;
    }
    case 'tapPermanentsX': {
      // "Tap X untapped tokens you control" (Hazel of the Rootbloom, CR 107.3, 118.3, 605.3b): the engine's `tapPermanentsX`, the cost of a mana ability whose mana is X in any
      // combination of colors; X is how many the player taps, which nothing else reads, so no other kind of ability has a way to run it.
      // Belisarius Cawl (CR 107.3a, 118.3, 602.2b): in an ordinary activated ability it is the engine's `tapPermanents` with `countX`, the X announced as the ability is activated,
      // which the effect reads as its own X.
      if (options.mana !== true && options.ordinary !== true) return failure(cost);
      const filter = lowerFilter(cost.what);
      if (!filter.ok) return filter;
      return options.mana === true
        ? ok({ kind: 'tapPermanentsX', filter: filter.value })
        : ok({ kind: 'tapPermanents', filter: filter.value, count: 0, countX: true });
    }
    case 'untapPermanents': {
      // "Untap two tapped creatures you control" (CR 701.26b, 118.3): the engine's `untapPermanents`, a cost of an ordinary activated ability.
      if (options.ordinary !== true) return failure(cost);
      const filter = lowerFilter(cost.what);
      return filter.ok
        ? ok({ kind: 'untapPermanents', filter: filter.value, count: cost.count })
        : filter;
    }
    case 'mill':
      // CR 701.17, 605.3 (stage P51, D-208): the cost of a mana ability, N cards of the library; D-229: of an ordinary activated ability too.
      if (options.mana !== true && options.ordinary !== true) return failure(cost);
      return cost.amount.kind === 'number' && cost.amount.value >= 1
        ? ok({ kind: 'mill', count: cost.amount.value })
        : failure(cost);
    case 'discardHand':
      // D-626 (CR 701.9, 118.3): the whole hand, the cost of an ordinary activated ability, or of a mana ability (CR 605.3b).
      return options.ordinary === true || options.mana === true
        ? ok({ kind: 'discard', count: 0, hand: true })
        : failure(cost);
    case 'discardThis':
      // CR 701.9, 113.6b (stage P68, D-229): the card itself, from the hand: the cost of an ordinary activated ability, which then works from the hand.
      return options.ordinary === true ? ok({ kind: 'discardThis' }) : failure(cost);
    case 'revealThis':
      // CR 701.20a, 113.6b (Gisa deck, group 4, D-462): the card itself is shown from the hand: the cost of an ordinary activated ability, which then works from the hand.
      return options.ordinary === true ? ok({ kind: 'revealThis' }) : failure(cost);
    case 'revealChosenPlayer':
      // CR 701.20a, 602.2b (Stalking Leonin): the choice the permanent made secretly as it entered is shown: the cost of an ordinary activated ability.
      return options.ordinary === true ? ok({ kind: 'revealChosenPlayer' }) : failure(cost);
    case 'behold': {
      if (options.additional !== true) return failure(cost);
      const filter = lowerFilter(cost.what);
      return filter.ok
        ? ok({
            kind: 'behold',
            filter: filter.value,
            ...(cost.handOnly === true ? { handOnly: true as const } : {}),
          })
        : filter;
    }
    case 'exileThis':
      // CR 118.1, 406.1 (stage P68, D-229): the permanent with the ability exiles itself, a cost of an ordinary activated ability.
      return options.ordinary === true ? ok({ kind: 'exileThis' }) : failure(cost);
    case 'exileThisFromHand':
      // CR 113.6b, 118.3 (Simian Spirit Guide): only the cost of a mana ability that works from the hand; an ordinary activated ability from the hand does not exile itself.
      return options.mana === true ? ok({ kind: 'exileThis' }) : failure(cost);
    case 'exileThisFromGraveyard':
      // CR 118.1: the source card exiles itself as an ordinary activation cost from its graveyard.
      return options.ordinary === true ? ok({ kind: 'exileThis' }) : failure(cost);
    case 'energy':
      // Issue 114 (Sphinx of the Revelation, CR 107.3a, 602.2b): "Pay X {E}": the X announced for an ordinary activated ability.
      if (cost.x === true) {
        return options.ordinary === true
          ? ok({ kind: 'energy', count: 1, countX: true })
          : failure(cost);
      }
      // CR 107.14 (stage P51, D-209): paid by the player an "unless you pay" asks; issue 105: the cost of an activated ability and of a mana ability too.
      return (options.unless === true || options.ordinary === true || options.mana === true) &&
        cost.count >= 1
        ? ok({ kind: 'energy', count: cost.count })
        : failure(cost);
    case 'energyAmount':
      // Issue 105: read where the offer is lowered (`lowerMayPay`), which has the context its amount names.
      return failure(cost);
    case 'discard': {
      // CR 701.9, 118.3: N cards of the hand, the paying player's choice. The count is a whole
      // number of one or more; the engine pays no other discard cost (D-095).
      if (cost.amount.kind !== 'number' || cost.amount.value < 1) return failure(cost);
      // Kozilek, the Great Distortion (CR 202.3, 602.2b): "Discard a card with mana value X", the cost of an ordinary activated ability whose first target is a spell (the lowering of
      // the ability checks it, the engine's validation refuses any other).
      if (cost.manaValueOfTarget === true) {
        return options.ordinary === true && cost.amount.value === 1
          ? ok({ kind: 'discard', count: 1, manaValueOfTarget: true })
          : failure(cost);
      }
      // Balduvian Horde (CR 701.9b): "unless you discard a card at random", the cost of an `unlessPays` only.
      if (cost.random === true) {
        return options.unless === true && cost.filter === undefined && cost.named === undefined
          ? ok({ kind: 'discard', count: cost.amount.value, random: true })
          : failure(cost);
      }
      if (cost.filter === undefined && cost.named === undefined) {
        return ok({ kind: 'discard', count: cost.amount.value });
      }
      // Fallow Wurm (CR 701.9, 118.12a): "unless you discard a land card", a filter of the hand the payer of an `unlessPays` discards from.
      if (options.unless === true && cost.named !== true) {
        const unlessFilter = lowerFilter({
          kind: 'noun',
          det: 'a',
          filter: cost.filter ?? { raw: '' },
          upTo: false,
          plural: false,
          other: false,
          span: cost.span,
          rule: cost.rule,
        });
        return unlessFilter.ok
          ? ok({ kind: 'discard', count: cost.amount.value, filter: unlessFilter.value })
          : unlessFilter;
      }
      // D-207 (stage P50): "Discard a legendary card", "Discard another card named ~": the cost of an ordinary activated ability. A filter alone ("discard a land card")
      // is also an additional cost of a spell (CR 118.8, 701.9): the engine's `discardFilter` of the cast.
      if (options.ordinary !== true && !(options.additional === true && cost.named !== true)) {
        return failure(cost);
      }
      if (cost.named === true)
        return ok({ kind: 'discard', count: cost.amount.value, named: true });
      // Key to the Side-Door (CR 201.2): one card, of an activated ability, named as a legendary permanent the payer controls.
      if (
        cost.sameNameAsControlledLegendary === true &&
        (options.ordinary !== true || cost.amount.value !== 1)
      ) {
        return failure(cost);
      }
      const narrowed = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: cost.filter ?? { raw: '' },
        upTo: false,
        plural: false,
        other: false,
        span: cost.span,
        rule: cost.rule,
      });
      return narrowed.ok
        ? ok({
            kind: 'discard',
            count: cost.amount.value,
            filter: narrowed.value,
            ...(cost.sameNameAsControlledLegendary === true
              ? { sameNameAsControlled: { supertypes: ['legendary'] } }
              : {}),
          })
        : narrowed;
    }
    case 'removeAllCounters':
      // "Remove all charge counters from ~" (Geometric Nexus, CR 118.3, 122.1): every counter of the kind off the permanent itself, a cost of an ordinary activated ability.
      return options.ordinary === true
        ? ok({ kind: 'removeAllCounters', counter: cost.counter })
        : failure(cost);
    case 'removeCountersAnyNumber':
      // "Remove any number of storage counters from ~" (Mage-Ring Network, CR 118.3, 122.1, 605.3b): the engine's `removeCountersAnyNumber`, the cost of a mana ability whose mana is
      // made for each counter; the number is chosen as it is activated, which nothing else has a way to run.
      return options.mana === true
        ? ok({ kind: 'removeCountersAnyNumber', counter: cost.counter })
        : failure(cost);
    case 'rollDie':
      // "Roll a d8" (Clay Golem, CR 706.1, 602.2b): rolled as an ordinary activated ability is activated; the effect reads its result.
      return options.ordinary === true ? ok({ kind: 'rollDie', sides: cost.sides }) : failure(cost);
    case 'putCounters':
      // "Put a page counter on ~" (stage P31, D-140, CR 118.3): counters on the permanent itself, a cost of an ordinary activated ability.
      // CR 118.3, 122.1: also the cost of a mana ability ("Put a -0/-1 counter on this creature: Add {G}.").
      if ((options.ordinary !== true && options.mana !== true) || cost.count < 1) {
        return failure(cost);
      }
      return ok({ kind: 'putCounters', counter: cost.counter, count: cost.count });
    case 'returnToHand': {
      // "Return an artifact you control to its owner's hand" (stage P31, D-140, CR 118.3): the permanent itself, or `count` of the
      // permanents of a filter the player controls, a cost of an ordinary activated ability.
      if (options.ordinary !== true) return failure(cost);
      if (cost.what.det === 'self') return ok({ kind: 'returnToHand', what: { kind: 'this' } });
      const filter = lowerFilter(cost.what);
      if (!filter.ok) return filter;
      return ok({
        kind: 'returnToHand',
        what: filter.value,
        ...(cost.count > 1 ? { count: cost.count } : {}),
      });
    }
    case 'putThisOnLibraryBottom':
      // "Put ~ on the bottom of its owner's library" (CR 118.3, 401.4): the permanent itself, a cost of an ordinary activated ability.
      if (options.ordinary !== true) return failure(cost);
      return ok({ kind: 'returnToHand', what: { kind: 'this' }, toLibraryBottom: true });
    case 'loyalty':
      // CR 606.2 (stage P47, D-202): the symbol of a loyalty ability, the cost of an ordinary activation on a planeswalker (the caller checks the face).
      return options.ordinary === true
        ? ok({ kind: 'loyalty', change: cost.change })
        : failure(cost);
    case 'exile': {
      // "Exile two creature cards from your graveyard" (stage P72, D-232, CR 118.1, 406.1): the engine's `exileFromGraveyard`, the cost of an ordinary activated ability.
      // CR 702.34a, 107.3a (Summons of Saruman, "Flashback—{3}{U}{R}, Exile X cards from your graveyard"): in a flashback cost only the X announced as the spell is cast.
      // CR 118.8, 601.2b (Skaab Ruinator, "As an additional cost to cast this spell, exile three creature cards from your graveyard"): a fixed number of the kind, chosen as the spell is cast, or X cards of any kind.
      // CR 118.3, 406.1, 605.3b (Sunken Palace, "{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}."): a fixed number of cards as the cost of a mana ability, never an X.
      const manaCost = options.mana === true && cost.what.count?.kind === 'number';
      if (
        options.ordinary !== true &&
        !manaCost &&
        !(options.flashback === true && cost.what.count?.kind === 'x') &&
        options.additional !== true
      )
        return failure(cost);
      const blocked = missingFeatures([
        manaCost && options.ordinary !== true
          ? 'manaCost:exileFromGraveyard'
          : 'cost:exileFromGraveyard',
      ]);
      if (blocked.length > 0) return failure(cost, blocked);
      // CR 404.1 (Night Soil): "from a single graveyard" is read only in the cost of an ordinary activated ability.
      if (cost.singleGraveyard === true) {
        if (options.ordinary !== true || options.additional === true) return failure(cost);
        const missing = missingFeatures(['ability:exileFromSingleGraveyard']);
        if (missing.length > 0) return failure(cost, missing);
      }
      // Issue 102 (Necropolis Fiend, CR 107.3a, 602.2b): "Exile X cards from your graveyard" is the X announced as the ability is activated.
      const countX = cost.what.count?.kind === 'x';
      const many = cost.what.count?.kind === 'number' ? cost.what.count.value : 1;
      const { count: _counted, ...described } = cost.what;
      // CR 107.3a, 202.3, 602.2b (Osgir, "an artifact card with mana value X"): the mana value is the X announced for the ability, which the engine's cost reads itself.
      const { manaValueX: valueIsX, ...describedFilter } = described.filter;
      const filter = lowerFilter(
        valueIsX === true ? { ...described, filter: describedFilter } : described,
      );
      if (valueIsX === true) {
        if (options.ordinary !== true || countX) return failure(cost);
      }
      // The engine's flashback cost exiles cards of any kind: a kind of card ("X creature cards") is not read there.
      if (
        options.ordinary !== true &&
        options.additional !== true &&
        !manaCost &&
        filter.ok &&
        Object.keys(filter.value).length > 0
      )
        return failure(cost);
      // CR 107.3a, 601.2b (Skeletal Scrying): "exile X cards from your graveyard" as an additional cost counts any cards, not a kind of card.
      if (options.additional === true && countX) {
        const missing = missingFeatures(['ability:additionalExileX']);
        if (missing.length > 0) return failure(cost, missing);
        if (filter.ok && Object.keys(filter.value).length > 0) return failure(cost);
      }
      return filter.ok
        ? ok({
            kind: 'exileFromGraveyard',
            filter:
              valueIsX === true ? { ...filter.value, manaValueX: true as const } : filter.value,
            count: many,
            ...(countX ? { countX: true as const } : {}),
            ...(cost.singleGraveyard === true ? { singleGraveyard: true as const } : {}),
          })
        : filter;
    }
    case 'putLinkedExile': {
      // "Put a creature card exiled with ~ into its owner's graveyard" (CR 607.2a, 118.3): the engine's `putLinkedExileInGraveyard`, the cost of an ordinary activated ability of a permanent.
      if (options.ordinary !== true) return failure(cost);
      const blocked = missingFeatures(['cost:putLinkedExileInGraveyard']);
      if (blocked.length > 0) return failure(cost, blocked);
      const filter = lowerFilter(cost.what);
      return filter.ok ? ok({ kind: 'putLinkedExileInGraveyard', filter: filter.value }) : filter;
    }
    case 'putOpponentExile': {
      // "Put a card an opponent owns from exile into that player's graveyard" (CR 108.3, 118.3): the engine's `putOpponentExileInGraveyard`, the cost of an ordinary activated ability.
      // Ulamog's Nullifier (CR 608.2d): "you may put two cards your opponents own from exile into their owners' graveyards. If you do, ..." is the offer of a `mayPay` (`unless`), with a count.
      if (cost.count === undefined ? options.ordinary !== true : options.unless !== true) {
        return failure(cost);
      }
      const blocked = missingFeatures(['cost:putOpponentExileInGraveyard']);
      if (blocked.length > 0) return failure(cost, blocked);
      const filter = lowerFilter(cost.what);
      return filter.ok
        ? ok({
            kind: 'putOpponentExileInGraveyard',
            filter: filter.value,
            ...(cost.count === undefined ? {} : { count: cost.count }),
          })
        : filter;
    }
    case 'exileFromHand': {
      // "Exile a nonland card from your hand" (Jhoira of the Ghitu; CR 118.3, 602.2b): one card of the hand, the cost of an ordinary activated ability, the engine's `exileHandCards`.
      if (options.ordinary === true && cost.what.anyNumber !== true) {
        const count = cost.what.count?.kind === 'number' ? cost.what.count.value : 1;
        const filter = lowerFilter({ ...cost.what, filter: { ...cost.what.filter, card: true } });
        if (!filter.ok) return filter;
        const blocked = missingFeatures(['cost:exileHandCards']);
        return blocked.length > 0
          ? failure(cost, blocked)
          : ok({ kind: 'exileHandCards', filter: filter.value, count });
      }
      if (options.additional !== true || cost.what.anyNumber !== true) return failure(cost);
      const filter = lowerFilter({
        ...cost.what,
        filter: { ...cost.what.filter, zone: 'hand', card: true },
      });
      if (!filter.ok) return filter;
      const blocked = missingFeatures(['cost:exileFromHand']);
      return blocked.length > 0
        ? failure(cost, blocked)
        : ok({ kind: 'exileFromHand', filter: filter.value });
    }
    // CR 118.8, 601.2b, 607.2a (Gorex, the Tombshell): "exile any number of creature cards from your graveyard", linked to the permanent the spell becomes.
    case 'exileAnyFromGraveyard': {
      if (options.additional !== true || cost.what.anyNumber !== true) return failure(cost);
      const filter = lowerFilter({ ...cost.what, filter: { ...cost.what.filter } });
      if (!filter.ok) return filter;
      const blocked = missingFeatures(['cost:exileAnyFromGraveyard']);
      return blocked.length > 0
        ? failure(cost, blocked)
        : ok({ kind: 'exileAnyFromGraveyard', filter: filter.value, linked: true });
    }
  }
}

/** Every `cost:` feature a lowering can name, for the dimension test. */
export const COST_NEEDS: readonly FeatureRef[] = [
  'cost:tap',
  'cost:mana',
  'cost:untap',
  'cost:sacrifice',
  'cost:tapPermanents',
  'cost:tapPermanentsX',
  'cost:untapPermanents',
  'cost:exilePermanent',
  'cost:blight',
  'cost:waterbend',
  'cost:collectEvidence',
  'cost:payLife',
  'cost:payXLife',
  'cost:discardX',
  'cost:discard',
  'cost:exileFromGraveyard',
  'cost:putLinkedExileInGraveyard',
  'cost:putOpponentExileInGraveyard',
  'cost:exileFromHand',
  'cost:exileHandCards',
  'cost:exileAnyFromGraveyard',
  'cost:removeCounters',
  'cost:removeAllCounters',
  'ability:exileFromSingleGraveyard',
  'cost:rollDie',
  'cost:unattachThis',
  'cost:energy',
  'cost:putCounters',
  'cost:returnToHand',
  'cost:loyalty',
];
