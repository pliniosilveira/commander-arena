/**
 * Who declares the blockers when an effect takes that choice (CR 509.1a; Berserker's Frenzy, Odric, Brutal Hordechief, `controlBlocks`): this turn's effects are kept in the turn
 * log, this combat's in the combat, and the latest one that covers a defending player decides for that player.
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
import { opponentsOf } from '../state/ops';
import type { GameState } from '../state/types';

export function runControlBlocks(
  state: GameState,
  chooser: SeatId,
  effect: Extract<Effect, { kind: 'controlBlocks' }>,
): GameState {
  const combat = state.combat;
  if (effect.duration === 'combat') {
    if (combat === null) return state;
    const { blocksSuperseded: _old, ...rest } = combat;
    return { ...state, combat: { ...rest, blocksChosenBy: chooser } };
  }
  if (effect.defenders === 'opponents') {
    const theirs = opponentsOf(state, chooser);
    const blockChooserFor = { ...state.turnLog.blockChooserFor };
    for (const seat of theirs) blockChooserFor[seat] = chooser;
    return {
      ...state,
      turnLog: { ...state.turnLog, blockChooserFor },
      ...(combat?.blocksChosenBy === undefined
        ? {}
        : {
            combat: {
              ...combat,
              blocksSuperseded: [...new Set([...(combat.blocksSuperseded ?? []), ...theirs])],
            },
          }),
    };
  }
  const { blockChooserFor: _map, ...log } = state.turnLog;
  const turnLog = { ...log, blocksChosenBy: chooser };
  if (combat?.blocksChosenBy === undefined) return { ...state, turnLog };
  const { blocksChosenBy: _c, blocksSuperseded: _s, ...rest } = combat;
  return { ...state, turnLog, combat: rest };
}

/** The player an effect made the chooser of `defender`'s blocks, if any. */
export function blocksChooserOf(state: GameState, defender: SeatId): SeatId | undefined {
  const combat = state.combat;
  if (combat?.blocksChosenBy !== undefined && !combat.blocksSuperseded?.includes(defender)) {
    return combat.blocksChosenBy;
  }
  return state.turnLog.blockChooserFor?.[defender] ?? state.turnLog.blocksChosenBy;
}
