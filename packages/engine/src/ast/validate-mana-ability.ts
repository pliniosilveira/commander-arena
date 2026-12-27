/**
 * Validation of a whole mana ability (CR 605.1a): its costs, what it produces, the effects it
 * carries and the restriction on activating it (CR 602.5b, D-099). It is the mana ability of a card
 * and the one a static `grantAbility` gives. Split from `validate.ts` and `validate-mana.ts`.
 */
import { CARD_TYPES, COLORS } from '../characteristics';
import type { ManaAbility, ObjectFilter } from './types';
import { checkBattlefieldFilter } from './validate-attach';
import { issue, kindOf, type Out } from './validate-base';
import { checkByEffectsAlso, checkManaAbilityAlso, checkManaProduction } from './validate-mana';
import {
  checkCondition,
  checkCosts,
  checkDelayedCast,
  checkDelayedCopy,
  checkEnumList,
  checkFilter,
  checkStateAmount,
  filterSome,
  readsCombatOrSource,
} from './validate-parts';

export function checkManaAbility(a: ManaAbility, path: string, out: Out): void {
  checkCosts(a.cost, `${path}.cost`, out);
  if (a.instance !== undefined) {
    issue(out, `${path}.instance`, 'instance is written by the engine, never by a card');
  }
  // CR 119.4: paying 0 life is no cost, so a life cost of a mana ability names at least 1.
  (Array.isArray(a.cost) ? a.cost : []).forEach((c, i) => {
    if (c?.kind === 'payLife' && Number.isSafeInteger(c.amount) && c.amount < 1) {
      issue(out, `${path}.cost[${i}].amount`, 'life paid must be at least 1');
    }
    // CR 701.9, 118.3, 605.3b: "Discard your hand" takes the whole hand: nothing to choose as it is activated (any other discard is refused in `supported.ts`).
    if (
      c?.kind === 'discard' &&
      c.hand === true &&
      (c.countX !== undefined ||
        c.filter !== undefined ||
        c.named !== undefined ||
        c.sameNameAsControlled !== undefined ||
        c.manaValueOfTarget !== undefined ||
        a.functionsIn === 'hand')
    ) {
      issue(out, `${path}.cost[${i}]`, 'a mana ability discards the whole hand or nothing');
    }
    if (c?.kind === 'sacrifice' && c.count !== undefined) {
      issue(
        out,
        `${path}.cost[${i}].count`,
        'a mana ability sacrifices one permanent: no count (D-133)',
      );
    }
    // CR 118.3, 406.1, 605.3b (Sunken Palace): "Exile seven cards from your graveyard" is a fixed number of cards, chosen as the ability is activated: no X, no mana value of X, one such cost.
    if (c?.kind === 'exileFromGraveyard') {
      if (c.linked !== undefined) {
        issue(
          out,
          `${path}.cost[${i}].linked`,
          'only an activated ability that uses the stack links the cards it exiles',
        );
      }
      if (c.countX !== undefined || c.filter?.manaValueX !== undefined) {
        issue(
          out,
          `${path}.cost[${i}]`,
          'a mana ability exiles a fixed number of cards from the graveyard: no X (an X is announced for a spell or an ability on the stack)',
        );
      }
      if ((a.cost ?? []).filter((o) => o?.kind === 'exileFromGraveyard').length > 1) {
        issue(out, `${path}.cost[${i}]`, 'a mana ability has one cost that exiles cards');
      }
    }
    // CR 118.3, 602.2b (Jhoira of the Ghitu): the exile of cards of the hand is paid as an ability on the stack is activated (`rules/activate.ts`), not by the mana ability payment.
    if (c?.kind === 'exileHandCards') {
      issue(out, `${path}.cost[${i}]`, 'a mana ability cannot exile cards of the hand as a cost');
    }
    if (c?.kind === 'sacrifice' && c.anyNumber !== undefined) {
      issue(
        out,
        `${path}.cost[${i}].anyNumber`,
        'a mana ability sacrifices one permanent: no "any number" (D-491)',
      );
    }
    if (c?.kind === 'mana' && c.onlyChosenColor !== undefined) {
      issue(
        out,
        `${path}.cost[${i}].onlyChosenColor`,
        'spending only mana of the chosen color is a restriction on the cost of an activated ability, not of a mana ability',
      );
    }
    if (
      c?.kind === 'removeCounters' &&
      (c.counter === undefined || c.countX !== undefined || c.fromOne !== undefined)
    ) {
      issue(
        out,
        `${path}.cost[${i}]`,
        'a mana ability takes a named kind of counter off its own permanent: no X, no choice of kind, no single permanent',
      );
    }
    if (c?.kind === 'removeCounters' && c.among !== undefined) {
      issue(
        out,
        `${path}.cost[${i}].among`,
        'a mana ability takes counters off its own permanent: no "from among" (Federation Fleet group D)',
      );
    }
    if (c?.kind === 'tapPermanents' && !(Number.isSafeInteger(c.count) && c.count >= 1)) {
      issue(
        out,
        `${path}.cost[${i}].count`,
        'a mana ability taps a fixed number of permanents besides its source (D-625)',
      );
    }
    if (c?.kind === 'tapPermanents' && (a.cost ?? []).some((o) => o?.kind === 'sacrifice')) {
      issue(
        out,
        `${path}.cost[${i}]`,
        'a mana ability that taps a permanent does not also sacrifice one: the player would name two choices (D-625)',
      );
    }
    if (c?.kind === 'energy' && c.countX !== undefined) {
      issue(
        out,
        `${path}.cost[${i}].countX`,
        'a mana ability pays a fixed number of energy counters: no X (it uses no stack to announce one)',
      );
    }
    if (
      c?.kind === 'sacrifice' &&
      c.countX !== undefined &&
      a.production?.kind !== 'anyOneColorSacrificed'
    ) {
      issue(
        out,
        `${path}.cost[${i}].countX`,
        'a mana ability sacrifices one permanent: no X (it uses no stack to announce one, D-488)',
      );
    }
  });
  // CR 113.6b, 118.3, 605.1a (Simian Spirit Guide): a mana ability that works from the hand has the cost "Exile this card from your hand" and no other; the cost has no meaning
  // anywhere else (a permanent exiles itself with an ordinary activated ability, and a mana ability of a permanent does not).
  const costs = Array.isArray(a.cost) ? a.cost : [];
  const exilesThis = costs.some((c) => c?.kind === 'exileThis');
  if (a.functionsIn !== undefined && a.functionsIn !== 'hand') {
    issue(out, `${path}.functionsIn`, 'a mana ability works from the battlefield or the hand');
  }
  if (a.functionsIn === 'hand') {
    if (costs.length !== 1 || !exilesThis) {
      issue(
        out,
        `${path}.cost`,
        'a mana ability that works from the hand costs only "Exile this card from your hand"',
      );
    }
    if (
      a.putCounter !== undefined ||
      a.toChosenPlayer === true ||
      a.spentRider !== undefined ||
      a.oncePerTurn === true
    ) {
      issue(
        out,
        `${path}.functionsIn`,
        'a mana ability that works from the hand has no counter, chosen player, rider or limit of its own: the card is gone once it is used',
      );
    }
  } else if (exilesThis) {
    issue(
      out,
      `${path}.cost`,
      'only a mana ability that works from the hand exiles its own card as a cost',
    );
  }
  if (a.asInstant !== undefined && a.asInstant !== true) {
    issue(out, `${path}.asInstant`, 'asInstant is true or left out');
  }
  checkManaProduction(a.production, `${path}.production`, out);
  // CR 605.3b, 202.3, 701.21a (Illuminor Szeras): "Add an amount of {B} equal to the sacrificed creature's mana value" counts the one permanent the cost sacrifices, a kind of
  // permanent (not the permanent itself, which the mana is not read from), so each needs the other.
  if (a.production?.kind === 'perSacrificedManaValue') {
    const gives = (Array.isArray(a.cost) ? a.cost : []).filter((c) => c?.kind === 'sacrifice');
    const [only] = gives;
    if (
      gives.length !== 1 ||
      only?.kind !== 'sacrifice' ||
      'kind' in only.what ||
      a.toChosenPlayer === true ||
      a.instead !== undefined ||
      a.putCounter !== undefined
    ) {
      issue(
        out,
        `${path}.production`,
        'mana for the mana value of the sacrificed permanent needs one cost that sacrifices a kind of permanent, and no other choice: no chosen player, replacing production or counter',
      );
    }
  }
  // Food Chain (CR 406.1, 605.3b): the mana value of the exiled permanent and the cost that exiles one permanent need each other, and no other choice goes with them.
  const exiles = (Array.isArray(a.cost) ? a.cost : []).filter((c) => c?.kind === 'exilePermanent');
  if (
    (a.production?.kind === 'perExiledManaValue') !== exiles.length > 0 ||
    (exiles.length > 0 &&
      (exiles.length > 1 ||
        (a.cost ?? []).some((c) => c?.kind === 'sacrifice' || c?.kind === 'tapPermanents') ||
        a.toChosenPlayer === true ||
        a.instead !== undefined ||
        a.putCounter !== undefined))
  ) {
    issue(
      out,
      `${path}.production`,
      'mana for the mana value of the exiled permanent needs one cost that exiles a permanent, and no other choice',
    );
  }
  // CR 107.3, 605.3b (Hazel of the Rootbloom): the X of "Add X mana in any combination of colors" is the number of permanents the one "Tap X untapped ..." cost taps, so each
  // needs the other; that cost does not come with a choice of another kind (a sacrifice, a single permanent to tap, a counter) or a production that replaces its own.
  const tapsX = (Array.isArray(a.cost) ? a.cost : []).filter((c) => c?.kind === 'tapPermanentsX');
  if (tapsX.length > 1) {
    issue(out, `${path}.cost`, 'a mana ability taps X permanents in one cost only');
  }
  if (tapsX.length === 1 && a.production?.kind !== 'anyCombinationTapped') {
    issue(
      out,
      `${path}.production`,
      'a cost that taps X permanents is paired with the production of X mana in any combination of colors',
    );
  }
  if (a.production?.kind === 'anyCombinationTapped' && tapsX.length !== 1) {
    issue(
      out,
      `${path}.cost`,
      'the production of X mana in any combination of colors needs the cost that taps X permanents',
    );
  }
  if (
    tapsX.length > 0 &&
    ((a.cost ?? []).some(
      (c) => c?.kind === 'sacrifice' || c?.kind === 'tapPermanents' || c?.kind === 'removeCounters',
    ) ||
      a.instead !== undefined ||
      a.putCounter !== undefined)
  ) {
    issue(
      out,
      `${path}.cost`,
      'a mana ability that taps X permanents has no other choice to make: no sacrifice, other tap cost, counters or replacing production',
    );
  }
  // CR 107.3, 605.3b (Springjack Pasture): "Add X mana of any one color" counts the permanents the one "Sacrifice X ..." cost gives up, so each needs the other and no other choice comes with it.
  const sacrificesX = (Array.isArray(a.cost) ? a.cost : []).filter(
    (c) => c?.kind === 'sacrifice' && c.countX === true,
  );
  const paired = a.production?.kind === 'anyOneColorSacrificed';
  if (
    (paired || sacrificesX.length > 0) &&
    !(
      paired &&
      sacrificesX.length === 1 &&
      (a.cost ?? []).every((c) => c?.kind === 'tap' || c === sacrificesX[0]) &&
      sacrificesX[0]?.kind === 'sacrifice' &&
      !('kind' in sacrificesX[0].what) &&
      a.instead === undefined &&
      a.putCounter === undefined &&
      a.toChosenPlayer === undefined
    )
  ) {
    issue(
      out,
      `${path}.production`,
      'the production of X mana of one color goes with one cost that sacrifices X permanents of a kind, and {T}',
    );
  }
  // CR 605.1a, 608.2d (Victory Chimes): the mana of a player of the controller's choice is plain: a fixed amount of mana or one mana of any color, nothing that reads the source or changes it.
  if (a.toChosenPlayer !== undefined) {
    const kind = a.production?.kind;
    if (a.toChosenPlayer !== true)
      issue(out, `${path}.toChosenPlayer`, 'toChosenPlayer is true or absent');
    if (kind !== 'fixed' && !(kind === 'anyColor')) {
      issue(
        out,
        `${path}.production`,
        'a mana ability that gives its mana to a chosen player makes fixed mana or one mana of any color',
      );
    }
    if (
      a.also !== undefined ||
      a.putCounter !== undefined ||
      a.instead !== undefined ||
      a.spendOnly !== undefined ||
      a.spentRider !== undefined ||
      (a.cost ?? []).some((c) => c?.kind === 'sacrifice' || c?.kind === 'tapPermanents')
    ) {
      issue(
        out,
        path,
        'a mana ability that gives its mana to a chosen player has no other effect, replacing production, spending rule or choice of cost',
      );
    }
  }
  // CR 118.3, 122.1, 605.3b (Mage-Ring Network): the count of "Add {C} for each storage counter removed this way" is what the one cost "Remove any number of storage counters" of
  // the same ability removes, so each needs the other, and the counters are those of the cost; no other cost or production touches counters or makes another choice.
  const removesAny = (Array.isArray(a.cost) ? a.cost : []).filter(
    (c) => c?.kind === 'removeCountersAnyNumber',
  );
  if (removesAny.length > 1) {
    issue(out, `${path}.cost`, 'a mana ability removes any number of counters in one cost only');
  }
  // Crucible of the Spirit Dragon: "Remove X storage counters ...: Add X mana in any combination of colors" pairs the same cost with `anyCombinationRemoved`.
  const production = a.production;
  const countedKind =
    production?.kind === 'perCounterRemoved' || production?.kind === 'anyCombinationRemoved'
      ? production
      : null;
  if (removesAny.length === 1 && countedKind === null) {
    issue(
      out,
      `${path}.production`,
      'a cost that removes any number of counters is paired with the production of mana for each counter removed',
    );
  }
  if (
    countedKind !== null &&
    removesAny.length === 1 &&
    removesAny[0]?.kind === 'removeCountersAnyNumber' &&
    removesAny[0].counter !== countedKind.counter
  ) {
    issue(
      out,
      `${path}.production.counter`,
      'the mana is made for each counter of the kind the cost removes',
    );
  }
  if (countedKind !== null && removesAny.length !== 1) {
    issue(
      out,
      `${path}.cost`,
      'the production of mana for each counter removed needs the cost that removes any number of counters',
    );
  }
  if (
    removesAny.length > 0 &&
    ((a.cost ?? []).some(
      (c) =>
        c?.kind === 'sacrifice' ||
        c?.kind === 'tapPermanents' ||
        c?.kind === 'removeCounters' ||
        c?.kind === 'putCounters',
    ) ||
      a.instead !== undefined ||
      a.putCounter !== undefined)
  ) {
    issue(
      out,
      `${path}.cost`,
      'a mana ability that removes any number of counters has no other choice to make: no sacrifice, other tap cost, counters or replacing production',
    );
  }
  if (a.production?.kind === 'producedType') {
    issue(
      out,
      `${path}.production`,
      'one mana of a type a permanent produced is only the effect of a "tapped for mana" triggered mana ability (CR 605.1b), not what a mana ability makes',
    );
  }
  // CR 605.1a, 605.3b: "Add {C} for each charge counter on this artifact" (Elementalist's Palette), "Add {U} for each artifact you control" (Uthros, Titanic Godcore): the count is read as the
  // ability is activated and is what the game says then (a count, the counters on this permanent, ...): no target, no X and no earlier instruction to read. A cost that gives a permanent
  // up or takes counters off could change what it counts, so the two are not combined.
  if (a.production?.kind === 'fixed' && a.production.times !== undefined) {
    // "Add an amount of {G} equal to this creature's power" (CR 605.1a): the power of this permanent, read as the ability is activated.
    const times = a.production.times;
    if (typeof times === 'object' && times !== null && times.kind === 'powerOf') {
      if (kindOf(times.of) !== 'this') {
        issue(
          out,
          `${path}.production.times.of`,
          'a mana ability reads the power of this permanent only',
        );
      }
    } else {
      checkStateAmount(times, `${path}.production.times`, out, 'the mana a mana ability makes');
    }
    if (
      (a.cost ?? []).some(
        (c) => c?.kind === 'sacrifice' || c?.kind === 'removeCounters' || c?.kind === 'putCounters',
      )
    ) {
      issue(
        out,
        `${path}.production.times`,
        'the count is read before the costs are paid: no cost that gives up a permanent or takes counters off',
      );
    }
  }
  // D-650: the mana that stays through steps and phases is the mana of a spell or a triggered ability's instruction; a mana ability's mana empties as any mana does.
  if (
    a.production?.kind === 'fixed' &&
    (a.production.staysUntilEndOfTurn !== undefined ||
      a.production.staysUntilEndOfCombat !== undefined)
  ) {
    issue(
      out,
      `${path}.production.staysUntilEndOfTurn`,
      'the mana of a mana ability empties as steps and phases end',
    );
  }
  // "Add X mana of any one color, where X is this creature's power": an amount the game says now, read for the permanent itself (CR 605.1a: no X, no target).
  if (a.production?.kind === 'anyColorAmount' || a.production?.kind === 'anyCombinationAmount') {
    const amount = a.production.amount;
    if (typeof amount === 'object' && amount !== null && amount.kind === 'powerOf') {
      if (kindOf(amount.of) !== 'this') {
        issue(
          out,
          `${path}.production.amount.of`,
          'a mana ability reads the power of this permanent only',
        );
      }
    } else if (typeof amount === 'object' && amount !== null && amount.kind === 'lifeTotalOf') {
      // CR 119.1, 605.1a (Sanctum of the Sun): "where X is your life total": the life of the controller as the ability is activated, nothing else of the game.
      if (kindOf(amount.player) !== 'you') {
        issue(
          out,
          `${path}.production.amount.player`,
          'a mana ability reads the life total of its controller only',
        );
      }
      if ((a.cost ?? []).some((c) => c?.kind === 'payLife')) {
        issue(
          out,
          `${path}.production.amount`,
          'the life total is read before the costs are paid: no cost that pays life',
        );
      }
    } else {
      checkStateAmount(amount, `${path}.production.amount`, out, 'the mana a mana ability makes');
    }
    // CR 113.7a, 605.3b (Glittering Stockpile): giving up this permanent leaves the counters on it as they were, so an amount that counts only those may be combined with it.
    const ownCounters =
      typeof amount === 'object' &&
      amount !== null &&
      amount.kind === 'countersOn' &&
      kindOf(amount.of) === 'this';
    if (
      (a.cost ?? []).some(
        (c) =>
          (c?.kind === 'sacrifice' && !(ownCounters && kindOf(c.what) === 'this')) ||
          c?.kind === 'removeCounters' ||
          c?.kind === 'putCounters',
      )
    ) {
      issue(
        out,
        `${path}.cost`,
        'the amount is counted before the costs are paid: no cost that gives up a permanent or takes counters off',
      );
    }
  }
  // "For each color among permanents you control, add one mana of that color." (CR 105.2): the colors among the battlefield permanents a filter matches, counted before the costs are paid.
  if (a.production?.kind === 'eachColorAmong') {
    const filter = a.production.filter;
    if (filter === undefined || filter === null) {
      issue(out, `${path}.production.filter`, 'eachColorAmong needs a filter');
    } else {
      checkBattlefieldFilter(filter, `${path}.production.filter`, out);
      if (
        filterSome(
          filter,
          (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.production.filter`,
          'eachColorAmong cannot read the combat, the source power, power or toughness',
        );
      }
    }
    if (
      (a.cost ?? []).some(
        (c) => c?.kind === 'sacrifice' || c?.kind === 'removeCounters' || c?.kind === 'putCounters',
      )
    ) {
      issue(
        out,
        `${path}.cost`,
        'the colors are counted before the costs are paid: no cost that gives up a permanent or takes counters off',
      );
    }
  }
  if (a.oncePerTurn !== undefined && a.oncePerTurn !== true) {
    issue(out, `${path}.oncePerTurn`, 'oncePerTurn must be true');
  }
  // CR 605.3b, 122.6 (Empowered Autogenerator, Glittering Stockpile): the counters the ability puts on its own permanent before its mana is added, so that an amount counts after them; a
  // production that counts nothing is not told apart from putting them after the mana.
  if (a.putCounter !== undefined) {
    if (typeof a.putCounter.counter !== 'string' || a.putCounter.counter === '') {
      issue(out, `${path}.putCounter.counter`, 'the kind of counter is a name');
    }
    if (!Number.isSafeInteger(a.putCounter.count) || a.putCounter.count < 1) {
      issue(out, `${path}.putCounter.count`, 'count must be a positive integer');
    }
  }
  if (a.production?.kind === 'anyColorAmong') {
    // CR 106.1b: the cards whose colors are looked at; the filter reads a zone and what the objects are, nothing of the combat, a target or X.
    const filter = a.production.filter as ObjectFilter | undefined | null;
    if (filter === undefined || filter === null) {
      issue(out, `${path}.production.filter`, 'anyColorAmong needs a filter for the objects');
    } else {
      checkFilter(filter, `${path}.production.filter`, out);
      if (filterSome(filter, (f) => f.stackKind !== undefined || f.zone === 'stack')) {
        issue(
          out,
          `${path}.production.filter.zone`,
          'the stack has no cards to read colors from here',
        );
      }
    }
    // The colors are read before the costs are paid (CR 605.3a), so a cost that gives up a permanent could change them.
    if ((a.cost ?? []).some((c) => c?.kind === 'sacrifice')) {
      issue(
        out,
        `${path}.cost`,
        'the colors are read before the costs are paid: no cost that gives up a permanent',
      );
    }
  }
  if (a.production?.kind === 'couldProduce') {
    // The permanents whose mana is looked at are on the battlefield (CR 106.7).
    if (a.production.lands === undefined || a.production.lands === null) {
      issue(out, `${path}.production.lands`, 'couldProduce needs a filter for the permanents');
    } else {
      checkBattlefieldFilter(a.production.lands, `${path}.production.lands`, out);
    }
  }
  if (a.production?.kind === 'byEffects' && (a.also === undefined || a.also.length === 0)) {
    issue(
      out,
      `${path}.also`,
      'a mana ability that makes its mana by effects needs the effects (also)',
    );
  }
  if (a.also !== undefined) {
    if (!Array.isArray(a.also) || a.also.length === 0) {
      issue(out, `${path}.also`, 'also must be a non-empty list when present');
    } else {
      a.also.forEach((e, i) => {
        // CR 603.7, 605.1a (Brass Infiniscope): the delayed trigger a mana ability creates is checked as that of any effect.
        if (e?.kind === 'delayedCast') {
          checkDelayedCast(
            e,
            `${path}.also[${i}]`,
            {
              owner: 'ability',
              targets: new Map(),
              xAllowed: false,
              checkAbility: () => undefined,
              checkContinuous: () => undefined,
              checkEffectExt: () => false,
            },
            out,
          );
          return;
        }
        // Magus Lucea Kane (CR 603.7, 605.1a, 707.10): the delayed copy of the next spell or ability with {X} in its cost.
        if (e?.kind === 'delayedCopy') {
          checkDelayedCopy(e, `${path}.also[${i}]`, out);
          return;
        }
        // Altar of the Pantheon (CR 605.1a, 608.2c): "If you control a God, you gain 1 life.": your own life gain, made conditional by a test on the game. The planner reads no mana
        // from it, and no life it could lose, so only gaining life or sacrificing the permanent itself is allowed; no "otherwise".
        if (e?.kind === 'conditional') {
          if (a.production?.kind === 'byEffects') {
            issue(
              out,
              `${path}.also[${i}]`,
              'a conditional extra effect goes with a mana ability that makes mana itself',
            );
          }
          checkCondition(e.condition, `${path}.also[${i}].condition`, out);
          if (e.else !== undefined) {
            issue(
              out,
              `${path}.also[${i}].else`,
              'a conditional extra effect of a mana ability has no "otherwise"',
            );
          }
          // Remote Farm (CR 605.1a, 701.21a): "If there are no depletion counters on ~, sacrifice it.": the permanent itself, which needs no target and no decision.
          if (e.effect?.kind === 'sacrifice') {
            if (
              kindOf(e.effect.objects) !== 'this' ||
              e.effect.player !== undefined ||
              e.effect.byController !== undefined ||
              e.effect.exploit !== undefined ||
              a.functionsIn !== undefined
            ) {
              issue(
                out,
                `${path}.also[${i}].effect`,
                'a conditional sacrifice of a mana ability sacrifices its own permanent',
              );
            }
          } else if (e.effect?.kind !== 'gainLife') {
            issue(
              out,
              `${path}.also[${i}].effect`,
              'a conditional extra effect of a mana ability gains life for you or sacrifices its own permanent',
            );
          } else {
            checkManaAbilityAlso(e.effect, `${path}.also[${i}].effect`, out);
          }
          return;
        }
        if (a.production?.kind === 'byEffects') {
          checkByEffectsAlso(e, `${path}.also[${i}]`, out);
        } else if (
          // Springjack Pasture: "You gain X life", X the permanents the cost sacrificed.
          a.production?.kind === 'anyOneColorSacrificed' &&
          e?.kind === 'gainLife' &&
          kindOf(e.amount) === 'sacrificedAsCost'
        ) {
          checkManaAbilityAlso({ ...e, amount: 1 }, `${path}.also[${i}]`, out);
        } else {
          checkManaAbilityAlso(e, `${path}.also[${i}]`, out);
        }
      });
    }
  }
  if (a.activateOnlyIf !== undefined) {
    checkCondition(a.activateOnlyIf, `${path}.activateOnlyIf`, out);
  }
  // D-149: "Spend this mana only to cast an Angel spell": the card types and creature types of the spells it may pay for.
  if (a.spendOnly !== undefined) {
    const only = a.spendOnly;
    if (only === null || typeof only !== 'object') {
      issue(out, `${path}.spendOnly`, 'spendOnly names the types and subtypes of the spells');
    } else {
      if (only.typesOrSubtypes !== undefined) {
        if (only.typesOrSubtypes !== true) {
          issue(
            out,
            `${path}.spendOnly.typesOrSubtypes`,
            'typesOrSubtypes must be true when present',
          );
        }
        if (
          only.types === undefined ||
          only.subtypes === undefined ||
          only.notTypes !== undefined ||
          only.chosenType !== undefined ||
          only.qualities !== undefined ||
          only.alsoAbilities !== undefined
        ) {
          issue(
            out,
            `${path}.spendOnly.typesOrSubtypes`,
            'typesOrSubtypes needs both types and subtypes and goes with nothing else',
          );
        }
      }
      if (only.xCost !== undefined && only.xCost !== true) {
        issue(out, `${path}.spendOnly.xCost`, 'xCost must be true when present');
      }
      if (only.abilitiesOnly !== undefined && only.abilitiesOnly !== true) {
        issue(out, `${path}.spendOnly.abilitiesOnly`, 'abilitiesOnly must be true when present');
      }
      if (
        only.abilitiesOnly === true &&
        (only.types !== undefined ||
          only.subtypes !== undefined ||
          only.chosenType !== undefined ||
          only.alsoAbilities !== undefined ||
          only.qualities !== undefined ||
          only.xCost !== undefined)
      ) {
        issue(out, `${path}.spendOnly`, 'spendOnly abilitiesOnly names nothing else');
      }
      if (
        only.xCost === true &&
        (only.types !== undefined ||
          only.subtypes !== undefined ||
          only.chosenType !== undefined ||
          only.alsoAbilities !== undefined ||
          only.qualities !== undefined)
      ) {
        issue(out, `${path}.spendOnly`, 'spendOnly xCost names no types, subtypes or qualities');
      }
      if (only.qualities !== undefined) {
        if (!Array.isArray(only.qualities) || only.qualities.length === 0) {
          issue(
            out,
            `${path}.spendOnly.qualities`,
            'qualities must be a non-empty list when present',
          );
        } else {
          if (only.chosenType === true) {
            issue(
              out,
              `${path}.spendOnly`,
              'spendOnly names qualities or the chosen type, not both',
            );
          }
          only.qualities.forEach((q, i) => {
            const ok =
              q?.kind === 'hasX' ||
              (q?.kind === 'manaValueAtLeast' && Number.isSafeInteger(q.value) && q.value >= 1);
            if (!ok) {
              issue(
                out,
                `${path}.spendOnly.qualities[${i}]`,
                'a quality is hasX or manaValueAtLeast of a whole number from 1',
              );
            }
          });
        }
      }
      // Issue 144 (Throne of Eldraine): "monocolored spells of that color" stands alone.
      if (only.monocoloredChosen !== undefined && only.monocoloredChosen !== true) {
        issue(
          out,
          `${path}.spendOnly.monocoloredChosen`,
          'monocoloredChosen must be true when present',
        );
      }
      if (
        only.monocoloredChosen === true &&
        (only.types !== undefined ||
          only.subtypes !== undefined ||
          only.chosenType !== undefined ||
          only.alsoAbilities !== undefined ||
          only.qualities !== undefined ||
          only.xCost !== undefined)
      ) {
        issue(out, `${path}.spendOnly`, 'spendOnly monocoloredChosen names nothing else');
      }
      // CR 106.6 (Jegantha, the Wellspring): "This mana can't be spent to pay generic mana costs" stands alone.
      if (only.notGeneric !== undefined && only.notGeneric !== true) {
        issue(out, `${path}.spendOnly.notGeneric`, 'notGeneric must be true when present');
      }
      if (
        only.notGeneric === true &&
        (only.types !== undefined ||
          only.subtypes !== undefined ||
          only.chosenType !== undefined ||
          only.alsoAbilities !== undefined ||
          only.qualities !== undefined ||
          only.xCost !== undefined ||
          only.abilitiesOnly !== undefined ||
          only.monocoloredChosen !== undefined)
      ) {
        issue(out, `${path}.spendOnly`, 'spendOnly notGeneric names nothing else');
      }
      // Issue 102 (Lord of the Forsaken): "a spell from your graveyard" stands alone.
      if (only.fromGraveyard !== undefined && only.fromGraveyard !== true) {
        issue(out, `${path}.spendOnly.fromGraveyard`, 'fromGraveyard must be true when present');
      }
      if (
        only.fromGraveyard === true &&
        (only.types !== undefined ||
          only.subtypes !== undefined ||
          only.chosenType !== undefined ||
          only.alsoAbilities !== undefined ||
          only.qualities !== undefined ||
          only.xCost !== undefined ||
          only.abilitiesOnly !== undefined ||
          only.monocoloredChosen !== undefined)
      ) {
        issue(out, `${path}.spendOnly`, 'spendOnly fromGraveyard names nothing else');
      }
      // CR 105.2c, 106.6 (Shrine of the Forsaken Gods): "colorless spells" stands alone, or (issue 115, Eldrazi Temple) goes with the subtypes of "colorless Eldrazi spells" and
      // the abilities of the permanents of "or activate abilities of colorless Eldrazi".
      if (only.colorless !== undefined && only.colorless !== true) {
        issue(out, `${path}.spendOnly.colorless`, 'colorless must be true when present');
      }
      if (
        only.colorless === true &&
        (only.types !== undefined ||
          only.notTypes !== undefined ||
          (only.subtypes === undefined && only.alsoAbilities !== undefined) ||
          only.chosenType !== undefined ||
          only.typesOrSubtypes !== undefined ||
          only.qualities !== undefined ||
          only.xCost !== undefined ||
          only.abilitiesOnly !== undefined ||
          only.monocoloredChosen !== undefined ||
          only.notGeneric !== undefined ||
          only.fromGraveyard !== undefined ||
          only.notOwned !== undefined ||
          only.turnFaceUp !== undefined)
      ) {
        issue(
          out,
          `${path}.spendOnly`,
          'spendOnly colorless names nothing else but subtypes and their abilities',
        );
      }
      // CR 105.2b, 106.6 (Obsidian Obelisk): "a multicolored spell" stands alone.
      if (only.multicolored !== undefined) {
        if (only.multicolored !== true) {
          issue(out, `${path}.spendOnly.multicolored`, 'multicolored must be true when present');
        } else if (Object.keys(only).some((k) => k !== 'multicolored')) {
          issue(out, `${path}.spendOnly`, 'spendOnly multicolored names nothing else');
        }
      }
      // Issue 115 (Corrupted Crossroads, CR 702.114a): "a spell with devoid" stands alone.
      if (only.devoid !== undefined) {
        if (only.devoid !== true) {
          issue(out, `${path}.spendOnly.devoid`, 'devoid must be true when present');
        } else if (Object.keys(only).some((k) => k !== 'devoid')) {
          issue(out, `${path}.spendOnly`, 'spendOnly devoid names nothing else');
        }
      }
      // CR 106.6, 205.4a (Plaza of Heroes): "a legendary spell" stands alone.
      if (only.legendary !== undefined) {
        if (only.legendary !== true) {
          issue(out, `${path}.spendOnly.legendary`, 'legendary must be true when present');
        } else if (Object.keys(only).some((k) => k !== 'legendary')) {
          issue(out, `${path}.spendOnly`, 'spendOnly legendary names nothing else');
        }
      }
      // CR 106.6, 108.3 (Thieving Varmint): "spells you don't own" stands alone.
      if (only.notOwned !== undefined && only.notOwned !== true) {
        issue(out, `${path}.spendOnly.notOwned`, 'notOwned must be true when present');
      }
      if (
        only.notOwned === true &&
        (only.types !== undefined ||
          only.subtypes !== undefined ||
          only.chosenType !== undefined ||
          only.alsoAbilities !== undefined ||
          only.qualities !== undefined ||
          only.xCost !== undefined ||
          only.abilitiesOnly !== undefined ||
          only.monocoloredChosen !== undefined ||
          only.notGeneric !== undefined ||
          only.fromGraveyard !== undefined)
      ) {
        issue(out, `${path}.spendOnly`, 'spendOnly notOwned names nothing else');
      }
      // CR 106.6, 903.3 (Queen's Diamond): "your commander" stands alone.
      if (only.commander !== undefined) {
        if (only.commander !== true) {
          issue(out, `${path}.spendOnly.commander`, 'commander must be true when present');
        } else if (Object.keys(only).some((k) => k !== 'commander')) {
          issue(out, `${path}.spendOnly`, 'spendOnly commander names nothing else');
        }
      }
      // CR 106.6, 701.40b (Overgrown Zealot): "to turn permanents face up" stands alone.
      if (only.turnFaceUp !== undefined && only.turnFaceUp !== true) {
        issue(out, `${path}.spendOnly.turnFaceUp`, 'turnFaceUp must be true when present');
      }
      if (
        only.turnFaceUp === true &&
        (only.types !== undefined ||
          only.notTypes !== undefined ||
          only.subtypes !== undefined ||
          only.chosenType !== undefined ||
          only.alsoAbilities !== undefined ||
          only.qualities !== undefined ||
          only.xCost !== undefined ||
          only.abilitiesOnly !== undefined ||
          only.monocoloredChosen !== undefined ||
          only.notGeneric !== undefined ||
          only.fromGraveyard !== undefined ||
          only.notOwned !== undefined)
      ) {
        issue(out, `${path}.spendOnly`, 'spendOnly turnFaceUp names nothing else');
      }
      // CR 106.6, 116.2h, 702.143a (Niko Defies Destiny): "to foretell cards or cast spells that have foretell" stands alone.
      if (only.foretell !== undefined) {
        if (only.foretell !== true) {
          issue(out, `${path}.spendOnly.foretell`, 'foretell must be true when present');
        } else if (Object.keys(only).some((k) => k !== 'foretell')) {
          issue(out, `${path}.spendOnly`, 'spendOnly foretell names nothing else');
        }
      }
      // CR 106.6 (Powerstone): "can't be spent to cast a nonartifact spell" names the card types a spell needs and stands alone.
      if (only.noSpellsWithout !== undefined) {
        if (!Array.isArray(only.noSpellsWithout) || only.noSpellsWithout.length === 0) {
          issue(
            out,
            `${path}.spendOnly.noSpellsWithout`,
            'noSpellsWithout must be a non-empty list of card types',
          );
        } else {
          checkEnumList(
            out,
            `${path}.spendOnly.noSpellsWithout`,
            only.noSpellsWithout,
            CARD_TYPES,
            'card type',
          );
        }
        if (Object.keys(only).some((k) => k !== 'noSpellsWithout')) {
          issue(out, `${path}.spendOnly`, 'spendOnly noSpellsWithout names nothing else');
        }
      }
      if (only.anySpell !== undefined) {
        if (only.anySpell !== true) {
          issue(out, `${path}.spendOnly.anySpell`, 'anySpell must be true when present');
        } else if (Object.keys(only).some((k) => k !== 'anySpell')) {
          issue(out, `${path}.spendOnly`, 'spendOnly anySpell names nothing else');
        }
      }
      // Nardole (CR 106.6, 205.2a): "cast noncreature spells": the card types the spell must not have, and nothing else.
      if (
        only.notTypes !== undefined &&
        (!Array.isArray(only.notTypes) ||
          only.notTypes.length === 0 ||
          Object.keys(only).length !== 1)
      ) {
        issue(out, `${path}.spendOnly.notTypes`, 'notTypes is a list of card types alone');
      } else if (only.notTypes !== undefined) {
        checkEnumList(out, `${path}.spendOnly.notTypes`, only.notTypes, CARD_TYPES, 'card type');
      }
      if (
        only.notTypes === undefined &&
        only.types === undefined &&
        only.subtypes === undefined &&
        only.noSpellsWithout === undefined &&
        only.anySpell !== true &&
        only.turnFaceUp !== true &&
        only.foretell !== true &&
        only.fromGraveyard !== true &&
        only.notOwned !== true &&
        only.commander !== true &&
        only.colorless !== true &&
        only.devoid !== true &&
        only.legendary !== true &&
        only.multicolored !== true &&
        only.chosenType !== true &&
        only.qualities === undefined &&
        only.xCost !== true &&
        only.abilitiesOnly !== true &&
        only.monocoloredChosen !== true &&
        only.notGeneric !== true
      ) {
        issue(out, `${path}.spendOnly`, 'spendOnly names at least one type or subtype');
      }
      // Issue 199: "of the chosen type" stands in for the subtypes.
      if (only.chosenType !== undefined && only.chosenType !== true) {
        issue(out, `${path}.spendOnly.chosenType`, 'chosenType must be true when present');
      }
      if (only.chosenType === true && only.subtypes !== undefined) {
        issue(out, `${path}.spendOnly`, 'spendOnly names subtypes or the chosen type, not both');
      }
      // The Ringhart Crest (CR 106.6, 205.4): "... or a legendary creature spell" goes with the card types and the chosen type, and nothing else.
      if (only.orLegendary !== undefined) {
        if (only.orLegendary !== true) {
          issue(out, `${path}.spendOnly.orLegendary`, 'orLegendary must be true when present');
        }
        if (
          only.types === undefined ||
          only.chosenType !== true ||
          only.subtypes !== undefined ||
          only.notTypes !== undefined ||
          only.typesOrSubtypes !== undefined ||
          only.qualities !== undefined ||
          only.alsoAbilities !== undefined
        ) {
          issue(
            out,
            `${path}.spendOnly.orLegendary`,
            'orLegendary needs types and chosenType and goes with nothing else',
          );
        }
      }
      // D-151: "... or activate abilities of Dragons".
      if (only.alsoAbilities !== undefined && only.alsoAbilities !== true) {
        issue(out, `${path}.spendOnly.alsoAbilities`, 'alsoAbilities must be true when present');
      }
      // CR 106.6: "... or activate an ability": any ability, with card types alone.
      if (only.alsoAnyAbility !== undefined) {
        const others = Object.keys(only).filter((k) => k !== 'alsoAnyAbility' && k !== 'types');
        if (only.alsoAnyAbility !== true) {
          issue(
            out,
            `${path}.spendOnly.alsoAnyAbility`,
            'alsoAnyAbility must be true when present',
          );
        } else if (only.types === undefined || others.length > 0) {
          issue(
            out,
            `${path}.spendOnly.alsoAnyAbility`,
            'alsoAnyAbility needs types and goes with nothing else',
          );
        }
      }
      // Issue 115 (CR 109.2): "abilities of colorless Eldrazi" are the abilities of permanents, said only with `alsoAbilities`.
      if (only.abilitiesOfPermanents !== undefined) {
        if (only.abilitiesOfPermanents !== true) {
          issue(
            out,
            `${path}.spendOnly.abilitiesOfPermanents`,
            'abilitiesOfPermanents must be true when present',
          );
        } else if (only.alsoAbilities !== true) {
          issue(
            out,
            `${path}.spendOnly.abilitiesOfPermanents`,
            'abilitiesOfPermanents needs alsoAbilities',
          );
        }
      }
      checkEnumList(out, `${path}.spendOnly.types`, only.types, CARD_TYPES, 'card type');
      if (only.subtypes !== undefined) {
        if (!Array.isArray(only.subtypes) || only.subtypes.length === 0) {
          issue(
            out,
            `${path}.spendOnly.subtypes`,
            'subtypes must be a non-empty list when present',
          );
        } else {
          only.subtypes.forEach((t, i) => {
            if (typeof t !== 'string' || t === '') {
              issue(out, `${path}.spendOnly.subtypes[${i}]`, 'a subtype is a name');
            }
          });
        }
      }
    }
  }
  // D-151: "If that mana is spent on a Dragon creature spell, it gains haste until end of turn": the spells it names and what it grants.
  if (a.spentRider !== undefined) {
    const rider = a.spentRider;
    if (rider === null || typeof rider !== 'object') {
      issue(out, `${path}.spentRider`, 'spentRider names the spells and what it grants');
    } else {
      const scry = rider.grants;
      if (
        scry !== 'haste' &&
        // CR 101.2 (Delighted Halfling, Cavern of Souls): "and that spell can't be countered".
        scry !== 'uncounterable' &&
        !(
          typeof scry === 'object' &&
          scry !== null &&
          (('scry' in scry && Number.isInteger(scry.scry) && scry.scry >= 1) ||
            ('scryCommanderCasts' in scry && scry.scryCommanderCasts === true) ||
            ('countersCommanderCasts' in scry && scry.countersCommanderCasts === true) ||
            ('counters' in scry && Number.isInteger(scry.counters) && scry.counters >= 1) ||
            // D-328: "copy that spell" with or without "you may choose new targets for the copy".
            ('copySpell' in scry && (scry.copySpell === 'may' || scry.copySpell === 'no')) ||
            // Issue 121 (Forger's Foundry): "you may exile that spell instead of putting it into its owner's graveyard as it resolves".
            ('exileLinked' in scry && scry.exileLinked === true))
        )
      ) {
        issue(
          out,
          `${path}.spentRider.grants`,
          'a rider is haste, "can\'t be countered", a scry of one or more, a scry or counters of the times the commander was cast, a copy of the spell or the exile of the spell',
        );
      }
      // Sunken Palace (CR 707.10): "to cast a spell or activate an ability, copy that spell or ability": any spell, and an ability, only for the copy.
      if (rider.orAbility !== undefined) {
        const copies =
          typeof rider.grants === 'object' && rider.grants !== null && 'copySpell' in rider.grants;
        if (rider.orAbility !== true || !copies) {
          issue(
            out,
            `${path}.spentRider.orAbility`,
            'orAbility is true, with a rider that copies the spell or ability',
          );
        }
        if (
          rider.spells !== null &&
          typeof rider.spells === 'object' &&
          Object.keys(rider.spells).length > 0
        ) {
          issue(
            out,
            `${path}.spentRider.spells`,
            'a rider for a spell or an ability names no kind of spell: any spell',
          );
        }
      }
      if (rider.spells === null || typeof rider.spells !== 'object') {
        issue(out, `${path}.spentRider.spells`, 'spells names the card types and subtypes');
      } else {
        if (
          rider.orAbility !== true &&
          // CR 101.2 (Delighted Halfling, Cavern of Souls): the spells of an `uncounterable` rider are the ones the mana's own `spendOnly` names.
          rider.grants !== 'uncounterable' &&
          rider.spells.types === undefined &&
          rider.spells.subtypes === undefined &&
          rider.spells.sharesTypeWithCommander !== true &&
          rider.spells.commander !== true &&
          rider.spells.colors === undefined
        ) {
          issue(out, `${path}.spentRider.spells`, 'the spells have at least one type or subtype');
        }
        if (
          rider.spells.sharesTypeWithCommander !== undefined &&
          rider.spells.sharesTypeWithCommander !== true
        ) {
          issue(out, `${path}.spentRider.spells.sharesTypeWithCommander`, 'only true is allowed');
        }
        if (rider.spells.commander !== undefined && rider.spells.commander !== true) {
          issue(out, `${path}.spentRider.spells.commander`, 'only true is allowed');
        }
        // Issue 121: "with mana value 3 or less": a whole number of 0 or more.
        if (
          rider.spells.manaValueAtMost !== undefined &&
          (!Number.isSafeInteger(rider.spells.manaValueAtMost) || rider.spells.manaValueAtMost < 0)
        ) {
          issue(
            out,
            `${path}.spentRider.spells.manaValueAtMost`,
            'manaValueAtMost is a whole number of 0 or more',
          );
        }
        checkEnumList(
          out,
          `${path}.spentRider.spells.types`,
          rider.spells.types,
          CARD_TYPES,
          'card type',
        );
        // D-328: "a red instant or sorcery spell": the colors of the spell, one or more of the five.
        checkEnumList(
          out,
          `${path}.spentRider.spells.colors`,
          rider.spells.colors,
          COLORS,
          'color',
        );
        if (
          rider.spells.subtypes !== undefined &&
          (!Array.isArray(rider.spells.subtypes) || rider.spells.subtypes.length === 0)
        ) {
          issue(
            out,
            `${path}.spentRider.spells.subtypes`,
            'subtypes must be a non-empty list when present',
          );
        }
      }
    }
  }
  // D-145: "If [condition], add [other mana] instead": the condition is an ordinary one, the production is checked like the ability's.
  if (a.instead !== undefined) {
    if (a.instead === null || typeof a.instead !== 'object') {
      issue(out, `${path}.instead`, 'instead names a condition and the production that replaces');
    } else {
      checkCondition(a.instead.condition, `${path}.instead.condition`, out);
      checkManaProduction(a.instead.production, `${path}.instead.production`, out);
      if (a.instead.production?.kind === 'producedType') {
        issue(
          out,
          `${path}.instead.production`,
          'producedType is only the effect of a triggered mana ability',
        );
      }
      if (a.instead.production?.kind === 'anyColorAmong') {
        issue(
          out,
          `${path}.instead.production`,
          'the replacing production does not look at other permanents',
        );
      }
      // Incubation Druid (CR 106.7): a "could produce" production may replace another "could produce" production (three mana of the type instead of one), never a fixed or other one.
      if (a.instead.production?.kind === 'couldProduce' && a.production?.kind !== 'couldProduce') {
        issue(
          out,
          `${path}.instead.production`,
          'the replacing production does not look at other permanents unless the ability does too',
        );
      }
      // The replacing production names lands of its own, on the battlefield.
      if (a.instead.production?.kind === 'couldProduce') {
        const lands = a.instead.production.lands;
        if (lands === undefined || lands === null) {
          issue(
            out,
            `${path}.instead.production.lands`,
            'couldProduce needs a filter for the permanents',
          );
        } else {
          checkBattlefieldFilter(lands, `${path}.instead.production.lands`, out);
        }
      }
    }
  }
  if (kindOf(a) !== 'mana') issue(out, path, 'a mana ability has kind "mana"');
}
