/**
 * Damage prevention shields (CR 615), kept in `GameState.continuousEffects` as `preventDamage`
 * changes until end of turn (CR 514.2) and read in one place: `dealDamage`, which every damage event
 * goes through (combat damage, damage from a spell or ability, the rider of a mana ability).
 *
 * - CR 615.1: a shield "watches for a damage event that would happen". It exists before the damage
 *   (CR 615.4) and is checked as damage would be dealt, not when the shield is made, so what
 *   "creatures you control" covers is read at that moment (CR 611.2c).
 * - CR 615.6: damage that is prevented is never dealt. `damagePrevented` is reported instead, and
 *   what damage does (life loss, marked damage, lifelink, deathtouch, commander damage) does not.
 * - CR 615.7: a shield for a number is reduced by the damage it prevents and is gone at 0; one that
 *   prevents nothing (another scope, another source) is not used up.
 * - CR 615.11: "prevent the next N damage to each creature you control" makes one shield per
 *   permanent, when it resolves.
 * - CR 616.1: when several shields apply, the affected player or controller chooses the order. This
 *   file holds the building blocks (which shields exist, which apply to an event); the choosing, the
 *   default order (the shields that prevent all damage first, which cost nothing to use, then the
 *   numeric ones, oldest first) and the settling of one event are in `damage-order.ts` (D-191).
 */
import type { Effect, ObjectFilter, PreventScope } from '../ast/types';
import type { TokenDefinition } from '../cards/definition';
import { TOKEN_PRESETS } from '../cards/tokens';
import type { ObjectId, SeatId } from '../ids';
import type { DamageRecipient } from '../state/combat-types';
import { allocateTimestamp, objectsInZone } from '../state/ops';
import type { ChosenTarget, ContinuousEffect, GameState } from '../state/types';
import { chosenOf } from './chosen';
import { controllerOf } from './control';
import { endOf } from './control-effects';
import { derive } from './derive';
import { emblemsOf } from './emblem';
import { damageCantBePrevented, someDamageCantBePreventedTo } from './global-statics';
import { mayHaveStatic, permanentsThatMayHaveStatic } from './printed-statics';
import {
  isPlayerSelector,
  matchesFilter,
  resolveObjects,
  resolvePlayers,
  type SelectContext,
} from './select';
import { objectOrLki } from './source-info';
import { staticConditionHolds } from './static-conditions';
import { done, type StepOutcome } from './step-outcome';

type PreventNode = Extract<Effect, { kind: 'preventDamage' }>;
/** The definition of the token a prevention makes for each 1 damage (CR 615.5, 111.2). */
const tokenOf = (token: NonNullable<PreventNode['perPrevented']>['token']) =>
  token.kind === 'preset' ? TOKEN_PRESETS[token.preset] : token.definition;
export type Shield = ContinuousEffect & {
  change: Extract<ContinuousEffect['change'], { kind: 'preventDamage' }>;
};

export const isShield = (e: ContinuousEffect): e is Shield => e.change.kind === 'preventDamage';

/** The filter with `chosenColor` replaced by the color chosen (`ctx.sourceChosen.color`, CR 608.2d), or null when none was chosen; any other filter as it is. */
function fixChosenColor(filter: ObjectFilter, ctx: SelectContext): ObjectFilter | null {
  if (filter.chosenColor !== true) return filter;
  const color = ctx.sourceChosen?.color;
  if (color === undefined) return null;
  const { chosenColor: _chosen, ...rest } = filter;
  return { ...rest, colors: [...(rest.colors ?? []), color] };
}

/**
 * "Prevent ... damage that would be dealt ... this turn" resolves (CR 615.7, 615.11): records the
 * shield or shields. Nothing is made when the recipient is gone (a target that is no longer legal,
 * CR 608.2b, or a `by` source that cannot be found), because a shield with no recipient left would
 * protect everything.
 */
