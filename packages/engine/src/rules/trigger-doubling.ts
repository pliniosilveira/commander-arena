/**
 * "If a triggered ability of a Shaman or another Wizard you control triggers, that ability triggers an additional time." and "If a triggered ability of
 * equipped creature triggers, that ability triggers an additional time." (D-220, CR 603.2d): the static abilities `doubleTriggers` of the permanents on the
 * battlefield. Each one whose subject is the source of a triggered ability that has triggered makes it trigger once more: an exact copy of the pending
 * trigger (the same event, so the same subject, player and damage; the targets of each are chosen as it goes on the stack, CR 603.3d). Two such permanents make
 * three triggers. Only the triggered abilities of permanents (an ability with an index among the abilities of its source): not a delayed ability, the
 * monarch's, the Ring's, a reflexive one or a state trigger.
 *
 * With a `cause` (D-339, "If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that ability
 * triggers an additional time", CR 603.2d) only the triggers the event named causes count: the ability is a `castSpell` ability (it triggered on the cast of a
 * spell, or on the copy of one when it says "or copy"), the player who cast or copied is the controller of the doubler, and the spell is one the cause's filter
 * names. A trigger the spell brings about another way (a permanent becoming its target, a creature spell entering) has another event and is not doubled.
 *
 * With the cause `permanentEnters` (CR 603.2d, 603.6a) only the triggers a permanent entering causes count: `entersBattlefield`, `entersBatch` and `landfall`
 * abilities, whoever controls the permanent that enters (it may be the source itself).
 */
import { LOOK_BACK_TRIGGER_KINDS } from '../ast/features';
import type { Ability, StaticEffect, StaticSubject } from '../ast/types';
import type { CardType, Supertype } from '../characteristics';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameObject, GameState, PendingTrigger } from '../state/types';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { derive } from './derive';
import { matchesFilter } from './select';
import { objectOrLki } from './source-info';
import { staticConditionHolds } from './static-conditions';

type DoubleTriggers = Extract<StaticEffect, { kind: 'doubleTriggers' }>;

/** One `doubleTriggers` ability: whose triggers it names, and the cause that must have triggered them when it has one. */
interface Doubling {
  readonly subject: StaticSubject;
  readonly spellsToo?: true;
  readonly equipmentToo?: true;
  readonly cause: DoubleTriggers['cause'];
}

interface Doubler {
  readonly id: ObjectId;
  readonly controller: number;
  readonly doublings: readonly Doubling[];
}

function doublingsOf(
  abilities: readonly Ability[],
  state: GameState,
  source: GameObject,
): readonly Doubling[] {
  return abilities.flatMap((a) =>
    a.kind === 'static' &&
    a.static.kind === 'doubleTriggers' &&
    // Issue 81 (Windcrag Siege: "Mardu — ..."): the ability works only while its condition holds, read from the permanent that has it (CR 607.2d).
    (a.condition === undefined || staticConditionHolds(state, a.condition, source))
      ? [
          {
            subject: a.static.subject,
            cause: a.static.cause,
            ...(a.static.spellsToo === true ? { spellsToo: true as const } : {}),
            ...(a.static.equipmentToo === true ? { equipmentToo: true as const } : {}),
          },
        ]
      : [],
  );
}

/** The permanents on the battlefield with a `doubleTriggers` ability, as `derive` has them now. Empty for nearly every game (a cheap check first). */
function doublersOf(state: GameState): readonly Doubler[] {
  const out: Doubler[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const mayHave = copiableValues(state, obj).abilities.some(
      (a) => a.kind === 'static' && a.static.kind === 'doubleTriggers',
    );
    if (!mayHave) continue;
    const doublings = doublingsOf(derive(state, obj).abilities, state, obj);
    if (doublings.length > 0) out.push({ id, controller: controllerOf(state, obj), doublings });
  }
  return out;
}

function names(
  state: GameState,
  source: GameObject,
  doubler: Doubler,
  doubling: Doubling,
): boolean {
  const { subject } = doubling;
  if (subject.kind === 'attached') {
    return state.objects[doubler.id]?.attachedTo === source.id;
  }
  if (subject.kind === 'this') {
    if (source.id === doubler.id) return true;
    // CR 301.5, 603.10a: the Equipment attached to it, as it is now or as it was when the permanent left the battlefield.
    return (
      doubling.equipmentToo === true &&
      (state.lki[doubler.id]?.equipment?.some((e) => e.id === source.id) === true ||
        (source.attachedTo === doubler.id && derive(state, source).subtypes.includes('Equipment')))
    );
  }
  if (subject.kind !== 'filter') return false;
  if (subject.other === true && source.id === doubler.id) return false;
  const zone = doubling.spellsToo === true && source.zone === 'stack' ? 'stack' : 'battlefield';
  return matchesFilter(
    state,
    source,
    { ...subject.filter, zone },
    { controller: doubler.controller, source: doubler.id },
  );
}

