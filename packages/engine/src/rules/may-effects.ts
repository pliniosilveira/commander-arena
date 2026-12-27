/**
 * Effects of the "you may" family (D-135): the reflexive triggered ability of CR 603.12 ("When you do, ...") and the permission to
 * cast a card from the graveyard this turn.
 */
import type { Effect, TargetSpec } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { allocateTimestamp, setObject } from '../state/ops';
import type {
  ChosenTarget,
  ContinuousEffect,
  DelayedTrigger,
  GameState,
  PendingTrigger,
  ResolutionContext,
  StackAbility,
  TriggeredAbility,
} from '../state/types';
import { amountOf, thisWayCount } from './amounts';
import { evaluateCondition } from './conditions';
import { runContinuous } from './continuous';
import { derive } from './derive';
import { playEnd } from './impulse';
import { REFLEXIVE_TRIGGER } from './reflexive-trigger';
import { matchesFilter, resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

/** CR 603.12, 706.2: "where X is the result" of the roll that made the ability: the number, written into the amounts that name it. */
function withRoll(effect: Effect, result: number): Effect {
  const fix = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(fix);
    if (value === null || typeof value !== 'object') return value;
    const node = value as { readonly kind?: unknown; readonly compare?: unknown };
    if (node.kind === 'dieResult' && node.compare === undefined) return result;
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, fix(v)]));
  };
  return fix(effect) as Effect;
}

/**
 * CR 603.12: "When you do, [effect]". If the earlier part of this resolution did what its `may` offered (`res.performed` is more
 * than 0), a triggered ability controlled by the controller of this spell or ability is created at once. It waits in the list of
 * triggers that have triggered and goes on the stack the next time a player would receive priority (CR 603.3), with its targets
 * chosen then (CR 603.3d). It belongs to the source of the ability that created it (CR 603.7c: that object may be gone).
 */