export function runPreventDamage(
  state: GameState,
  node: PreventNode,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  // CR 611.2b (D-207): "for as long as this Saga remains on the battlefield": over before it begins when the permanent is not there.
  const until =
    node.duration === 'forAsLongAsThisRemains' ? endOf(state, node.duration, ctx) : 'endOfTurn';
  if (until === null) return done(state);
  const add = (from: GameState, made: readonly NewShield[]): GameState =>
    addShields(from, made, until);
  // CR 608.2d (Prismatic Strands): "sources of the color of your choice": the color a `chooseColor` of this resolution chose is fixed now, as plain colors; the colors of
  // the source are still read as the damage would be dealt (CR 611.2c). No color chosen: no shield.
  const byFilter = node.byFilter === undefined ? undefined : fixChosenColor(node.byFilter, ctx);
  if (byFilter === null) return done(state);
  let sources: readonly ObjectId[] | undefined;
  if (node.by !== undefined) {
    sources = resolveObjects(state, node.by, ctx, targets);
    if (sources.length === 0) return done(state);
  }
  const base = {
    scope: node.scope,
    amount: node.amount,
    ...(sources === undefined ? {} : { sources }),
    // CR 611.2c (D-145): "by non-Spider creatures" is read as the damage would be dealt, with the controller as "you".
    ...(byFilter === undefined
      ? {}
      : { sourceFilter: { filter: byFilter, controller: ctx.controller } }),
    // CR 615.8 (Deflecting Palm): "the next time a source ... would deal damage": used up by the first event it prevents.
    ...(node.once === true ? { once: true as const } : {}),
    // CR 615.5 (Comeuppance, Deflecting Palm): "~ deals that much damage to ...": the spell or ability is the source of the new damage.
    ...(node.reflect === undefined || ctx.source === null
      ? {}
      : { reflect: { to: node.reflect, origin: ctx.source } }),
    // CR 603.12, 615.5 (New Way Forward): "When damage is prevented this way, ...": a triggered ability of the spell or ability, controlled by the controller of the effect.
    ...(node.whenPrevented === undefined || ctx.source === null
      ? {}
      : {
          whenPrevented: {
            effect: node.whenPrevented.effect,
            origin: ctx.source,
            controller: ctx.controller,
          },
        }),
    // CR 615.5 (Gatta and Luzzu): "prevent that damage and put that many +1/+1 counters on it": the controller of the effect puts them.
    ...(node.countersPrevented === undefined
      ? {}
      : { countersPrevented: { counter: node.countersPrevented, controller: ctx.controller } }),
    // CR 615.5, 119.9 (Chant of Vitu-Ghazi): "You gain life equal to the damage prevented this way": the controller of the effect gains it.
    ...(node.gainPrevented !== true || ctx.source === null
      ? {}
      : { gainPrevented: { controller: ctx.controller, origin: ctx.source } }),
    // CR 615.5 (Inkshield): "For each 1 damage prevented this way, create a token": the controller of the effect makes it.
    ...(node.perPrevented === undefined
      ? {}
      : {
          perPrevented: {
            definition: tokenOf(node.perPrevented.token),
            controller: ctx.controller,
          },
        }),
  } as const;
  const to = node.to;

  // One shield for everything that is damaged: Fog, or "dealt by" a source.
  if (to.kind === 'any') {
    return done(
      add(state, [
        { objects: [], change: { kind: 'preventDamage', ...base, recipients: { kind: 'any' } } },
      ]),
    );
  }
  // CR 611.2c: "all damage to creatures you control" is read as damage would be dealt.
  if (to.kind === 'each' && node.amount === 'all') {
    const recipients = { kind: 'each', filter: to.filter, controller: ctx.controller } as const;
    return done(
      add(state, [{ objects: [], change: { kind: 'preventDamage', ...base, recipients } }]),
    );
  }

  // `target` may be a player or a permanent (an "any target" slot): both are looked up, as dealDamage does.
  const kind: string = to.kind;
  const playerOnly = isPlayerSelector(to);
  const seats: SeatId[] =
    playerOnly || kind === 'target'
      ? resolvePlayers(state, to as Parameters<typeof resolvePlayers>[1], ctx, targets)
      : [];
  const objects = playerOnly
    ? []
    : resolveObjects(state, to as Parameters<typeof resolveObjects>[1], ctx, targets).filter(
        (id) => state.objects[id]?.zone === 'battlefield',
      );
  const change = { kind: 'preventDamage', ...base } as const;
  if (seats.length === 0 && objects.length === 0) return done(state);
  // "All" is one shield for the whole set; a number is one shield for each recipient (CR 615.11).
  if (node.amount === 'all') {
    return done(add(state, [{ objects, ...(seats.length > 0 ? { players: seats } : {}), change }]));
  }
  return done(
    add(state, [
      ...objects.map((id) => ({ objects: [id], change })),
      ...seats.map((seat) => ({ objects: [], players: [seat], change })),
    ]),
  );
}

