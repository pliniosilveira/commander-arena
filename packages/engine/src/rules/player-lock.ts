/** Temporary player-wide protection and life-total lock (D-607). */
import type { Effect } from '../ast/types';
import type { CardType } from '../characteristics';
import type { SeatId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, ContinuousEffect, GameState } from '../state/types';
import { hasCantLose } from './player-cant-lose';
import { secretChoiceOf } from './secret-choice';
import { resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type PlayerLockEffect = Extract<
  Effect,
  { kind: 'grantPlayerProtectionEverything' | 'preventPlayerLifeTotalChange' }
>;

/** Whether any ongoing effect says this player's life total cannot change. */
export function lifeTotalIsLocked(state: GameState, seat: SeatId): boolean {
  return state.continuousEffects.some(
    (effect) =>
      effect.change.kind === 'playerCantChangeLifeTotal' && (effect.players ?? []).includes(seat),
  );
}

/**
 * Whether this player can't lose or pay life: their life total can't change, or they can't lose life (CR 119.8: an effect that would have them lose life does nothing, and a
 * cost that requires paying life can't be paid). Gaining life is asked with `lifeTotalIsLocked`, which "can't lose life" does not stop.
 */
export function lifeLossIsLocked(state: GameState, seat: SeatId): boolean {
  return lifeTotalIsLocked(state, seat) || hasCantLose(state, seat, 'life');
}

/** Whether an ongoing effect says this player can't cast spells (`playerCantCastSpells`, CR 101.2). */
export function castIsLocked(
  state: GameState,
  seat: SeatId,
  spellTypes?: readonly CardType[],
  /** Whether the spell would be cast from somewhere other than the player's own hand (CR 601.2a). */
  outsideOwnHand = false,
): boolean {
  return state.continuousEffects.some((effect) => {
    const change = effect.change;
    if (change.kind !== 'playerCantCastSpells' || !(effect.players ?? []).includes(seat)) {
      return false;
    }
    // CR 101.2 (Single Combat, Ranger-Captain of Eos): an effect that names card types stops only a spell with one of them (or with none of them: "noncreature"), and nothing
    // when the spell is not known.
    // CR 101.2 (Avatar's Wrath): only what is cast from outside the hand.
    if (change.fromOutsideOwnHand === true) return outsideOwnHand;
    const { spellTypes: stopped, notOfTypes: spared } = change;
    if (stopped === undefined && spared === undefined) return true;
    if (spellTypes === undefined) return false;
    return (
      (stopped === undefined || spellTypes.some((t) => stopped.includes(t))) &&
      (spared === undefined || !spellTypes.some((t) => spared.includes(t)))
    );
  });
}

/** "You can't cast additional spells this turn" (CR 101.2, 611.2a): the players named can't cast spells until the end of the turn. */
export function runPlayerCantCast(
  state: GameState,
  node: Extract<Effect, { kind: 'playerCantCastSpells' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const players = resolvePlayers(state, node.player, ctx, targets);
  if (players.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const made: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    players: [...players],
    until:
      node.duration === 'untilYourNextTurn'
        ? {
            kind: 'turnStart',
            seat: ctx.controller,
            turnsTaken: (stamped.seats[ctx.controller]?.turnsTaken ?? 0) + 1,
          }
        : node.duration === 'untilEndOfYourNextTurn'
          ? {
              // CR 500.1, 514.1: the cleanup step of the next turn of the controller, even when this turn is theirs.
              kind: 'turnEnd',
              seat: ctx.controller,
              turnsTaken: (stamped.seats[ctx.controller]?.turnsTaken ?? 0) + 1,
            }
          : 'endOfTurn',
    change: {
      kind: 'playerCantCastSpells',
      ...(node.spellTypes === undefined ? {} : { spellTypes: node.spellTypes }),
      ...(node.notOfTypes === undefined ? {} : { notOfTypes: node.notOfTypes }),
      ...(node.fromOutsideOwnHand === true ? { fromOutsideOwnHand: true as const } : {}),
    },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, made] });
}

/** "Your opponents can't gain life this turn" (CR 119.7, 611.2a): the players named can't gain life until the end of the turn. */
export function runPlayerCantGainLife(
  state: GameState,
  node: Extract<Effect, { kind: 'playerCantGainLife' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const players = resolvePlayers(state, node.player, ctx, targets);
  if (players.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const made: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    players: [...players],
    until: 'endOfTurn',
    change: { kind: 'playerCantGainLife' },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, made] });
}

/**
 * "You have no maximum hand size until your next turn" (CR 402.2, 514.1, 611.2a, 500.1): a continuous effect on the controller that ends as their next turn begins (the turn it resolves in is
 * not counted). `maximumHandSizeOf` reads it, ordered by its timestamp with the other effects that set a maximum hand size (CR 613.7, 613.11).
 */
