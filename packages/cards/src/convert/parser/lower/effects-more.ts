/**
 * Clause lowerings of stage P2: "gets +N/+N until end of turn" and library search. Same contract
 * as effects.ts: each declares the engine features it needs, and is checked before it runs.
 */
import type { Amount, PlayerSelector, PtAmount, SearchDestination } from '@commander-arena/engine';
import { type IrClause, type IrPtTerm, isIrAmount } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { lowerAmount, lowerCountedPtStep, lowerPtTerm } from './amounts';
import { arg, type Effects, eachObject, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "~ gets +1/+1 until end of turn" (CR 611.2a, 613.4c): a continuous effect on the objects the
 * noun names as the effect resolves (CR 611.2c). The only duration the engine runs is "until end
 * of turn" (`duration:untilEndOfTurn`), which the clause must state.
 */
export const PUMP: Lowering<IrClause, Effects> = {
  head: 'modifyPt',
  id: 'lower.pump',
  needs: ['effect:modifyPt', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const pt = arg(clause, 'pt');
    const scope = clause.duration?.scope;
    if (
      pt?.kind !== 'ptChange' ||
      (scope !== 'untilEndOfTurn' && scope !== 'untilYourNextTurn' && scope !== 'whileSelfTapped')
    ) {
      return failure(clause);
    }
    // CR 611.2b (Endoskeleton): "for as long as ~ remains tapped", in the ability of a permanent.
    const whileTapped = scope === 'whileSelfTapped';
    if (whileTapped) {
      const blocked = missingFeatures(['duration:forAsLongAsThisRemainsTapped']);
      if (blocked.length > 0) {
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      }
    }
    // CR 500.1, 611.2a (Jace, Telepath Unbound): "until your next turn" ends as the next turn of the controller begins.
    const nextTurn = scope === 'untilYourNextTurn';
    if (nextTurn) {
      const blocked = missingFeatures(['duration:untilYourNextTurn']);
      if (blocked.length > 0) {
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      }
    }
    // "-1/-1 until end of turn for each Swamp you control" (stage P28, D-131): the count, once, as the effect resolves
    // (CR 611.2c), times the step of each stat.
    const each = arg(clause, 'count');
    const counted = each !== undefined && isIrAmount(each) ? each : undefined;
    if (each !== undefined && counted === undefined) return failure(clause);
    // "+X/+0", "-X/-X" (stage P20, D-115): the X announced, once, as the effect resolves.
    const power =
      counted === undefined
        ? lowerPtTerm(pt.power, pt.span, ctx, pt.rule)
        : lowerCountedPtStep(pt.power, counted, ctx, pt.rule);
    if (!power.ok) return power;
    const toughness =
      counted === undefined
        ? lowerPtTerm(pt.toughness, pt.span, ctx, pt.rule)
        : lowerCountedPtStep(pt.toughness, counted, ctx, pt.rule);
    if (!toughness.ok) return toughness;
    const pumped = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'modifyPt',
        objects,
        power: power.value,
        toughness: toughness.value,
        duration: whileTapped
          ? 'forAsLongAsThisRemainsTapped'
          : nextTurn
            ? 'untilYourNextTurn'
            : 'untilEndOfTurn',
      }),
      'objects',
      { triggerSubject: true },
    );
    // "If that creature would die this turn, exile it instead" (Ob Nixilis's Cruelty; CR 614.1a, 614.6): the target is marked after the change, whether or not it died of it.
    if (arg(clause, 'exileIfDies') === undefined || !pumped.ok) return pumped;
    const [only] = pumped.value;
    if (pumped.value.length !== 1 || only?.kind !== 'modifyPt' || only.objects.kind !== 'target') {
      return failure(clause);
    }
    const blocked = missingFeatures(['effect:exileIfDiesThisTurn']);
    if (blocked.length > 0) return failure(clause, blocked);
    return {
      ...pumped,
      value: [...pumped.value, { kind: 'exileIfDiesThisTurn', objects: only.objects }],
    };
  },
};