interface NewShield {
  readonly objects: readonly ObjectId[];
  readonly players?: readonly SeatId[];
  readonly change: Shield['change'];
}

/** Adds the shields, each with its own timestamp (CR 613.7b) and until end of turn. */
function addShields(
  state: GameState,
  made: readonly NewShield[],
  until: ContinuousEffect['until'] = 'endOfTurn',
): GameState {
  let next = state;
  const created: ContinuousEffect[] = [];
  for (const s of made) {
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    created.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: s.objects,
      ...(s.players === undefined ? {} : { players: s.players }),
      until,
      change: s.change,
    });
  }
  return { ...next, continuousEffects: [...next.continuousEffects, ...created] };
}

/** The `index` of the prevention effect that shield counters make (CR 122.1c): it is no ability of the permanent, so it has no place in its abilities. */
export const SHIELD_COUNTER_INDEX = -1;

/** A static `preventDamageToThis` of the permanent that would be dealt the damage (D-149): the permanent and the index of the ability in its derived abilities. */
export interface StaticPrevention {
  readonly object: ObjectId;
  readonly index: number;
  readonly scope: PreventScope;
  /** "... and that creature's owner shuffles it into their library" (Weeping Angel, CR 615.5). */
  readonly shuffleRecipient?: true;
  /** Set for a `preventDamageAround` of another permanent: what it covers (the recipient is not the permanent that has it). */
  readonly around?:
    | 'dealtByThis'
    | 'dealtByThisToCreatures'
    | 'dealtByAttached'
    | 'dealtToYouAndYourOtherPermanents'
    | 'dealtToYouAndYourPlaneswalkers'
    | 'dealtToYouAndYourPermanents'
    | 'dealtToYourOther'
    | 'dealtToYour'
    | 'dealtToYouOnly'
    | 'dealtByYourSpellsToOpponents'
    | 'dealtByYourSourcesToOpponents';
  /** "... and each opponent mills that many cards" (The Mindskinner, CR 615.5): the opponents of `controller` mill one card for each point prevented. */
  readonly millOpponents?: { readonly controller: SeatId };
  /** "Create a token for each 1 damage prevented this way": the token and who makes it (CR 615.5). */
  readonly perPrevented?: { readonly definition: TokenDefinition; readonly controller: SeatId };
  /** The `recipients` filter of a `dealtToYourOther` prevention, for its text. */
  readonly recipients?: ObjectFilter;
  /** "Prevent half that damage, rounded up" (Gisela, Blade of Goldnight): half of the damage of an event, rounded up, is prevented. */
  readonly half?: true;
  /** "Prevent all but N of that damage": the damage this prevention leaves (Ajani Steadfast's emblem). */
  readonly keep?: number;
  /** "Prevent N of that damage" (Heart-Shaped Herb): at most this much of the damage of an event is prevented. */
  readonly prevent?: number;
  /** The counter this prevention removes from the permanent for each damage event it prevents (issue 159). */
  readonly removeCounter?: string;
  /** Bloatfly Swarm: remove as many of that counter as the damage prevented, in place of one. */
  readonly removeThatMany?: true;
  /** Bloatfly Swarm: each player still in the game gets one counter of this kind for each counter removed. */
  readonly giveEachPlayerPerRemoved?: 'rad';
  /** "Prevent that damage and an opponent of your choice gains control of it" (Khârn the Betrayer, CR 615.5): who chooses the opponent, the controller of the permanent as it is now. */
  readonly giveControl?: { readonly chooser: SeatId };
  /** "Put a +1/+1 counter on that creature for each 1 damage prevented this way" (Vigor, CR 615.5): the counter put on the recipient, and who puts it (the controller of the permanent with the ability). */
  readonly countersPrevented?: { readonly counter: string; readonly controller: SeatId };
}

/**
 * The static abilities of the permanent that would be dealt damage that prevent it (D-149): `preventDamageToThis`, read from the
 * abilities the permanent has now (so "loses all abilities" turns it off, CR 613.1f). Only a permanent on the battlefield is read.
 */
