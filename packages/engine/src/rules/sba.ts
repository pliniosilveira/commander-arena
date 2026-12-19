/**
 * State-based actions (CR 704). All applicable actions are found against the same state and then
 * performed together as one event (CR 704.3); the caller repeats until none apply (CR 117.5).
 *
 * Implemented: 704.5a life, 704.5b empty library draw, 704.5c poison, 704.5d tokens off the
 * battlefield, 704.5f toughness 0, 704.5g lethal damage, 704.5h deathtouch damage, 704.5q +1/+1
 * and -1/-1 counters, 704.5i planeswalker loyalty, 704.5w battle defense, 704.6c commander damage,
 * 704.6d / 903.9a commander to the command zone.
 * 704.5m an Aura attached to an illegal object or to nothing, 704.5n an Equipment attached to an
 * illegal permanent, 704.5p any other attached permanent (rules/attach.ts).
 * 704.5j the legend rule (rules/legend-rule.ts): a `choosePermanent` decision for the controller.
 * 704.5y a battle whose protector can't be its protector (rules/battle-protector.ts): its controller chooses a new one, or it goes to its owner's graveyard.
 * 704.5g, 704.5h a regeneration shield replaces the destruction (rules/regenerate.ts, CR 701.19a).
 * 704.5s a Saga with as many lore counters as its final chapter number is sacrificed once none of
 * its chapter abilities is waiting or on the stack (rules/saga.ts; CR 714.4).
 * Not yet: Siege battles (CR 704.5v, which involves a triggered ability), spell copies.
 */
import type { CardId, ObjectId, SeatId } from '../ids';
import type { ChooseOptionDecision, NewDecision } from '../state/decisions';
import type { GameEvent, LossReason } from '../state/events';
import {
  definitionOf,
  getObject,
  getSeat,
  patchObject,
  patchSeat,
  removeFromZone,
} from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { duplicateRoles, illegalAttachments, illegalAuras, unattach } from './attach';
import { newProtectorChoices, protectorDecision, setProtector } from './battle-protector';
import { gainCitysBlessings } from './city-blessing';
import { controllerOf } from './control';
import { endLostControlEffects } from './control-effects';
import { askingFlow } from './damage-order';
import { settleDayNight } from './day-night';
import { derive } from './derive';
import { settleDestruction } from './destroy-replacement';
import { replacementSources } from './die-replacement';
import { completeDungeons } from './dungeon';
import { gainEnduringStories } from './enduring-story';
import { initiativeAfterLoss } from './initiative';
import { leaveGame } from './leave-game';
import { exemptFromLegendRule, type LegendCandidate, legendRuleDecision } from './legend-rule';
import { replaceLoss } from './lose-replacement';
import { keepsZeroLoyalty } from './loyalty-statics';
import { monarchAfterLoss } from './monarch';
import { endBrokenPairs } from './pairing-sba';
import { cannotLoseGame } from './player-protection';
import { endLostRingBearers } from './ring';
import { sacrificePermanent } from './sacrifice';
import { sagaIsDone } from './saga';
import { loseSectors, sectorDecision } from './sectors';
import { gainStartingSpeeds } from './speed';
import { settleStaticControl } from './static-control-sync';
import { moveObject, recordLastKnown } from './zones';

export interface SbaResult {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly performed: boolean;
  /**
   * A decision a player must make before checking continues: the owner's (CR 903.9a), or the
   * controller's choice among legendary duplicates (CR 704.5j).
   */
  readonly decision: NewDecision | null;
}

const COMMANDER_DAMAGE_LOSS = 21;

function hasIndestructible(state: GameState, obj: GameObject): boolean {
  return derive(state, obj).abilities.some(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'indestructible',
  );
}

export function commanderDamageKey(seat: SeatId, card: string): string {
  return `${seat}:${card}`;
}

