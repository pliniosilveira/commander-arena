/** "Put this creature and each creature it's blocking on top of their owners' libraries, then those players shuffle" (Gomazoa; CR 701.24, 509.1g). */
import type { GameState, ResolutionContext } from '../state/types';
import { apnapOrder } from './select';
import { done, type StepOutcome } from './step-outcome';

export function shuffleSelfAndBlocked(state: GameState, res: ResolutionContext): StepOutcome {
  const onBattlefield = (id: keyof GameState['objects']) =>
    state.objects[id]?.zone === 'battlefield';
  const source = res.source;
  if (source === null || !onBattlefield(source)) return done(state);
  const blocked = (state.combat?.blocks ?? [])
    .filter((b) => b.blocker === source && onBattlefield(b.attacker))
    .map((b) => b.attacker);
  const ids = [...new Set([source, ...blocked])];
  const owners = new Set(ids.flatMap((id) => state.objects[id]?.owner ?? []));
  return done(
    state,
    [],
    [
      {
        kind: 'effect',
        effect: { kind: 'moveToZone', objects: { kind: 'boundObjects', ids }, to: 'library' },
      },
      ...apnapOrder(state, [...owners]).map((seat) => ({ kind: 'shuffle' as const, seat })),
    ],
  );
}