/**
 * Whether `trigger` triggered because a creature died (CR 700.4: put into a graveyard from the battlefield; a creature by its last-known information, CR 603.10a). The
 * triggers that can see that: `dies`, `leavesBattlefield`, `destroyedByEffect`, a card put into a graveyard, and the batches, which count when one of the creatures that died
 * is one they name. A trigger on a sacrifice has another event.
 */
function causedByDeath(
  state: GameState,
  trigger: PendingTrigger,
  events: readonly GameEvent[],
): boolean {
  if (trigger.ability.kind !== 'triggered') return false;
  const when = trigger.ability.trigger;
  const deaths = events.flatMap((e) => {
    if (e.kind !== 'zoneChanged' || e.fromZone !== 'battlefield' || e.toZone !== 'graveyard') {
      return [];
    }
    const types = state.lki[e.from]?.characteristics.types;
    return types?.includes('creature') === true ? [{ old: e.from, now: e.to }] : [];
  });
  if (deaths.length === 0) return false;
  switch (when.kind) {
    case 'dies':
    case 'leavesBattlefield':
    case 'destroyedByEffect':
      return deaths.some((d) => d.old === trigger.subject);
    case 'putIntoGraveyard':
      return deaths.some(
        (d) => d.now === trigger.subject || (trigger.cards?.includes(d.now) ?? false),
      );
    case 'diesBatch':
    case 'leavesBatch':
      return deaths.some((d) => {
        const dead = state.lki[d.old]?.object;
        return (
          dead !== undefined &&
          matchesFilter(
            state,
            dead,
            { ...when.what, zone: 'battlefield' },
            { controller: trigger.controller, source: trigger.source ?? d.old },
          )
        );
      });
    default:
      return false;
  }
}

/**
 * Whether `trigger` triggered because a permanent with one of the `cause`'s supertypes or card types entered or left the battlefield (Gandalf the White; CR 603.2d, 603.6a,
 * 603.6c), under any player's control. The permanent is read as it is on the battlefield, or as it last was there (CR 603.10a). The triggers that see an entering:
 * `entersBattlefield`, `entersBatch`, `landfall`; a leaving: `dies`, `destroyedByEffect`, `leavesBattlefield`, a card put into a graveyard, an exiled batch, and the batches of
 * the dead and the departed, and of a permanent sacrificed.
 */
function causedByEnteringOrLeaving(
  state: GameState,
  trigger: PendingTrigger,
  cause: Extract<NonNullable<DoubleTriggers['cause']>, { kind: 'permanentEntersOrLeaves' }>,
  events: readonly GameEvent[],
): boolean {
  if (trigger.ability.kind !== 'triggered') return false;
  const when = trigger.ability.trigger;
  const named = (of: { supertypes: readonly Supertype[]; types: readonly CardType[] }) =>
    cause.supertypes.some((t) => of.supertypes.includes(t)) ||
    cause.types.some((t) => of.types.includes(t));
  if (
    when.kind === 'entersBattlefield' ||
    when.kind === 'landfall' ||
    when.kind === 'entersBatch'
  ) {
    const entered = when.kind === 'entersBatch' ? (trigger.cards ?? []) : [trigger.subject];
    return entered.some((id) => {
      if (id === null) return false;
      const live = state.objects[id];
      const known =
        live?.zone === 'battlefield' ? derive(state, live) : state.lki[id]?.characteristics;
      return known !== undefined && named(known);
    });
  }
  const departed = events.flatMap((e) => {
    if (e.kind !== 'zoneChanged' || e.fromZone !== 'battlefield') return [];
    const known = state.lki[e.from]?.characteristics;
    return known !== undefined && named(known) ? [{ old: e.from, now: e.to }] : [];
  });
  if (departed.length === 0) return false;
  const about = (d: { old: ObjectId; now: ObjectId }) =>
    [trigger.subject, ...(trigger.cards ?? [])].some((id) => id === d.old || id === d.now);
  switch (when.kind) {
    case 'dies':
    case 'destroyedByEffect':
    case 'leavesBattlefield':
    case 'putIntoGraveyard':
    case 'exiledBatch':
    // CR 701.21a: a sacrifice is the permanent leaving the battlefield, though the trigger's words name the sacrifice.
    case 'permanentSacrificed':
      return departed.some(about);
    case 'diesBatch':
    case 'leavesBatch':
      return departed.some((d) => {
        const gone = state.lki[d.old]?.object;
        return (
          gone !== undefined &&
          (when.kind !== 'diesBatch' || state.objects[d.now]?.zone === 'graveyard') &&
          matchesFilter(
            state,
            gone,
            { ...when.what, zone: 'battlefield' },
            { controller: trigger.controller, source: trigger.source ?? d.old },
          )
        );
      });
    default:
      return false;
  }
}