/**
 * "~ becomes the color of your choice until end of turn" (CR 105.1, 608.2d, 613.1e): the color is chosen as the effect resolves, then the objects have that color and no other
 * (CR 105.3): the engine's `chooseColor` and a `setColors` that reads it.
 */
export const BECOME_CHOSEN_COLOR: Lowering<IrClause, Effects> = {
  head: 'becomeChosenColor',
  id: 'lower.become-chosen-color',
  needs: ['effect:chooseColor', 'effect:setColors', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    if (clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    const changed = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'setColors',
        objects,
        colors: [],
        chosenColor: true,
        duration: 'untilEndOfTurn',
      }),
      'objects',
      { triggerSubject: true },
    );
    if (!changed.ok) return changed;
    return { ...changed, value: [{ kind: 'chooseColor' }, ...changed.value] };
  },
};

/**
 * "Target creature gets +2/-2 or -2/+2 until end of turn" (CR 608.2d, 611.2a, 613.4c): one object, whose change the controller chooses as the effect resolves: the engine's `chooseOne` of the
 * two changes. A change may be of X ("+X/+X or -X/-X, where X is the number of Swamps you control"), worked out as the chosen instruction runs, as the effect resolves (CR 608.2h).
 */
export const PUMP_EITHER: Lowering<IrClause, Effects> = {
  head: 'modifyPtEither',
  id: 'lower.pump-either',
  needs: ['effect:modifyPt', 'effect:chooseOne', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const first = arg(clause, 'pt');
    const second = arg(clause, 'other');
    if (
      first?.kind !== 'ptChange' ||
      second?.kind !== 'ptChange' ||
      clause.duration?.scope !== 'untilEndOfTurn'
    ) {
      return failure(clause);
    }
    const changes: { power: PtAmount; toughness: PtAmount; label: string }[] = [];
    // "+2/-2", or "+X/+X" for a change of X: the words the player chooses between.
    const signed = (term: IrPtTerm) =>
      typeof term === 'number'
        ? term < 0
          ? `${term}`
          : `+${term}`
        : `${term.sign < 0 ? '-' : '+'}${term.factor ?? ''}X`;
    for (const pt of [first, second]) {
      const power = lowerPtTerm(pt.power, pt.span, ctx, pt.rule);
      if (!power.ok) return power;
      const toughness = lowerPtTerm(pt.toughness, pt.span, ctx, pt.rule);
      if (!toughness.ok) return toughness;
      changes.push({
        power: power.value,
        toughness: toughness.value,
        label: `${signed(pt.power)}/${signed(pt.toughness)}`,
      });
    }
    return eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'chooseOne',
        options: changes.map(({ power, toughness, label }) => ({
          label,
          effect: {
            kind: 'modifyPt' as const,
            objects,
            power,
            toughness,
            duration: 'untilEndOfTurn' as const,
          },
        })),
      }),
      'objects',
      { triggerSubject: true },
    );
  },
};

/**
 * "Search your library for ..." (CR 701.23): the searcher is you, or the player the clause names
 * ("Its controller may search their library ...": `player` and a `may` flag, CR 701.23a, 608.2d; "Each player searches their library ..." has the flag false),
 * the filter is the noun
 * without its zone (the engine looks in the searcher's own library), and the cards found go to the
 * destinations in the order they were chosen. The counts must add up to the most cards that can
 * be found (the engine's check), which the rule's reading guarantees.
 */