export function runReflexive(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'reflexive' }>,
): StepOutcome {
  // CR 603.12 (D-231): "When one or more nonland cards are exiled this way": created when this resolution counted one, not when it merely did something.
  if (effect.ifThisWay !== undefined) {
    if (thisWayCount(state, res.thisWay, effect.ifThisWay) <= 0) return done(state);
  } else if (effect.ifMoved === true) {
    // CR 603.12 (Cait Sith, Espers to Magicite): "When you exile a card this way", "When you do" after an exile: created when the instruction before it moved a card.
    if ((res.lastMoved ?? []).length === 0) return done(state);
    // CR 603.12, 701.20 (Yuna's Whistle): "When you reveal a creature card this way": only the cards that moved and match the filter make it, and it carries them.
    if (
      effect.ifMovedMatches !== undefined &&
      matchedMoved(state, res, effect.ifMovedMatches).length === 0
    ) {
      return done(state);
    }
  } else if (effect.chosenAsTriggerPlayer === true) {
    // Strax (CR 603.12, 701.13): "When you do" after "choose a player at random": a player was chosen.
    if (res.chosenPlayer === undefined) return done(state);
  } else if (effect.afterRoll === true) {
    // CR 603.12, 706.2: "Roll a d20. When you do, ...": a die was rolled.
    if (res.dieResult === undefined) return done(state);
  } else if (effect.afterPayment !== true && (res.performed ?? 0) <= 0) return done(state);
  // CR 603.4 (Earthbender Ascension): the intervening "if" of the reflexive ability decides whether it is created at all, then is read again as it resolves.
  if (
    effect.interveningIf !== undefined &&
    !evaluateCondition(state, effect.interveningIf, {
      controller: res.controller,
      source: res.source,
    })
  ) {
    return done(state);
  }
  // CR 603.12, 601.2c (D-187): "up to that many target creatures": the number is the permanents this resolution sacrificed, or (Loamcrafter Faun) the cards it discarded, fixed now.
  const sacrificedCount = res.sacrificed?.length ?? 0;
  const discardedCount = res.thisWay?.discarded ?? 0;
  const thatMany = (spec: TargetSpec): number =>
    spec.upToThatMany === 'discarded' ? discardedCount : sacrificedCount;
  if (effect.targets?.some((spec) => spec.upToThatMany !== undefined && thatMany(spec) === 0)) {
    return done(state);
  }
  // CR 107.3c, 603.3d, 603.12 (Glissa's Retriever): "When you do, return up to X target cards ..., where X is the number of opponents who have three or more poison counters": the number is what
  // the amount is as the reflexive ability is created, written as the bounds the slot has this time; with 0 the ability has no target and nothing else to do, so it is not created.
  const upToAmounts = new Map<TargetSpec, number>(
    (effect.targets ?? [])
      .filter((spec) => spec.upToAmount !== undefined)
      .map((spec) => [
        spec,
        spec.upToAmount === undefined
          ? 0
          : amountOf(
              state,
              spec.upToAmount,
              { controller: res.controller, source: res.source },
              [],
            ),
      ]),
  );
  if ([...upToAmounts.values()].some((n) => n <= 0)) return done(state);
  const targets = effect.targets?.map((declared) => {
    // CR 603.12, 706.2 (Ancient Brass Dragon): "where X is the result": the limit is the result of the roll, fixed as the ability is created.
    const spec =
      effect.afterRoll === true &&
      typeof declared.totalManaValueAtMost === 'object' &&
      declared.totalManaValueAtMost.kind === 'dieResult'
        ? { ...declared, totalManaValueAtMost: res.dieResult ?? 0 }
        : declared;
    const amount = upToAmounts.get(declared);
    if (amount !== undefined) {
      const { upToAmount: _amount, ...rest } = spec;
      return { ...rest, min: 0, max: amount };
    }
    if (spec.upToThatMany === undefined) return spec;
    const { upToThatMany: _fixed, ...rest } = spec;
    return { ...rest, min: 0, max: thatMany(spec) };
  });
  // CR 603.12, 707.9b (Aurora Shifter): "When you do, ~ becomes a copy of ..., except it has this ability": "this ability" is the ability whose resolution creates this one.
  const creator = state.objects[res.object]?.stack?.ability;
  const rolled =
    effect.afterRoll === true ? withRoll(effect.effect, res.dieResult ?? 0) : effect.effect;
  const ability: TriggeredAbility = {
    kind: 'triggered',
    trigger: REFLEXIVE_TRIGGER,
    ...(targets === undefined ? {} : { targets }),
    effect: creator == null ? rolled : withCreatorAbility(rolled, creator),
    ...(effect.interveningIf === undefined ? {} : { interveningIf: effect.interveningIf }),
    // D-511 (CR 603.12, 700.2b): "When you do, choose one —": the modes are chosen as the reflexive ability goes on the stack (CR 603.3c).
    ...(effect.modes === undefined ? {} : { modes: effect.modes }),
    ...(effect.chooseModes === undefined ? {} : { chooseModes: effect.chooseModes }),
  };
  const pending: PendingTrigger = {
    source: res.source,
    controller: res.controller,
    abilityIndex: -1,
    ability,
    subject: null,
    // CR 603.12, 608.2h (Kitt Kanto, Mayhem Diva): "that player" of the ability that creates it is the player of its event, which the reflexive ability reads as well.
    ...(res.triggerPlayer === undefined ? {} : { player: res.triggerPlayer }),
    // Strax (CR 701.13): the player chosen at random is "that player" of the reflexive ability.
    ...(effect.chosenAsTriggerPlayer === true && res.chosenPlayer !== undefined
      ? { player: res.chosenPlayer }
      : {}),
    // D-231: "put that many +1/+1 counters": what this resolution counted, fixed as the ability is created.
    ...(effect.ifThisWay === undefined || res.thisWay === undefined
      ? {}
      : { thisWayBefore: res.thisWay }),
    // D-177: "When you do, ... that creature's power": the permanents this resolution sacrificed, read from last-known information.
    ...(res.sacrificed === undefined || res.sacrificed.length === 0
      ? {}
      : { sacrificedBefore: res.sacrificed }),
    // Issue 89 (CR 603.12, 400.7j): "When you do, return ... attached to that token": the objects this resolution made, fixed as the ability is created.
    // Behemoth of Vault 0 (CR 603.12, 115.1): "When you do, destroy that permanent": the permanents the targets of the ability that created this one named.
    ...(effect.carriesTarget === true
      ? {
          movedBefore: res.legalTargets.flatMap((t) => (t.kind === 'object' ? [t.id] : [])),
        }
      : {}),
    // CR 603.12, 608.2h, 113.7a (Yannik): "where X is the exiled creature's power": the ids what the resolution before it moved had where it was (a token that ceased to exist has one), read from last-known information.
    ...(effect.carriesMovedFrom === true ? { movedFromBefore: res.lastMovedFrom ?? [] } : {}),
    ...(effect.carriesMoved === true
      ? {
          movedBefore:
            effect.ifMovedMatches === undefined
              ? (res.lastMoved ?? [])
              : matchedMoved(state, res, effect.ifMovedMatches),
        }
      : effect.carriesMovedFrom === true
        ? { movedBefore: res.lastMoved ?? [] }
        : {}),
  };
  // CR 603.12 (Explosion of Riches, ruling 2020-11-10): "Whenever a card is drawn this way": a delayed-trigger-like reflexive ability for each card, not one for all of them.
  const copies =
    effect.perThisWay === true
      ? thisWayCount(state, res.thisWay, effect.ifThisWay ?? 'cardsDrawn')
      : 1;
  return done({
    ...state,
    pendingTriggers: [...state.pendingTriggers, ...Array.from({ length: copies }, () => pending)],
  });
}