export function staticPreventions(
  state: GameState,
  to: DamageRecipient,
  combat: boolean,
  source?: ObjectId,
  countersTaken?: ReadonlySet<string>,
): readonly StaticPrevention[] {
  const around = aroundPreventions(state, to, combat, source);
  if (to.kind !== 'object') return around;
  const obj = state.objects[to.id];
  if (obj === undefined || obj.zone !== 'battlefield') return around;
  const found: StaticPrevention[] = [...around];
  derive(state, obj).abilities.forEach((a, index) => {
    if (
      a.kind === 'static' &&
      a.static.kind === 'preventDamageToThis' &&
      a.static.subject.kind === 'this' &&
      (a.static.scope === 'all' || (a.static.scope === 'combat') === combat) &&
      (a.condition === undefined || staticConditionHolds(state, a.condition, obj)) &&
      // CR 609.7, 615.1 (Champion Lancer): "by creatures": the filter is read for the source of this event, as the controller of the permanent with the ability sees it.
      (a.static.sources === undefined ||
        (source !== undefined &&
          damageSourceMatches(state, source, a.static.sources, controllerOf(state, obj), obj.id)))
    ) {
      found.push({
        object: obj.id,
        index,
        scope: a.static.scope,
        ...(a.static.removeCounter === undefined ? {} : { removeCounter: a.static.removeCounter }),
        ...(a.static.removeThatMany === undefined ? {} : { removeThatMany: true as const }),
        ...(a.static.giveEachPlayerPerRemoved === undefined
          ? {}
          : { giveEachPlayerPerRemoved: a.static.giveEachPlayerPerRemoved }),
        // CR 615.5: "prevent that damage and put that many +1/+1 counters on it": the controller of the permanent puts them on it.
        ...(a.static.countersPrevented === undefined
          ? {}
          : {
              countersPrevented: {
                counter: a.static.countersPrevented,
                controller: controllerOf(state, obj),
              },
            }),
        // CR 615.5 (Khârn the Betrayer): the controller of the permanent chooses the opponent who gains control of it.
        ...(a.static.giveControlToOpponent === true
          ? { giveControl: { chooser: controllerOf(state, obj) } }
          : {}),
      });
    }
  });
  // CR 615.1, 303.4, 301.5 (Multiclass Baldric): "prevent all damage that would be dealt to equipped creature" is a prevention effect of the Equipment (or Aura) attached
  // to the permanent, read from the attaching permanent's abilities and its condition ("as long as you have a full party", for the Equipment's controller). The effect is
  // the attaching permanent's, not an ability of the creature, so the creature losing its abilities does not end it.
  for (const id of objectsInZone(state, 'battlefield')) {
    const attacher = state.objects[id];
    if (attacher === undefined || attacher.attachedTo !== obj.id) continue;
    derive(state, attacher).abilities.forEach((a, index) => {
      if (
        a.kind === 'static' &&
        a.static.kind === 'preventDamageToThis' &&
        a.static.subject.kind === 'attached' &&
        (a.static.scope === 'all' || (a.static.scope === 'combat') === combat) &&
        (a.condition === undefined || staticConditionHolds(state, a.condition, attacher))
      ) {
        found.push({
          object: attacher.id,
          index,
          scope: a.static.scope,
          // CR 615.5 (Panther Habit): the Equipment's controller puts the counters on the equipped creature, the permanent the damage would have been dealt to.
          ...(a.static.countersPrevented === undefined
            ? {}
            : {
                countersPrevented: {
                  counter: a.static.countersPrevented,
                  controller: controllerOf(state, attacher),
                },
              }),
        });
      }
    });
  }
  // CR 122.1c (Shield counters): one or more shield counters make one prevention effect, "If damage would be dealt to this permanent, prevent that damage and
  // remove a shield counter from it". It is a prevention effect of the permanent, not an ability (so losing all abilities does not turn it off), and it is listed
  // last so the default order spends the counter only when nothing else prevents the damage.
  // A shield counter already taken by damage of the same batch (CR 510.2) still protects from the rest of it.
  if (
    (obj.counters.shield ?? 0) >= 1 ||
    countersTaken?.has(`${obj.id}:${SHIELD_COUNTER_INDEX}`) === true
  ) {
    found.push({
      object: obj.id,
      index: SHIELD_COUNTER_INDEX,
      scope: 'all',
      removeCounter: 'shield',
    });
  }
  return found;
}