function lossReasons(state: GameState): Map<SeatId, LossReason> {
  const reasons = new Map<SeatId, LossReason>();
  for (const seat of state.seats) {
    if (seat.hasLost) continue;
    // CR 104.3 (D-149): "You can't lose the game": none of these state-based actions makes the player lose.
    if (cannotLoseGame(state, seat.id)) continue;
    if (seat.life <= 0)
      reasons.set(seat.id, 'life'); // CR 704.5a
    else if (seat.drewFromEmptyLibrary)
      reasons.set(seat.id, 'emptyLibrary'); // CR 704.5b
    else if (seat.poison >= 10)
      reasons.set(seat.id, 'poison'); // CR 704.5c
    else {
      for (const [key, dmg] of Object.entries(state.commanderDamage)) {
        // CR 704.6c: 21 or more combat damage from the same commander.
        if (key.startsWith(`${seat.id}:`) && dmg >= COMMANDER_DAMAGE_LOSS) {
          reasons.set(seat.id, 'commanderDamage');
          break;
        }
      }
    }
  }
  return reasons;
}

export function checkStateBasedActions(input: GameState): SbaResult {
  const events: GameEvent[] = [];
  let state = input;
  let performed = false;

  // CR 611.2b (D-189): a control effect that lasts "for as long as you control this" ends for good as that stops being so. The state it leaves
  // behind (who controls what) is what everything below looks at, so the check is made again at once.
  const lostControl = endLostControlEffects(state);
  if (lostControl !== null) {
    return {
      state: lostControl.state,
      events: lostControl.events,
      performed: true,
      decision: null,
    };
  }

  // CR 613.1b, 506.4, 302.6: a static control effect ("The monarch controls enchanted creature.") began, changed hands or ended; the state it leaves is what everything
  // below looks at, so the check is made again at once.
  const settled = settleStaticControl(state);
  if (settled !== null) {
    return { state: settled.state, events: settled.events, performed: true, decision: null };
  }

  // CR 701.54a (D-196): a creature stops being a player's Ring-bearer when another player gains control of it.
  const lostBearer = endLostRingBearers(state);
  if (lostBearer !== null) {
    return {
      state: lostBearer.state,
      events: lostBearer.events,
      performed: true,
      decision: null,
    };
  }

  // CR 702.95e (D-285): a pair ends when either creature left, changed controller or stopped being a creature; the next pass goes on with the new state.
  const unpaired = endBrokenPairs(state);
  if (unpaired !== null) {
    return { state: unpaired.state, events: unpaired.events, performed: true, decision: null };
  }

  // CR 702.131b (D-264): Ascend, "any time you control ten or more permanents", is checked here; the next pass goes on with the new state.
  const blessed = gainCitysBlessings(state);
  if (blessed !== null) {
    return { state: blessed.state, events: blessed.events, performed: true, decision: null };
  }

  // Storied: "if you control three or more artifacts, legendaries, and/or Sagas, you have an enduring story", checked here as Ascend is.
  const storied = gainEnduringStories(state);
  if (storied !== null) {
    return { state: storied.state, events: storied.events, performed: true, decision: null };
  }

  // CR 702.145c, 702.145d, 702.145f, 702.145g: day and night follow the permanents with daybound and nightbound; the next pass goes on with the new state.
  const dayNight = settleDayNight(state);
  if (dayNight !== null) {
    return { state: dayNight.state, events: dayNight.events, performed: true, decision: null };
  }

  // CR 704.5aa, 702.179a: a player with a permanent with start your engines! and no speed gets speed 1.
  const started = gainStartingSpeeds(state);
  if (started !== null) {
    return { state: started.state, events: started.events, performed: true, decision: null };
  }

  // CR 704.5t, 309.6, 309.7: a venture marker on the bottommost room whose dungeon is the source of no room ability waiting or on the stack: the dungeon is completed.
  const dungeons = completeDungeons(state);
  if (dungeons !== null) {
    return { state: dungeons.state, events: dungeons.events, performed: true, decision: null };
  }

  // 1. Find everything against the unchanged state (CR 704.3).
  const losses = lossReasons(state);
  // CR 704.5f, 704.5i, 704.5w, not a destruction. CR 704.3: one permanent can meet two of these in one check (a creature planeswalker with toughness 0 and 0 loyalty);
  // it is put into the graveyard once, so each is listed once.
  const toGraveyard: GameObject[] = [];
  const toGraveyardOnce = (obj: GameObject) => {
    if (!toGraveyard.includes(obj)) toGraveyard.push(obj);
  };
  const destroyed: GameObject[] = []; // CR 704.5g, 704.5h
  const cease: GameObject[] = []; // CR 704.5d
  const annihilate: GameObject[] = []; // CR 704.5q
  const illegal = illegalAuras(state); // CR 704.5m
  // CR 303.7, 704.5z: a Role that is not the newest of its controller on a permanent goes to the graveyard like an Aura attached wrongly.
  const fallenAuras = [...illegal, ...duplicateRoles(state).filter((o) => !illegal.includes(o))];
  const unattached = illegalAttachments(state); // CR 704.5n, 704.5p
  const legendary: LegendCandidate[] = []; // CR 704.5j
  const finishedSagas: GameObject[] = []; // CR 704.5s
  const reprotected: { readonly object: GameObject; readonly seat: SeatId }[] = []; // CR 704.5y

  for (const obj of Object.values(state.objects)) {
    // CR 704.5d: a token in a zone other than the battlefield; an emblem is not one of those tokens, it stays in the command zone (CR 114.5, D-201). A phased-out
    // token is still on the battlefield (CR 702.26d: "Tokens continue to exist on the battlefield while phased out"), though the engine keeps it apart.
    if (obj.token && obj.zone !== 'battlefield' && obj.zone !== 'phased' && obj.emblem !== true) {
      cease.push(obj);
    }
    // CR 704.5e (D-654): a copy of a card is in a zone other than the stack or the battlefield (the copy an effect made in exile and that was not cast).
    if (obj.cardCopy === true && obj.zone !== 'stack' && obj.zone !== 'battlefield')
      cease.push(obj);
    if (obj.zone !== 'battlefield') continue;
    const d = derive(state, obj);
    if (d.supertypes.includes('legendary') && !exemptFromLegendRule(state, obj)) {
      legendary.push({ object: obj, name: d.name });
    }
    if (d.types.includes('creature') && d.toughness !== null) {
      if (d.toughness <= 0) toGraveyardOnce(obj);
      else if (
        // CR 704.5g, 704.5h: lethal damage, or any damage from a deathtouch source. Damage from a
        // source with wither or infect is not marked (CR 120.3d) but is still damage dealt, so the flag
        // alone says it was dealt.
        (obj.damage >= d.toughness || obj.damagedByDeathtouch) &&
        !hasIndestructible(state, obj)
      ) {
        destroyed.push(obj);
      }
    }
    if (sagaIsDone(state, obj, d)) finishedSagas.push(obj);
    if ((obj.counters['+1/+1'] ?? 0) > 0 && (obj.counters['-1/-1'] ?? 0) > 0) annihilate.push(obj);
    // CR 704.5i: a planeswalker with loyalty 0 is put into its owner's graveyard.
    // CR 101.2 (Sanctum Lurker): unless a `zeroLoyaltyKept` ability says it isn't.
    if (
      d.types.includes('planeswalker') &&
      (obj.counters.loyalty ?? 0) === 0 &&
      !keepsZeroLoyalty(state, obj)
    ) {
      toGraveyardOnce(obj);
    }
    // CR 704.5w: a non-Siege battle with defense 0 is put into its owner's graveyard.
    if (
      d.types.includes('battle') &&
      !d.subtypes.includes('Siege') &&
      (obj.counters.defense ?? 0) === 0
    ) {
      toGraveyardOnce(obj);
    }
    // CR 704.5y: a battle whose protector can't be its protector (left the game, or became its controller): its controller chooses another among their opponents; with none to
    // choose, the battle is put into its owner's graveyard; with more than one the question is asked below, when nothing else was performed.
    const protectors = newProtectorChoices(state, obj);
    if (protectors !== null) {
      const only = protectors[0];
      if (protectors.length === 0) {
        toGraveyardOnce(obj);
      } else if (protectors.length === 1 && only !== undefined) {
        reprotected.push({ object: obj, seat: only });
      }
    }
  }

  // CR 704.5h: deathtouch damage counts only until state-based actions are next checked. This check has read it, so a creature it did not destroy (an indestructible one)
  // no longer carries it; one it destroys keeps it, so that a destruction waiting for a replacement choice is found again by the next check.
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj?.damagedByDeathtouch === true && !destroyed.includes(obj)) {
      state = patchObject(state, id, { damagedByDeathtouch: false });
    }
  }

  // 2. Perform them together.
  for (const [seat, reason] of [...losses]) {
    // CR 614.1a, 104.3 (The Golden Throne): "If you would lose the game, instead ...": the player does not lose; the check is made again.
    const replaced = replaceLoss(state, seat);
    if (replaced !== null) {
      state = replaced.state;
      events.push(...replaced.events);
      losses.delete(seat);
      performed = true;
      continue;
    }
    state = patchSeat(state, seat, { hasLost: true, drewFromEmptyLibrary: false });
    events.push({ kind: 'playerLost', seat, reason });
    performed = true;
  }
  if (losses.size > 0) {
    // CR 800.4a: the seats that lost leave the game together, once all are marked (a game that goes on only).
    const left = leaveGame(state, [...losses.keys()]);
    state = left.state;
    events.push(...left.events);
    // CR 725.4 (D-127): a monarch who left the game hands the designation on as they leave.
    const handed = monarchAfterLoss(state);
    state = handed.state;
    events.push(...handed.events);
    // CR 726.4: the same for the initiative; the player who takes it ventures (CR 726.2).
    const initiative = initiativeAfterLoss(state);
    state = initiative.state;
    events.push(...initiative.events);
  }
  const clearFlag = state.seats.filter((s) => s.drewFromEmptyLibrary);
  for (const s of clearFlag) state = patchSeat(state, s.id, { drewFromEmptyLibrary: false });
  if (clearFlag.length > 0) performed = true;

  const order = (a: GameObject, b: GameObject) => a.timestamp - b.timestamp;
  // CR 704.3, 614.12 (D-133): the creatures put into graveyards in this check die together, so a "would die" replacement of
  // one of them replaces the deaths of the others even if it was moved first.
  const replacers = replacementSources(state);
  // D-283 (CR 603.10a, 704.3): the permanents put into graveyards in this check leave together, so what each was (and what abilities a neighbour
  // gave it) is recorded now, before the first of them moves.
  // D-323, CR 704.3, 704.5g, 704.5i: a creature that is also a planeswalker can be dealt lethal damage and have 0 loyalty in one check. It leaves the battlefield
  // once, and as a card put into the graveyard (no destruction for a regeneration shield to replace).
  const inGraveyardBatch = new Set([...toGraveyard, ...fallenAuras].map((o) => o.id));
  const destroyedOnce = destroyed.filter((o) => !inGraveyardBatch.has(o.id));
  // CR 800.4a: an object of a seat that lost in this check left the game with it, so it has no zone change to perform.
  const stillInGame = (o: GameObject) => state.objects[o.id] !== undefined;
  const batch = [
    ...toGraveyard,
    ...fallenAuras.filter((o) => !toGraveyard.includes(o)),
    ...destroyedOnce,
  ].filter(stillInGame);
  if (batch.length > 1) {
    const departedTogether = batch.map((obj) => obj.id);
    for (const obj of batch) state = recordLastKnown(state, obj, departedTogether);
  }
  // CR 704.5m: an Aura is put into the graveyard, not destroyed; the creature it enchanted may be
  // dying in the same check, which the next pass of the caller's loop settles.
  let waiting: NewDecision | null = null;
  for (const obj of batch.sort(order)) {
    // CR 701.19a, 704.5g (D-120): a regeneration shield replaces the destruction by lethal damage or
    // deathtouch with: remove the damage, tap it, remove it from combat. So does the Umbra armor of an Aura
    // on it (CR 702.89a, D-417): remove the damage and destroy the Aura. Only a destruction is replaced,
    // not a creature put into a graveyard for 0 toughness (CR 704.5f) or an Aura (CR 704.5m). With two or
    // more effects the controller chooses (CR 616.1, D-418): the creature waits, and is asked when
    // nothing else was performed in this check.
    const replaced = destroyed.includes(obj)
      ? settleDestruction(state, obj.id, false, askingFlow(), 'sba')
      : null;
    if (replaced?.kind === 'asked') {
      waiting ??= replaced.decision;
      continue;
    }
    if (replaced?.kind === 'replaced') {
      state = replaced.state;
      events.push(...replaced.events);
      performed = true;
      continue;
    }
    const result = moveObject(state, {
      object: obj.id,
      to: 'graveyard',
      replacers,
      ...(batch.length > 1 ? { lkiRecorded: true as const } : {}),
    });
    if (result.kind === 'done') {
      state = result.state;
      events.push(...result.events);
      performed = true;
    }
  }
  // CR 704.5s, 701.21a: the Saga's controller sacrifices it (so it is a sacrifice, not a death by
  // destruction, and indestructible does not matter). One that left in this check is skipped.
  for (const obj of finishedSagas.sort(order)) {
    const sacrificed = sacrificePermanent(state, obj.id, controllerOf(state, obj));
    if (sacrificed === null) continue;
    state = sacrificed.state;
    events.push(...sacrificed.events);
    performed = true;
  }
  for (const { object, from, reason } of unattached) {
    if (state.objects[object.id] === undefined) continue; // it left in the same check
    const r = unattach(state, object.id, from, reason);
    state = r.state;
    events.push(...r.events);
    performed = true;
  }
  for (const obj of cease) {
    const current = state.objects[obj.id];
    if (!current) continue;
    state = removeFromZone(state, current);
    const { [obj.id]: _gone, ...rest } = state.objects;
    state = { ...state, objects: rest };
    performed = true;
  }
  for (const obj of annihilate) {
    const current = state.objects[obj.id];
    if (!current) continue;
    const plus = current.counters['+1/+1'] ?? 0;
    const minus = current.counters['-1/-1'] ?? 0;
    const n = Math.min(plus, minus);
    state = patchObject(state, obj.id, {
      counters: { ...current.counters, '+1/+1': plus - n, '-1/-1': minus - n },
    });
    events.push({ kind: 'counterRemoved', object: obj.id, counter: '+1/+1', count: n });
    events.push({ kind: 'counterRemoved', object: obj.id, counter: '-1/-1', count: n });
    performed = true;
  }

  // CR 704.5y: the one player left who can protect a battle does so, and what attacked it stops attacking it.
  for (const { object, seat } of reprotected) {
    if (state.objects[object.id]?.zone !== 'battlefield') continue;
    state = setProtector(state, object.id, seat);
    performed = true;
  }

  // Space Beleren: with no permanent that has Space sculptor left, every sector assignment is lost.
  const withoutSectors = loseSectors(state);
  if (withoutSectors !== null) {
    state = withoutSectors;
    performed = true;
  }

  // 3. CR 704.5j: the legend rule is a choice, asked when nothing else was performed in this check;
  // the caller checks again after the answer. Then CR 903.9a: a commander that went to a graveyard
  // or exile since the last check. Entries that put a commander there during step 2 are handled on
  // the next iteration.
  // CR 616.1 (D-418): the question of a destruction that two or more replacement effects can replace.
  if (!performed && waiting !== null) return { state, events, performed: false, decision: waiting };
  if (!performed) {
    const duplicates = legendRuleDecision(state, legendary);
    if (duplicates !== null) return { state, events, performed: false, decision: duplicates };
    // CR 704.5y: the controller of a battle chooses its new protector among two or more opponents.
    const protector = protectorDecision(state);
    if (protector !== null) return { state, events, performed: false, decision: protector };
    // Space Beleren: a creature in no sector is assigned one by its controller (opponents of the sculptor first).
    const sector = sectorDecision(state);
    if (sector !== null) return { state, events, performed: false, decision: sector };
    const live = state.commanderWatch.filter((id) => {
      const o = state.objects[id];
      return o !== undefined && (o.zone === 'graveyard' || o.zone === 'exile');
    });
    if (live.length !== state.commanderWatch.length) {
      state = { ...state, commanderWatch: live };
    }
    const first = live[0];
    if (first !== undefined) {
      const obj = getObject(state, first);
      return {
        state,
        events,
        performed: false,
        decision: {
          kind: 'commanderZone',
          seat: obj.owner,
          card: obj.card as NonNullable<typeof obj.card>,
          object: obj.id,
          from: obj.zone === 'exile' ? 'exile' : 'graveyard',
        },
      };
    }
  }
  if (!performed) {
    const ordering = meldOrderDecision(state);
    state = ordering.state;
    if (ordering.decision !== null) {
      return { state, events, performed: false, decision: ordering.decision };
    }
  }
  return { state, events, performed, decision: null };
}