/**
 * Nihiloor (CR 603.12, rulings 2021-07-23): one reflexive ability of `tapForEachOpponent`, created for one permanent tapped: it carries that permanent (`moved`) and is about the
 * opponent it was tapped for (`player`, the ability's "that player"). Its targets are chosen as it goes on the stack, as any reflexive ability's are.
 */
export function createReflexive(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'reflexive' }>,
  moved: readonly ObjectId[],
  player: SeatId,
): GameState {
  const ability: TriggeredAbility = {
    kind: 'triggered',
    trigger: REFLEXIVE_TRIGGER,
    ...(effect.targets === undefined ? {} : { targets: effect.targets }),
    effect: effect.effect,
  };
  const pending: PendingTrigger = {
    source: res.source,
    controller: res.controller,
    abilityIndex: -1,
    ability,
    subject: null,
    player,
    movedBefore: moved,
  };
  return { ...state, pendingTriggers: [...state.pendingTriggers, pending] };
}

/**
 * The effect of a reflexive ability with "this ability" of each `becomeCopy` written as the ability that created it (CR 603.12, 707.9b): the copy gets that ability among
 * its copiable values, so a copy of the copy has it too. Looks inside a sequence, a `may` and a `conditional`; anything else is left as it is.
 */
function withCreatorAbility(effect: Effect, creator: StackAbility): Effect {
  switch (effect.kind) {
    case 'becomeCopy': {
      if (effect.withThisAbility !== true) return effect;
      const { withThisAbility: _bound, ...rest } = effect;
      return { ...rest, abilities: [...(effect.abilities ?? []), creator] };
    }
    case 'sequence':
      return { ...effect, effects: effect.effects.map((e) => withCreatorAbility(e, creator)) };
    case 'may':
      return { ...effect, effect: withCreatorAbility(effect.effect, creator) };
    case 'conditional':
      return {
        ...effect,
        effect: withCreatorAbility(effect.effect, creator),
        ...(effect.else === undefined ? {} : { else: withCreatorAbility(effect.else, creator) }),
      };
    default:
      return effect;
  }
}

/** The objects this resolution moved that match `filter`, read where they are now (the filter names no zone). */
function matchedMoved(
  state: GameState,
  res: ResolutionContext,
  filter: NonNullable<Extract<Effect, { kind: 'reflexive' }>['ifMovedMatches']>,
): readonly ObjectId[] {
  return (res.lastMoved ?? []).filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      matchesFilter(
        state,
        card,
        { ...filter, zone: card.zone },
        { controller: res.controller, source: res.source },
      )
    );
  });
}

/**
 * The reflexive ability of "You may pay any amount of {R}. When you do, it deals that much damage" once the payment is made (D-151): a triggered ability of the
 * source of this one, created at once and put on the stack the next time a player would receive priority, with `paid` as its "that much" (`triggerDamage`).
 */
export function runPaidReflexive(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'payAnyAmount' }>,
): StepOutcome {
  const paid = effect.paid ?? 0;
  if (paid < 0 || (paid === 0 && effect.zeroPays !== true)) return done(state);
  if (effect.ifPaid !== undefined) {
    // CR 608.2c, 107.3f (D-257): "If you do, draw X cards": the next instruction of this resolution, with X the number paid, which the resolving ability
    // now has (the same place the X announced for a spell or an activated ability is read from).
    const resolving = state.objects[res.object];
    const withX = resolving?.stack
      ? setObject(state, { ...resolving, stack: { ...resolving.stack, x: paid } })
      : state;
    return done(withX, [], [{ kind: 'effect', effect: effect.ifPaid }]);
  }
  if (effect.reflexive === undefined) return done(state);
  // Issue 121 (Bloodthirsty Adversary): "exile up to that many target ...": a slot that takes up to as many targets as were paid is written as the bounds it has this time.
  const targets = effect.reflexive.targets?.map((spec) => {
    if (spec.upToTriggerAmount !== true) return spec;
    const { upToTriggerAmount: _fixed, ...rest } = spec;
    return { ...rest, min: 0, max: paid };
  });
  const ability: TriggeredAbility = {
    kind: 'triggered',
    trigger: REFLEXIVE_TRIGGER,
    ...(targets === undefined ? {} : { targets }),
    effect: effect.reflexive.effect,
  };
  const pending: PendingTrigger = {
    source: res.source,
    controller: res.controller,
    abilityIndex: -1,
    ability,
    subject: null,
    damage: paid,
  };
  return done({ ...state, pendingTriggers: [...state.pendingTriggers, pending] });
}