/**
 * Whether all the combat damage that would be dealt to this permanent is prevented now by a static ability, whatever its source (CR 615.1, 615.6): its
 * own `preventDamageToThis`, one of a permanent attached to it, or a `preventDamageAround` of a permanent its controller controls. For the view (what a
 * player expects of a block); the combat damage step applies `staticPreventions` itself. A prevention of part of the damage (half, all but N, N) or of
 * some sources only does not count, nor a prevention shield of a resolved spell; with "damage can't be prevented" (CR 615.12) none does.
 */
export function allCombatDamagePrevented(state: GameState, id: ObjectId): boolean {
  if (damageCantBePrevented(state, true) || someDamageCantBePreventedTo(state, id)) return false;
  return staticPreventions(state, { kind: 'object', id }, true).some(
    (p) => p.half !== true && p.keep === undefined && p.prevent === undefined,
  );
}
/**
 * The `preventDamageAround` statics of the permanents on the battlefield that cover this event (CR 615.1; Planeswalker Party deck): a permanent that prevents the damage
 * `dealtByThis` when it is the source, or `dealtToYouAndYourOtherPermanents` when the recipient is its controller or another permanent that controller controls. Read from the
 * abilities each permanent has now (CR 613.1f), with the controller it has now (CR 108.4, 613.1b).
 */
function aroundPreventions(
  state: GameState,
  to: DamageRecipient,
  combat: boolean,
  source: ObjectId | undefined,
): readonly StaticPrevention[] {
  const found: StaticPrevention[] = [];
  // CR 114.4: the abilities of an emblem work from the command zone, so its prevention is read with those of the permanents.
  const emblems = emblemsOf(state).flatMap((id) => {
    const obj = state.objects[id];
    return obj !== undefined && mayHaveStatic(state, obj, 'preventDamageAround') ? [obj] : [];
  });
  for (const obj of [...permanentsThatMayHaveStatic(state, 'preventDamageAround'), ...emblems]) {
    const controller = controllerOf(state, obj);
    derive(state, obj).abilities.forEach((a, index) => {
      if (
        a.kind !== 'static' ||
        a.static.kind !== 'preventDamageAround' ||
        !(a.static.scope === 'all' || (a.static.scope === 'combat') === combat) ||
        // CR 611.3a (Thunderstaff): "As long as this artifact is untapped": the condition of the ability, read as the damage would be dealt.
        (a.condition !== undefined && !staticConditionHolds(state, a.condition, obj))
      ) {
        return;
      }
      const recipient = to.kind === 'object' ? state.objects[to.id] : undefined;
      // CR 609.7, 615.1 (Heart-Shaped Herb): "a source an opponent controls": the filter is read for the source of this event, as the controller of the permanent with the ability sees it.
      if (
        a.static.sources !== undefined &&
        (source === undefined ||
          !damageSourceMatches(state, source, a.static.sources, controller, obj.id))
      ) {
        return;
      }
      const covers =
        a.static.events === 'dealtByThis'
          ? source === obj.id
          : a.static.events === 'dealtByThisToCreatures'
            ? source === obj.id &&
              recipient?.zone === 'battlefield' &&
              derive(state, recipient).types.includes('creature')
            : a.static.events === 'dealtByYourSourcesToOpponents'
              ? to.kind === 'player' &&
                to.seat !== controller &&
                source !== undefined &&
                damageSourceMatches(state, source, { controller: 'you' }, controller, obj.id)
              : a.static.events === 'dealtByYourSpellsToOpponents'
                ? to.kind === 'player' &&
                  to.seat !== controller &&
                  source !== undefined &&
                  damageSourceMatches(
                    state,
                    source,
                    { zone: 'stack', stackKind: 'spell', controller: 'you' },
                    controller,
                    obj.id,
                  )
                : a.static.events === 'dealtByAttached'
                  ? // CR 615.1, 303.4 (Temporal Isolation): the damage the enchanted (or equipped) permanent deals; an Aura attached to nothing prevents nothing.
                    obj.attachedTo !== null && source === obj.attachedTo
                  : a.static.events === 'dealtToYouOnly'
                    ? to.kind === 'player' && to.seat === controller
                    : to.kind === 'player'
                      ? to.seat === controller
                      : recipient !== undefined &&
                        recipient.zone === 'battlefield' &&
                        controllerOf(state, recipient) === controller &&
                        (a.static.events === 'dealtToYourOther' || a.static.events === 'dealtToYour'
                          ? // CR 109.4, 120.3 (Temple Altisaur): "another Dinosaur you control": not this permanent, one the controller controls that the filter matches, as it is now.
                            // `dealtToYour` (CR 611.2c, Losheel): this permanent too, and the filter may read combat ("attacking") as the damage would be dealt.
                            (a.static.events === 'dealtToYour' || recipient.id !== obj.id) &&
                            a.static.recipients !== undefined &&
                            matchesFilter(
                              state,
                              recipient,
                              { ...a.static.recipients, zone: 'battlefield' },
                              { controller, source: obj.id },
                            )
                          : a.static.events === 'dealtToYouAndYourOtherPermanents'
                            ? recipient.id !== obj.id
                            : a.static.events === 'dealtToYouAndYourPermanents' ||
                              derive(state, recipient).types.includes('planeswalker'));
      if (covers) {
        found.push({
          object: obj.id,
          index,
          scope: a.static.scope,
          around: a.static.events,
          ...(a.static.recipients === undefined ? {} : { recipients: a.static.recipients }),
          ...(a.static.keep === undefined ? {} : { keep: a.static.keep }),
          ...(a.static.prevent === undefined ? {} : { prevent: a.static.prevent }),
          ...(a.static.half === true ? { half: true as const } : {}),
          ...(a.static.shuffleRecipient === true ? { shuffleRecipient: true as const } : {}),
          ...(a.static.millOpponents === true ? { millOpponents: { controller } } : {}),
          ...(a.static.countersPrevented === undefined
            ? {}
            : { countersPrevented: { counter: a.static.countersPrevented, controller } }),
          ...(a.static.perPrevented === undefined
            ? {}
            : {
                perPrevented: {
                  definition: tokenOf(a.static.perPrevented.token),
                  controller,
                },
              }),
        });
      }
    });
  }
  return found;
}