/**
 * CR 712.21a, 712.21b, 730.3a, 730.3b (D-279): the first of the groups of cards that a melded or merged permanent became, which the player entitled to has not yet arranged. An object that
 * is no longer in the zone it went to (a token component ceased to exist, a card moved) is left out; a group with fewer than two objects left, or whose cards are no longer next to each
 * other in a graveyard or a library (something moved or shuffled them), is dropped with nothing asked. The question names the objects still undecided, in their default order, and the
 * answer picks the one that goes next (`api.ts`, `answerMeldOrder`).
 */
function meldOrderDecision(state: GameState): {
  state: GameState;
  decision: Omit<ChooseOptionDecision, 'id'> | null;
} {
  const pending = state.meldOrders ?? [];
  let live = pending;
  for (const entry of pending) {
    const here = entry.objects.filter(
      (id) => state.objects[id]?.zone === entry.zone && state.objects[id]?.card != null,
    );
    // The zone a graveyard or a library belongs to is the owner's, who is not always the player asked (CR 712.21b: exile is ordered by the player who exiled it).
    const owner = state.objects[here[0] ?? entry.objects[0] ?? ('' as ObjectId)]?.owner;
    const list =
      entry.zone === 'exile'
        ? state.exile
        : owner === undefined
          ? []
          : entry.zone === 'library'
            ? (state.seats[owner]?.library ?? [])
            : (state.seats[owner]?.graveyard ?? []);
    const places = [...entry.objects, ...(entry.chosen ?? [])]
      .filter((id) => state.objects[id]?.zone === entry.zone)
      .map((id) => list.indexOf(id))
      .sort((a, b) => a - b);
    const together =
      entry.zone === 'exile' ||
      places.every((place, i) => i === 0 || place - (places[i - 1] ?? 0) === 1);
    if (here.length < 2 || !together) {
      live = live.filter((e) => e !== entry);
      continue;
    }
    const names = here.map((id) => definitionOf(state, state.objects[id]?.card as CardId).name);
    return {
      state: live === pending ? state : { ...state, meldOrders: live },
      decision: {
        kind: 'chooseOption',
        seat: entry.seat,
        purpose: 'meldOrder',
        options: names,
        meldOrder: { objects: here, zone: entry.zone },
        source: here[0] as ObjectId,
        sourceName: names.join(' and '),
        sourceOracleText: '',
      },
    };
  }
  return { state: live === pending ? state : { ...state, meldOrders: live }, decision: null };
}

/**
 * Ends the game when at most one seat remains (CR 104.2a, 104.3). If every remaining seat lost at
 * once the game is a draw (CR 104.4a; SPEC A14 states it for any number of seats).
 */
export function evaluateGameEnd(state: GameState): {
  state: GameState;
  events: readonly GameEvent[];
} {
  if (state.result) return { state, events: [] };
  const alive = state.seats.filter((s) => !getSeat(state, s.id).hasLost);
  if (alive.length >= 2) return { state, events: [] };
  if (alive.length === 0) {
    return {
      state: { ...state, result: { kind: 'draw' }, pending: null },
      events: [{ kind: 'gameEnded', result: 'draw', winner: null }],
    };
  }
  const winner = (alive[0] as NonNullable<(typeof alive)[0]>).id;
  return {
    state: { ...state, result: { kind: 'win', winner }, pending: null },
    events: [{ kind: 'gameEnded', result: 'win', winner }],
  };
}