export const SEARCH: Lowering<IrClause, Effects> = {
  head: 'search',
  id: 'lower.search',
  needs: ['effect:search'],
  lower(clause, ctx) {
    const cards = arg(clause, 'cards');
    const places = arg(clause, 'destinations');
    const reveal = arg(clause, 'reveal');
    const shuffle = arg(clause, 'shuffle');
    if (
      cards?.kind !== 'noun' ||
      places?.kind !== 'destinations' ||
      reveal?.kind !== 'flag' ||
      shuffle?.kind !== 'flag'
    ) {
      return failure(clause);
    }
    // The IR says where the cards are (the library); the engine's filter must not (CR 401.1). "That share a land type" (D-262, CR 205.3i) is about the cards found
    // together, so it is an option of the search and not of the filter: the engine's `search.sharedLandType`.
    const {
      sharedLandType,
      anyNumberTotalManaValue: totalMV,
      anyNumber,
      manaValueAtMostX: atMostX,
      ...single
    } = cards.filter;
    const shared = sharedLandType === true;
    const sharing = shared ? missingFeatures(['selector:sharedLandType']) : [];
    if (sharing.length > 0) return { ok: false, needs: sharing, at: cards.span, rule: cards.rule };
    // CR 701.23, 202.3: "any number of ... cards with total mana value N or less": every card found goes to the one place, as for "up to X".
    const totaling =
      totalMV === undefined ? [] : missingFeatures(['selector:searchTotalManaValue']);
    if (totaling.length > 0)
      return { ok: false, needs: totaling, at: cards.span, rule: cards.rule };
    // CR 701.23: "any number of ... cards": every card found goes to the one place, as for the total mana value.
    const counting = anyNumber === true ? missingFeatures(['selector:searchAnyNumber']) : [];
    if (counting.length > 0)
      return { ok: false, needs: counting, at: cards.span, rule: cards.rule };
    // CR 201.2 (Squadron Hawk): "cards named ~": the name of the card the text is on, the tilde the whole name only when the card has no shorter name for it.
    const { namedSelf, ...unnamed } = single;
    if (namedSelf === true && (!ctx.namedWholeName || ctx.cardName === '')) return failure(clause);
    const filter = lowerFilter({
      ...cards,
      filter: withoutZone(namedSelf === true ? { ...unnamed, named: ctx.cardName } : unnamed),
    });
    if (!filter.ok) return filter;
    // "a creature card with mana value X or less" (Finale of Devastation, CR 107.3a, 202.3): the X announced for the spell, so only the text of a spell with an X of its own
    // reads it; a card in a library or a graveyard counts an {X} in its own cost as 0 (CR 202.3e).
    let limit: Amount | undefined;
    // "with mana value equal to ..." (Birthing Pod): the card's mana value must be exactly the amount.
    let limitExact = false;
    // Eldritch Evolution (CR 107.3c, 202.3): "with mana value X or less, where X is 2 plus the sacrificed creature's mana value": the sentence defines the X, read as the search
    // resolves, and the spell announces none. Said of no noun that does not read an X.
    const limitArg = arg(clause, 'limitAmount');
    if (limitArg !== undefined) {
      const exact = arg(clause, 'limitExact') !== undefined;
      // Beseech the Queen (CR 202.3): "less than or equal to the number of lands you control": at most a count, with no X in the noun.
      const counted = atMostX !== true && !exact;
      if (
        (atMostX === true && exact) ||
        !isIrAmount(limitArg) ||
        totalMV !== undefined ||
        ctx.xIs !== null
      ) {
        return failure(clause);
      }
      const missing = missingFeatures([
        'selector:manaValueAtMost',
        'selector:searchManaValueAmount',
        ...(exact ? (['selector:manaValueExact'] as const) : []),
      ]);
      if (missing.length > 0)
        return { ok: false, needs: missing, at: cards.span, rule: cards.rule };
      const amount = lowerAmount(limitArg, ctx, clause.rule);
      if (!amount.ok) return amount;
      // The engine reads a sum, or the mana value of what the cost sacrificed, as the limit of a search; any other amount is another feature (a number the game reads, the X of the spell).
      if (
        typeof amount.value !== 'object' ||
        !(counted
          ? amount.value.kind === 'countOf' && amount.value.filter.controller === 'you'
          : amount.value.kind === 'sum' ||
            (amount.value.kind === 'manaValueOf' && amount.value.of.kind === 'sacrificedCost'))
      ) {
        return failure(clause);
      }
      limit = amount.value;
      limitExact = exact;
    } else if (atMostX === true && ctx.xPaid) {
      // Taj-Nar Swordsmith (CR 107.3f): the X paid for the "If you do" the search is in (`lowerPayXIfYouDo`).
      const missing = missingFeatures(['selector:manaValueAtMost']);
      if (missing.length > 0)
        return { ok: false, needs: missing, at: cards.span, rule: cards.rule };
      const amount = lowerAmount({ kind: 'x', span: cards.span }, ctx, clause.rule);
      if (!amount.ok) return amount;
      limit = amount.value;
    } else if (atMostX === true && ctx.entersX && ctx.xIs === null && totalMV === undefined) {
      // CR 107.3m (Invasion of Ikoria): in the permanent's own enters trigger, the X of the spell it came from.
      const missing = missingFeatures(['selector:manaValueAtMost', 'amount:enteredX']);
      if (missing.length > 0)
        return { ok: false, needs: missing, at: cards.span, rule: cards.rule };
      limit = { kind: 'enteredX' };
    } else if (atMostX === true) {
      // Tezzeret the Seeker (CR 107.3a, 606.2): an activated ability announces its X too ("-X"), and the lowering of the ability refuses an X its cost does not announce.
      if (
        (ctx.owner !== 'spell' && !ctx.activatedBody) ||
        ctx.xIs !== null ||
        totalMV !== undefined
      ) {
        return failure(clause);
      }
      const missing = missingFeatures(['selector:manaValueAtMost']);
      if (missing.length > 0)
        return { ok: false, needs: missing, at: cards.span, rule: cards.rule };
      const amount = lowerAmount({ kind: 'x', span: cards.span }, ctx, clause.rule);
      if (!amount.ok) return amount;
      limit = amount.value;
    }
    // The player is lowered first: "each player who controls fewer lands than ..." says which stat "the difference" is of (Scholarship Sponsor).
    // Another player searches their own library, and a "may" is theirs to answer (CR 608.2d).
    const who = arg(clause, 'player');
    const may = arg(clause, 'may');
    // Borderland Explorer (CR 701.23a, 608.2d): "search their library ...", said of the players a sentence asks (`ctx.askedActs`): the search is the asked player's own, so it is lowered as
    // the search of "you", which `lowerPlayersMay` runs for each of the players asked.
    const their = arg(clause, 'their');
    if (their !== undefined) {
      if (their.kind !== 'flag' || !their.value || !ctx.askedActs || who !== undefined) {
        return failure(clause);
      }
    }
    // `may` is said only with a player ("its controller may search ..."); a player with no "may" (Field of Ruin: "each player searches ...") searches as an instruction.
    // "You may search ..." says no player: the controller searches, and the search is optional.
    if (who === undefined && may !== undefined && (may.kind !== 'flag' || !may.value)) {
      return failure(clause);
    }
    let player: PlayerSelector = { kind: 'you' };
    if (who !== undefined) {
      if (who.kind !== 'noun' || (may !== undefined && (may.kind !== 'flag' || !may.value))) {
        return failure(clause);
      }
      const selector = playerSelectorOf(who, ctx);
      if (!selector.ok) return selector;
      player = selector.value;
    }
    // D-626: "up to X ..., where X is ...": the amount is the most that may be found, read as the search begins; the cards all go to one place.
    const xCount = cards.count?.kind === 'x';
    const maxAmount = arg(clause, 'maxAmount');
    if (xCount !== (maxAmount !== undefined)) return failure(clause);
    let amountValue: Amount | null = null;
    if (maxAmount !== undefined) {
      if (!isIrAmount(maxAmount)) return failure(clause);
      const lowered = lowerAmount(maxAmount, ctx, clause.rule);
      if (!lowered.ok) return lowered;
      amountValue = lowered.value;
    }
    // Collective Voyage (CR 107.3c): "the total amount of mana paid this way" is only the X of a join forces.
    if (arg(clause, 'paidX') !== undefined && ctx.paidTogether !== true) return failure(clause);
    const anyOf = anyNumber === true;
    const rest = xCount || totalMV !== undefined || anyOf;
    if (
      (totalMV !== undefined || anyOf) &&
      (shared || xCount || cards.count !== undefined || (totalMV !== undefined && anyOf))
    ) {
      return failure(clause);
    }
    const max = rest ? 1 : cards.count?.kind === 'number' ? cards.count.value : 1;
    // Issue 104 (CR 701.23a): "search your graveyard, hand, and/or library": the zones of the searcher, with nothing revealed and no shuffle in the sentence.
    const zonesArg = arg(clause, 'zones');
    let zones: readonly ('graveyard' | 'hand' | 'library')[] | undefined;
    if (zonesArg !== undefined) {
      if (zonesArg.kind !== 'destinations' || shuffle.value) return failure(clause);
      const needs = missingFeatures(['selector:searchZones']);
      if (needs.length > 0) return { ok: false, needs, at: zonesArg.span, rule: zonesArg.rule };
      const names: ('graveyard' | 'hand' | 'library')[] = [];
      for (const item of zonesArg.items) {
        if (item.zone !== 'graveyard' && item.zone !== 'hand' && item.zone !== 'library') {
          return failure(clause);
        }
        names.push(item.zone);
      }
      zones = names;
    }
    // Dina's Guidance (CR 701.23, 608.2d): "put it into your hand or graveyard": one card of the searcher, whose choice of the two zones the engine asks once it is found.
    const orGraveyard = places.items.some((item) => item.orGraveyard === true);
    if (orGraveyard) {
      const missing = missingFeatures(['selector:searchHandOrGraveyard']);
      if (missing.length > 0)
        return { ok: false, needs: missing, at: places.span, rule: places.rule };
      if (
        places.items.length !== 1 ||
        max !== 1 ||
        rest ||
        shared ||
        zones !== undefined ||
        may !== undefined ||
        player.kind !== 'you'
      ) {
        return failure(clause);
      }
    }
    const destinations: SearchDestination[] = [];
    for (const place of places.items) {
      if (
        place.zone !== 'battlefield' &&
        place.zone !== 'hand' &&
        place.zone !== 'graveyard' &&
        place.zone !== 'library' &&
        // Sunforger (CR 608.2g, 118.9): "cast that card without paying its mana cost".
        place.zone !== 'cast' &&
        // Strata Scythe (CR 607.2a): "exile it", only of an ability of a permanent, whose other ability reads "the exiled card" (`validateCard` refuses the face without one).
        !(
          place.zone === 'exile' &&
          player.kind === 'you' &&
          // "exile it face down" (CR 406.3) is remembered for the sentence after it, not linked.
          (place.faceDown === true || ctx.owner === 'ability' || anyOf)
        )
      ) {
        const needs = missingFeatures([`searchDestination:${place.zone}`]);
        return { ok: false, needs, at: place.span, rule: place.rule };
      }
      const missing = missingFeatures([`searchDestination:${place.zone}`]);
      if (missing.length > 0)
        return { ok: false, needs: missing, at: place.span, rule: place.rule };
      // Boreas Charger (CR 701.23): in a search for a number of cards, one goes to the first place and the rest to the second.
      const oneAndRest =
        xCount && places.items.length === 2 && places.items[1]?.rest === true && place.rest !== true
          ? place.count === 1
          : false;
      // CR 401.7, 701.24b (Long-Term Plans): "third from the top", a number of 2 or more, for a card that stays in the library.
      const nth = typeof place.position === 'number' && place.zone === 'library';
      if (nth) {
        const blocked = missingFeatures(['searchDestination:libraryNth']);
        if (blocked.length > 0)
          return { ok: false, needs: blocked, at: place.span, rule: place.rule };
      }
      // CR 122.6, 614.1c (Neoform): counters the card enters with, only onto the battlefield.
      if (place.counters !== undefined) {
        const blocked = missingFeatures(['searchDestination:withCounters']);
        if (blocked.length > 0)
          return { ok: false, needs: blocked, at: place.span, rule: place.rule };
        if (place.zone !== 'battlefield') return failure(clause);
      }
      destinations.push({
        zone: place.zone,
        ...(place.counters === undefined ? {} : { withCounters: place.counters }),
        ...(nth ? { position: place.position as number } : {}),
        ...(place.zone !== 'exile'
          ? {}
          : place.faceDown === true
            ? { unrevealed: true as const }
            : // Ugin, Eye of the Storms: any number of cards, which only the sentence after it names ("those cards"), so none is linked to the permanent.
              anyOf
              ? {}
              : { linked: true as const }),
        ...(place.tapped === true ? { tapped: true } : {}),
        count:
          place.rest === true || (rest && !oneAndRest)
            ? 'rest'
            : oneAndRest
              ? 1
              : (place.count ?? max),
      });
    }
    if (rest && destinations.length !== 1 && !(xCount && destinations.length === 2)) {
      return failure(clause);
    }
    // Yavimaya Dryad (CR 110.2a, 115.1): "... onto the battlefield tapped under target player's control": the player is a target of the ability, lowered here so it is numbered after
    // the cards (which name no target). The cards go onto the battlefield, one, found by you.
    const controlArg = arg(clause, 'control');
    let controlledBy: PlayerSelector | undefined;
    if (controlArg !== undefined) {
      if (
        controlArg.kind !== 'noun' ||
        controlArg.det !== 'target' ||
        who !== undefined ||
        zones !== undefined ||
        max !== 1 ||
        rest ||
        destinations.some((d) => d.zone !== 'battlefield')
      ) {
        return failure(clause);
      }
      const missing = missingFeatures(['selector:searchControlledBy']);
      if (missing.length > 0) {
        return { ok: false, needs: missing, at: controlArg.span, rule: controlArg.rule };
      }
      const selector = playerSelectorOf(controlArg, ctx);
      if (!selector.ok) return selector;
      controlledBy = selector.value;
    }
    // D-178: the cards that were found are "it" and "that land" for what follows (the engine's `moved`).
    ctx.searched = cards.ref ?? null;
    ctx.searchedOntoBattlefield =
      cards.ref !== undefined && destinations.every((d) => d.zone === 'battlefield')
        ? { ref: cards.ref, subtypes: filter.value.subtypes ?? [] }
        : null;
    ctx.didSearch = true;
    // "Until end of turn, you may cast those cards": every card the search found was exiled.
    if (anyOf && destinations.every((d) => d.zone === 'exile')) ctx.exiled = 'cards';
    if (destinations.some((d) => d.unrevealed === true)) ctx.searchedFaceDown = true;
    const total = destinations.reduce((sum, d) => sum + (d.count === 'rest' ? 0 : d.count), 0);
    // Nissa's Pilgrimage: "put one onto the battlefield tapped and the rest into your hand" in a search for up to two or three cards: the cards that are left go to the last place.
    const leftOver = destinations.some((d) => d.count === 'rest');
    if (!rest && (leftOver ? total >= max : total !== max)) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'search',
          player,
          ...(may === undefined ? {} : { optional: true as const }),
          filter:
            limit === undefined
              ? filter.value
              : {
                  ...filter.value,
                  manaValueAtMost: limit,
                  ...(limitExact ? { manaValueExact: true as const } : {}),
                },
          max,
          ...(amountValue === null ? {} : { maxAmount: amountValue }),
          ...(totalMV === undefined ? {} : { totalManaValue: totalMV }),
          ...(anyOf ? { anyNumber: true as const } : {}),
          ...(shared ? { sharedLandType: true as const } : {}),
          ...(zones === undefined ? {} : { zones }),
          ...(orGraveyard ? { handOrGraveyard: true as const } : {}),
          ...(controlledBy === undefined ? {} : { controlledBy }),
          destinations,
          reveal: reveal.value,
          shuffle: shuffle.value,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** The `searchDestination:` features the search lowering can name, for the dimension test. */
export const SEARCH_NEEDS = [
  'searchDestination:battlefield',
  'searchDestination:hand',
  'searchDestination:graveyard',
  'searchDestination:library',
  'searchDestination:libraryNth',
  'searchDestination:withCounters',
  'searchDestination:exile',
  'searchDestination:cast',
] as const;