export function runNoMaxHandSizeUntilNextTurn(state: GameState, seat: SeatId): StepOutcome {
  const [timestamp, stamped] = allocateTimestamp(state);
  const made: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    players: [seat],
    until: {
      kind: 'turnStart',
      seat,
      turnsTaken: (stamped.seats[seat]?.turnsTaken ?? 0) + 1,
    },
    change: { kind: 'playerNoMaxHandSize' },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, made] });
}

/**
 * "You ... gain protection from the chosen player until end of turn" (Guardian Archon, CR 702.16k): the players named have protection from the player the ability's source chose
 * secretly, read from the source as it is or as it last was (CR 113.7a). Nothing happens when it chose no player.
 */
export function runPlayerProtectionFromChosen(
  state: GameState,
  node: Extract<Effect, { kind: 'grantPlayerProtectionFromChosenPlayer' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const from = secretChoiceOf(state, ctx.source)?.player;
  const players = resolvePlayers(state, node.player, ctx, targets);
  if (from === undefined || players.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const made: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    players: [...players],
    until: 'endOfTurn',
    change: { kind: 'playerProtectionFromPlayer', from },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, made] });
}

/**
 * "You gain protection from the color of your choice until end of turn" (Seht's Tiger, CR 702.16, 608.2d): the players named have protection from the color a `chooseColor` earlier in
 * the same resolution chose (`ctx.sourceChosen.color`), until end of turn. Nothing happens when no color was chosen.
 */
export function runPlayerProtectionFromChosenColor(
  state: GameState,
  node: Extract<Effect, { kind: 'grantPlayerProtectionFromChosenColor' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const color = ctx.sourceChosen?.color;
  const players = resolvePlayers(state, node.player, ctx, targets);
  if (color === undefined || players.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const made: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    players: [...players],
    until: 'endOfTurn',
    change: { kind: 'playerProtectionFromColor', color },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, made] });
}

/** Applies the player-wide effect through the beginning of each named player's next turn. */
export function runPlayerLock(
  state: GameState,
  node: PlayerLockEffect,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const players = resolvePlayers(state, node.player, ctx, targets);
  if (players.length === 0) return done(state);
  let next = state;
  const made: ContinuousEffect[] = [];
  for (const seat of players) {
    const turnsTaken = (next.seats[seat]?.turnsTaken ?? 0) + 1;
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    made.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: [],
      players: [seat],
      // CR 611.2a, 514.2 (Flare of Fortitude): "until end of turn" ends in the cleanup step of this turn; the others end as the named player's next turn begins.
      until:
        node.kind === 'preventPlayerLifeTotalChange' && node.duration === 'untilEndOfTurn'
          ? 'endOfTurn'
          : { kind: 'turnStart', seat, turnsTaken },
      change: {
        kind:
          node.kind === 'grantPlayerProtectionEverything'
            ? 'playerProtectionEverything'
            : 'playerCantChangeLifeTotal',
      },
    });
  }
  return done({ ...next, continuousEffects: [...next.continuousEffects, ...made] });
}

/** "Damage that would reduce your life total to less than 1 reduces it to 1 instead" (Angel's Grace, CR 614.1a, 514.2): until the end of the turn, for the players named. */
export function runPlayerDamageLifeFloor(
  state: GameState,
  node: Extract<Effect, { kind: 'playerDamageLifeFloor' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const players = resolvePlayers(state, node.player, ctx, targets);
  if (players.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const made: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    players: [...players],
    until: 'endOfTurn',
    change: { kind: 'playerDamageLifeFloor' },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, made] });
}

/** "You don't lose unspent red mana as steps and phases end" (CR 500.5, 106.4, 514.2): until the end of the turn, for the players named. */
export function runPlayerKeepsUnspentMana(
  state: GameState,
  node: Extract<Effect, { kind: 'playerKeepsUnspentMana' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const players = resolvePlayers(state, node.player, ctx, targets);
  if (players.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const made: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    players: [...players],
    until: 'endOfTurn',
    change: { kind: 'playerKeepsUnspentMana', colors: node.colors },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, made] });
}

/** The life that damage takes from `seat`, when `life` is its total and the damage would take `lost`: an effect may stop it at 1 (CR 614.1a). */
export function lifeLostToDamage(
  state: GameState,
  seat: SeatId,
  life: number,
  lost: number,
): number {
  const floored = state.continuousEffects.some(
    (e) => e.change.kind === 'playerDamageLifeFloor' && (e.players ?? []).includes(seat),
  );
  // Only damage that would reduce the total: a player already below 1 goes on losing life.
  return floored && life >= 1 && life - lost < 1 ? life - 1 : lost;
}

/** "Players can't lose life this turn" and its siblings (Everybody Lives!): the players named are restricted until the end of the turn (CR 611.2a, 514.2). */
export function runPlayerCantLose(
  state: GameState,
  node: Extract<Effect, { kind: 'playerCantLose' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const players = resolvePlayers(state, node.player, ctx, targets);
  if (players.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const made: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    players: [...players],
    until: 'endOfTurn',
    change: { kind: 'playerCantLose', what: node.what },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, made] });
}