/**
 * Whether the source of a damage event matches `filter` (a shield's `sourceFilter`, the `sources` of a `damageBonus`). CR 609.7a (D-145): the source as it is,
 * or as it last was when it has left (CR 113.7a). CR 609.7, 109.1 (Hylda group 3): a source is any object, a spell on the stack as well as a permanent
 * ("black and/or red sources"), so a filter that names no zone is read in the zone the source is in; the types the filter names still keep a spell that is not
 * of them out. `controller` is the player "you" stands for in the filter; `self` the permanent with the ability, for a filter that says `other` ("another source").
 */
export function damageSourceMatches(
  state: GameState,
  source: ObjectId,
  filter: ObjectFilter,
  controller: SeatId,
  self: ObjectId | null = null,
): boolean {
  const obj = objectOrLki(state, source);
  if (obj === null) return false;
  const read = filter.zone !== undefined ? filter : { ...filter, zone: obj.zone };
  // `self` is the permanent whose ability the filter belongs to, which "another source" (`other`) leaves out (Thor, Asgard's Avenger).
  // CR 607.2d (Collective Inferno): "of the chosen type" is what that permanent chose as it entered.
  const chosen = chosenOf(state, self);
  return matchesFilter(state, obj, read, {
    controller,
    source: self,
    ...(chosen === undefined ? {} : { sourceChosen: chosen }),
  });
}

/** Whether the shield applies to this damage event (scope, source and recipient). */
export function shieldApplies(
  state: GameState,
  shield: Shield,
  source: ObjectId,
  to: DamageRecipient,
  combat: boolean,
): boolean {
  const c = shield.change;
  if (c.scope !== 'all' && (c.scope === 'combat') !== combat) return false;
  // CR 510.2, 615.8: a used "next time" shield goes on preventing the combat damage of the step it was used in, and no more.
  if (
    c.spentAt !== undefined &&
    !(combat && c.spentAt === `${state.turn.number}:${state.turn.step}`)
  ) {
    return false;
  }
  if (c.sources !== undefined && !c.sources.includes(source)) return false;
  if (
    c.sourceFilter !== undefined &&
    !damageSourceMatches(state, source, c.sourceFilter.filter, c.sourceFilter.controller)
  ) {
    return false;
  }
  if (c.recipients?.kind === 'any') return true;
  if (c.recipients?.kind === 'each') {
    const obj = to.kind === 'object' ? state.objects[to.id] : undefined;
    return (
      obj !== undefined &&
      matchesFilter(state, obj, c.recipients.filter, {
        controller: c.recipients.controller,
        source: null,
      })
    );
  }
  return to.kind === 'object'
    ? shield.objects.includes(to.id)
    : (shield.players?.includes(to.seat) ?? false);
}