/**
 * "You may cast target [card] from your graveyard this turn" (D-135): a `castPermission` continuous effect for each card of the
 * controller's graveyard the selector names, until the end of the turn (CR 611.2a). A target that is no longer in the graveyard it
 * was chosen in is skipped (CR 608.2b), and so is a card of another player's graveyard ("from your graveyard").
 */
export function runMayCast(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'mayCast' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  // Lorehold group 2 (CR 601.2, 118.9, 614.1a): "Choose target card exiled with this creature. You may cast that card this turn without paying its mana cost": a card in
  // exile, whoever owns it (the effect names it), is given a permission to be cast (never played as a land), free and with the library rider when the effect says so.
  const fromExile = effect.from === 'exile';
  // A card chosen as the effect resolves (Mission Briefing) is chosen first (`rules/effects.ts`, `rules/move-choice.ts`), and the permission is then given to it as `moved`.
  if (effect.objects.kind === 'choose') return done(state);
  const cards = resolveObjects(state, effect.objects, ctx, targets).filter((id) => {
    const card = state.objects[id];
    // Issue 159: "a creature card in a graveyard": a card of any player's graveyard; otherwise only the controller's ("from your graveyard").
    return fromExile
      ? card?.zone === 'exile'
      : card?.zone === 'graveyard' &&
          (effect.anyGraveyard === true || card.owner === res.controller);
  });
  let next = state;
  const created: ContinuousEffect[] = [];
  const delayed: DelayedTrigger[] = [];
  // CR 611.2a, 500.1 (Hildibrand Manderville): "until the end of your next turn" is the end of the controller's next turn, as `mayPlay` reads it.
  const until =
    effect.duration === 'untilEndOfNextTurn'
      ? playEnd(state, res.controller, 'endOfYourNextTurn')
      : 'endOfTurn';
  for (const id of cards) {
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    if (fromExile) {
      created.push({
        id: `ce${timestamp}`,
        timestamp,
        objects: [id],
        until: 'endOfTurn',
        change: {
          kind: 'playPermission',
          seat: res.controller,
          castOnly: true,
          ...(effect.free === true ? { free: true as const } : {}),
          ...(effect.bottomInstead === true ? { bottomInstead: true as const } : {}),
        },
      });
      continue;
    }
    created.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: [id],
      until,
      change: {
        kind: 'castPermission',
        seat: res.controller,
        // CR 715.3 (Hildibrand Manderville): "cast it from your graveyard as an Adventure": the Adventure half only.
        ...(effect.adventure === true ? { adventureOnly: true as const } : {}),
        // D-359 (CR 614.1a): the rider of "If that spell would be put into your graveyard, exile it instead" goes with the permission.
        ...(effect.exileInstead === true ? { exileInstead: true as const } : {}),
        ...(effect.anyGraveyard === true ? { anyGraveyard: true as const } : {}),
      },
    });
    // Issue 159 (CR 603.7, 603.7a, 514.2): "When you cast it this turn, ...": a delayed triggered ability of the controller for a cast of this card, created now (the cast that
    // makes it is after it), triggers once and ends with the turn.
    const card = state.objects[id]?.card ?? null;
    if (effect.whenCast !== undefined && card !== null) {
      delayed.push({
        source: res.source,
        controller: res.controller,
        ability: {
          kind: 'triggered',
          trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you' },
          effect: effect.whenCast,
        },
        untilEndOfTurn: true,
        watchedCard: card,
      });
    }
  }
  return done({
    ...next,
    continuousEffects: [...next.continuousEffects, ...created],
    delayedTriggers: [...next.delayedTriggers, ...delayed],
  });
}

/**
 * "You may cast Zombie spells from your graveyard this turn" (issue 159): one `castPermission` continuous effect for the controller that covers every card of their graveyard the
 * filter describes, until the end of the turn (CR 611.2a). No object is named, so a card that enters the graveyard later this turn is covered too (`legality.ts`, `grantsCast`).
 */