/**
 * Whether the event that made `trigger` trigger is the one `cause` names (CR 603.2d): a cast trigger (`castSpell`) of a spell, or of a copy put onto the stack, that the
 * controller of the doubler cast or copied ("you casting or copying") and that the cause's filter names, read as the spell is on the stack or last was (CR 113.7a).
 */
function causedBy(
  state: GameState,
  trigger: PendingTrigger,
  doubler: Doubler,
  cause: NonNullable<DoubleTriggers['cause']>,
  events: readonly GameEvent[],
): boolean {
  if (cause.kind === 'creatureDies') return causedByDeath(state, trigger, events);
  if (cause.kind === 'permanentEntersOrLeaves') {
    return causedByEnteringOrLeaving(state, trigger, cause, events);
  }
  if (cause.kind === 'creatureAttacks') {
    // CR 603.2d (issue 81): the event is a creature attacking, whoever controls it. With `byYou` (Wulfgar of Icewind Dale) the attacker is a creature the doubler's controller controls.
    if (trigger.ability.kind !== 'triggered') return false;
    const kind = trigger.ability.trigger.kind;
    if (kind === 'attackBatch') {
      if (cause.byYou !== true) return true;
      // One declaration is made by one player: its creatures are the attackers of the batch (or, without the list, the declaring player is the trigger's player).
      const attackers = trigger.attackers ?? [];
      if (attackers.length === 0) return trigger.player === doubler.controller;
      return attackers.some((id) => {
        const attacker = objectOrLki(state, id);
        return attacker !== null && controllerOf(state, attacker) === doubler.controller;
      });
    }
    if (kind !== 'attacks') return false;
    if (cause.byYou !== true) return true;
    if (trigger.subject === null) return false;
    const attacker = objectOrLki(state, trigger.subject);
    return attacker !== null && controllerOf(state, attacker) === doubler.controller;
  }
  if (cause.kind === 'permanentTurnedFaceUp') {
    // CR 603.2d, 701.40b (Panoptic Projektor): the event is a face-down permanent turned face up, by any player.
    return trigger.ability.kind === 'triggered' && trigger.ability.trigger.kind === 'turnedFaceUp';
  }
  if (cause.kind === 'cardDrawn') {
    // CR 603.2d, 121.1 (Krang, the All-Powerful): the event is a player drawing a card, whoever draws it.
    return trigger.ability.kind === 'triggered' && trigger.ability.trigger.kind === 'drawn';
  }
  if (cause.kind === 'creatureDealtDamage') {
    // CR 603.2d, 120.3 (Wayta, Trainer Prodigy): the event is a creature the doubler's controller controls being dealt damage, by any source. The creature is the one the trigger is about.
    if (trigger.ability.kind !== 'triggered' || trigger.ability.trigger.kind !== 'dealtDamage') {
      return false;
    }
    if (trigger.subject === null) return false;
    const damaged = objectOrLki(state, trigger.subject);
    return (
      damaged !== null &&
      derive(state, damaged).types.includes('creature') &&
      controllerOf(state, damaged) === doubler.controller
    );
  }
  if (cause.kind === 'creatureDealsCombatDamageToPlayer') {
    // CR 603.2d, 510.2 (Felix Five-Boots): the event is combat damage a creature the doubler's controller controls deals to a player.
    if (trigger.ability.kind !== 'triggered') return false;
    const kind = trigger.ability.trigger;
    if (kind.kind === 'dealsCombatDamage') {
      // `player` is set exactly when the damaged object is a player (a creature, a planeswalker or a battle has none).
      if (trigger.player === undefined || trigger.subject === null) return false;
      const dealer = objectOrLki(state, trigger.subject);
      return (
        dealer !== null &&
        derive(state, dealer).types.includes('creature') &&
        controllerOf(state, dealer) === doubler.controller
      );
    }
    // A batch names its sources by a filter, not one object: it counts when every source it can name is a creature of the doubler's controller.
    return (
      kind.kind === 'combatDamageBatch' &&
      kind.what.controller === 'you' &&
      (kind.what.types?.includes('creature') ?? false) &&
      trigger.controller === doubler.controller
    );
  }
  if (cause.kind === 'permanentEnters') {
    // CR 603.2d, 603.6a: the event is a permanent entering, whoever controls it (a token too).
    const kind = trigger.ability.kind === 'triggered' ? trigger.ability.trigger.kind : null;
    if (cause.matching !== undefined) {
      // The permanents whose entering the trigger is about: its subject, or all those a batch trigger names.
      if (kind !== 'entersBattlefield' && kind !== 'landfall' && kind !== 'entersBatch') {
        return false;
      }
      const matching = cause.matching;
      const entered = kind === 'entersBatch' ? (trigger.cards ?? []) : [trigger.subject];
      return entered.some((id) => {
        const obj = id === null ? null : objectOrLki(state, id);
        return (
          obj !== null &&
          matchesFilter(
            state,
            obj,
            { ...matching, zone: 'battlefield' },
            { controller: doubler.controller, source: doubler.id },
          )
        );
      });
    }
    if (cause.entering === undefined) {
      return kind === 'entersBattlefield' || kind === 'entersBatch' || kind === 'landfall';
    }
    // Issue 105 (Panharmonicon): only the entering of a permanent of one of the card types, which the trigger's subject is (a land that is also an artifact causes a landfall one too).
    if (kind !== 'entersBattlefield' && kind !== 'landfall') return false;
    if (trigger.subject === null) return false;
    const entering = objectOrLki(state, trigger.subject);
    if (entering === null) return false;
    const types = derive(state, entering).types;
    return cause.entering.some((t) => types.includes(t));
  }
  if (trigger.ability.kind !== 'triggered' || trigger.ability.trigger.kind !== 'castSpell') {
    return false;
  }
  if (trigger.player !== doubler.controller || trigger.subject === null) return false;
  const spell = objectOrLki(state, trigger.subject);
  if (spell === null) return false;
  return matchesFilter(state, spell, cause.spell, {
    controller: doubler.controller,
    source: doubler.id,
  });
}

