/**
 * The screen of every game, a duel included (docs/MORE_OPPONENTS_INVESTIGATION.md, "Board plan"):
 * `TableBoard`, whose flow cell holds the turn box, the decision dock (drawn into `.game-dock-slot`)
 * and the stack. The log, the settings and the report button sit at the bottom right.
 */
import { useState } from 'react';
import { DecisionLayer } from '../decisions/DecisionLayer';
import { DockSlotContext } from '../decisions/dock-slot';
import { DockBar } from '../panels/DockBar';
import { StackPanel } from '../panels/StackPanel';
import { TurnTracker } from '../panels/TurnTracker';
import { ConnectionBanner } from '../screens/ConnectionBanner';
import { GameOver } from '../screens/GameOver';
import { HonestyBanner } from '../screens/HonestyBanner';
import { useApp } from '../store-context';
import { CombatEffects } from './CombatEffects';
import { DiceRolls } from './DiceRolls';
import { PreviewPanel } from './PreviewPanel';
import { TableBoard } from './TableBoard';

export function TableGame() {
  const [dockSlot, setDockSlot] = useState<HTMLElement | null>(null);
  // A duel keeps the test id `game` (the browser tests start duels); a game with more seats has its own.
  const seats = useApp((s) => s.snapshot?.view.seats.length ?? 0);
  return (
    <div className="game" data-testid={seats > 2 ? 'game-table-board' : 'game'}>
      <DockSlotContext.Provider value={dockSlot}>
        <div className="game-main">
          <DecisionLayer>
            <TableBoard
              flow={
                <>
                  <TurnTracker />
                  <div className="game-dock-slot" ref={setDockSlot} />
                  <StackPanel />
                </>
              }
            />
          </DecisionLayer>
        </div>
      </DockSlotContext.Provider>
      <PreviewPanel />
      <DockBar />
      <HonestyBanner />
      <GameOver />
      <ConnectionBanner />
      <CombatEffects />
      <DiceRolls />
    </div>
  );
}