export function runMayCastSpells(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'mayCastSpells' }>,
  graveyardOf?: SeatId,
): StepOutcome {
  // Whispersteel Dagger (CR 601.2, 608.2h): the graveyard of the player the trigger is about; with no such player (they left the game) there is nothing to cast.
  if (effect.graveyardOf !== undefined && graveyardOf === undefined) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const created: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    until: 'endOfTurn',
    change: {
      kind: 'castPermission',
      seat: res.controller,
      spells: effect.spells,
      ...(graveyardOf === undefined ? {} : { graveyardOf }),
      ...(effect.anyManaColor === true ? { anyManaColor: true as const } : {}),
      ...(effect.once === true ? { once: true as const } : {}),
      ...(effect.lands === true ? { lands: true as const } : {}),
      ...(effect.anyGraveyard === true ? { anyGraveyard: true as const } : {}),
      ...(effect.exileInstead === true ? { exileInstead: true as const } : {}),
    },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, created] });
}

/**
 * "You may cast spells from your hand this turn without paying their mana costs" (Yusri, Fortune's Flame; CR 118.9, 611.2a): one `castHandFree` continuous effect for the controller,
 * until the end of the turn; `alternativeCostAllowed` (`legality.ts`) reads it.
 */
export function runMayCastHandFree(state: GameState, res: ResolutionContext): StepOutcome {
  const [timestamp, stamped] = allocateTimestamp(state);
  const created: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    until: 'endOfTurn',
    change: { kind: 'castHandFree', seat: res.controller },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, created] });
}

/**
 * "This creature gains all activated abilities of that card until end of turn" (issue 159, CR 613.1f, 113.6, 611.2a): every activated and mana ability the card or spell `from`
 * has as the effect resolves (as it last was when it has left, CR 113.7a) is given to `to` until the end of the turn, in the order they are written. `to` must still be on the
 * battlefield (CR 608.2b). A copy of an ability keeps the text and the cost; the source is the permanent that has it now.
 */
export function runGainActivatedAbilitiesOf(
  state: GameState,
  effect: Extract<Effect, { kind: 'gainActivatedAbilitiesOf' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const [fromId] = resolveObjects(state, effect.from, ctx, targets);
  if (fromId === undefined) return done(state);
  const object = state.objects[fromId];
  const abilities =
    object !== undefined ? derive(state, object).abilities : (state.lki[fromId]?.abilities ?? []);
  const own = abilities.filter((a) => a.kind === 'activated' || a.kind === 'mana');
  // Grell Philosopher (CR 609.4b, 602.2b): "You may spend blue mana as though it were mana of any color to activate those abilities": the copies given carry it on their mana costs.
  const gained =
    effect.blueAsAnyColor === true
      ? own.map((a) =>
          a.kind === 'activated'
            ? {
                ...a,
                cost: a.cost.map((c) =>
                  c.kind === 'mana' ? { ...c, blueAsAnyColor: true as const } : c,
                ),
              }
            : a,
        )
      : own;
  if (gained.length === 0) return done(state);
  return runContinuous(
    state,
    { kind: 'grantAbility', objects: effect.to, abilities: gained, duration: effect.duration },
    ctx,
    targets,
  );
}

/**
 * "Until end of turn, you may cast a spell from among those cards" (Locke, Treasure Hunter; CR 601.2, 611.2a, 400.7j): a `castPermission` for each card of the latest mill of this
 * resolution (`res.milledCards`) that is still in a graveyard, whoever owns it (`anyGraveyard`), until the end of the turn. The permissions share a key (`oneOf`), because the
 * effect allows one spell for all the cards: casting one uses up the rest (`rules/cast.ts`). A land card is no spell, so it is left out.
 */
export function runMayCastOneMilled(state: GameState, res: ResolutionContext): StepOutcome {
  const cards = (res.milledCards ?? []).filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      card.zone === 'graveyard' &&
      card.card !== null &&
      !derive(state, card).types.includes('land')
    );
  });
  let next = state;
  const created: ContinuousEffect[] = [];
  let key: string | undefined;
  for (const id of cards) {
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    key ??= `ce${timestamp}`;
    created.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: [id],
      until: 'endOfTurn',
      change: { kind: 'castPermission', seat: res.controller, anyGraveyard: true, oneOf: key },
    });
  }
  return done({ ...next, continuousEffects: [...next.continuousEffects, ...created] });
}

/** Whether `seat` may now cast spells from its hand without paying their mana costs (CR 118.9, 611.2a): a `mayCastHandFree` effect of the turn is still around. */
export function mayCastHandFree(state: GameState, seat: SeatId): boolean {
  return state.continuousEffects.some(
    (e) => e.change.kind === 'castHandFree' && e.change.seat === seat,
  );
}