/**
 * The permanents that left the battlefield in `events` and had a `doubleTriggers` ability as they left, from their last-known information (CR 603.10a):
 * a "leaves the battlefield" or "dies" ability looks back in time, and so does the doubling of it (a Wizard that dies together with the permanent that
 * doubles it still has its ability triggered an additional time).
 */
function departedDoublers(state: GameState, events: readonly GameEvent[]): readonly Doubler[] {
  const out: Doubler[] = [];
  for (const event of events) {
    // D-277 (CR 712.21): one melded permanent leaves; the second card's event is not another permanent. CR 603.6c: a permanent that left the game with its owner left too.
    const from =
      event.kind === 'zoneChanged' && event.fromZone === 'battlefield' && event.component !== true
        ? event.from
        : event.kind === 'permanentLeftGame'
          ? event.object
          : null;
    if (from === null) continue;
    const known = state.lki[from];
    if (known === undefined) continue;
    const doublings = doublingsOf(known.abilities, state, known.object);
    if (doublings.length > 0) {
      out.push({ id: from, controller: known.object.controller, doublings }); // stored controller: frozen with the effective one as it left
    }
  }
  return out;
}

/**
 * The triggers found, with one more copy of each for every permanent whose `doubleTriggers` names its source (CR 603.2d). `events` are the events they were
 * found from: for an ability that looks back in time the permanents that left in them count too.
 */
export function withDoubledTriggers(
  state: GameState,
  found: readonly PendingTrigger[],
  events: readonly GameEvent[] = [],
): readonly PendingTrigger[] {
  if (found.length === 0) return found;
  const present = doublersOf(state);
  const departed = departedDoublers(state, events);
  if (present.length === 0 && departed.length === 0) return found;
  const out: PendingTrigger[] = [];
  for (const trigger of found) {
    out.push(trigger);
    const source = trigger.source === null ? null : objectOrLki(state, trigger.source);
    if (source === null || trigger.abilityIndex < 0 || trigger.ability.kind !== 'triggered') {
      continue;
    }
    const lookBack = LOOK_BACK_TRIGGER_KINDS.includes(trigger.ability.trigger.kind);
    const doublers = lookBack ? [...present, ...departed] : present;
    for (const doubler of doublers) {
      const doubles = doubler.doublings.some(
        (doubling) =>
          names(state, source, doubler, doubling) &&
          (doubling.cause === undefined ||
            causedBy(state, trigger, doubler, doubling.cause, events)),
      );
      if (doubles) out.push(trigger);
    }
  }
  return out;
}
