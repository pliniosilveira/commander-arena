/**
 * The dice overlay (issue 745): when a die is rolled or a coin flipped, a panel over the middle of the board shows who rolled, the dice
 * tumbling and then the result, large. What it shows comes from `dice-rolls.ts`.
 *
 * It listens to the store like the combat effects (`CombatEffects.tsx`), so it shows a roll the moment the snapshot arrives. The result is
 * information, not decoration, so it is shown even with the combat animations off or under `prefers-reduced-motion`: then without the tumble.
 * It never takes the pointer, never changes the game, and holds the animation gate while the dice tumble and the result is read, so the
 * autopilot's next pass waits for it (`policy/animation-gate.ts`), as it waits for a hit.
 */
import type { SeatId } from '@commander-arena/engine';
import { useEffect, useState } from 'react';
import type { Snapshot } from '../../game/protocol';
import { animationGate } from '../../policy/animation-gate';
import {
  currentAnimationSpeed,
  currentCombatAnimations,
  motionAllowed,
  SPEED_FACTOR,
} from '../panels/animations';
import { useStoreApi } from '../store-context';
import {
  ROLL_TIMING,
  type Roll,
  type RollGroup,
  rollAnnouncement,
  rollDuration,
  rollHeadline,
  rollResultText,
  rollsOf,
  tumbleFaces,
} from './dice-rolls';
import { markEffectsBusy } from './effects-busy';
import { type SeatTone, seatTone } from './seat-tone';
import './dice.css';

interface Shown {
  /** The snapshot's revision: a new roll replaces the one on screen. */
  readonly id: number;
  readonly groups: readonly RollGroup[];
  readonly tones: Readonly<Record<number, SeatTone>>;
  readonly viewer: SeatId;
  readonly seatCount: number;
  readonly motion: boolean;
  readonly scale: number;
}

export function DiceRolls() {
  const store = useStoreApi();
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    const onChange = (
      state: { snapshot: Snapshot | null },
      prev: { snapshot: Snapshot | null },
    ) => {
      const snapshot = state.snapshot;
      if (snapshot === prev.snapshot) return;
      // A new game or the menu: nothing of the old game stays on screen.
      if (snapshot === null) {
        setShown(null);
        return;
      }
      const groups = rollsOf(snapshot.steps);
      if (groups.length === 0) return;
      const motion = motionAllowed() && currentCombatAnimations();
      const scale = SPEED_FACTOR[currentAnimationSpeed()];
      const view = snapshot.view;
      const tones: Record<number, SeatTone> = {};
      for (const group of groups) tones[group.seat] = seatTone(view, group.seat);
      setShown({
        id: snapshot.revision,
        groups,
        tones,
        viewer: view.viewer,
        seatCount: view.seats.length,
        motion,
        scale,
      });
      if (motion) {
        animationGate.hold(rollDuration(scale, true));
        markEffectsBusy(rollDuration(scale, true));
      }
    };
    return store.subscribe(onChange);
  }, [store]);

  useEffect(() => {
    if (shown === null) return;
    const timer = setTimeout(
      () => setShown((now) => (now?.id === shown.id ? null : now)),
      rollDuration(shown.scale, shown.motion),
    );
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <div className="dice-overlay" role="status" aria-live="polite" data-testid="dice-overlay">
      {shown === null ? null : (
        <div
          key={shown.id}
          className="dice-panel"
          style={{ ['--dice-life' as string]: `${rollDuration(shown.scale, shown.motion)}ms` }}
        >
          <p className="dice-sr">{rollAnnouncement(shown.groups, shown.viewer, shown.seatCount)}</p>
          {shown.groups.map((group, index) => (
            <section
              key={group.key}
              className="dice-group"
              data-seat-tone={shown.tones[group.seat]}
              aria-hidden="true"
            >
              <h2 className="dice-headline">
                {rollHeadline(group, shown.viewer, shown.seatCount)}
              </h2>
              <div className="dice-row">
                {group.rolls.map((roll, r) => (
                  <RollFace
                    key={roll.key}
                    roll={roll}
                    seed={index * 31 + r}
                    motion={shown.motion}
                    scale={shown.scale}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

/** The frames of a roll's tumble: the faces shown in turn, the last one the result. */
function useTumble(roll: Roll, seed: number, motion: boolean, scale: number): number {
  const frames = Math.round(ROLL_TIMING.tumble / ROLL_TIMING.frame);
  const sides = roll.kind === 'die' ? roll.sides : 2;
  const result = roll.kind === 'die' ? roll.result : roll.result === 'heads' ? 1 : 2;
  const [frame, setFrame] = useState(motion ? 0 : frames - 1);
  useEffect(() => {
    if (!motion) return;
    const timer = setInterval(
      () =>
        setFrame((f) => {
          if (f + 1 >= frames - 1) clearInterval(timer);
          return Math.min(f + 1, frames - 1);
        }),
      ROLL_TIMING.frame * scale,
    );
    return () => clearInterval(timer);
  }, [motion, scale, frames]);
  return tumbleFaces(sides, result, frames, seed)[frame] ?? result;
}

function RollFace({
  roll,
  seed,
  motion,
  scale,
}: {
  roll: Roll;
  seed: number;
  motion: boolean;
  scale: number;
}) {
  const frames = Math.round(ROLL_TIMING.tumble / ROLL_TIMING.frame);
  const face = useTumble(roll, seed, motion, scale);
  const [settled, setSettled] = useState(!motion);
  useEffect(() => {
    if (!motion) return;
    const timer = setTimeout(() => setSettled(true), ROLL_TIMING.frame * (frames - 1) * scale);
    return () => clearTimeout(timer);
  }, [motion, scale, frames]);
  const state = settled ? 'settled' : 'tumbling';
  if (roll.kind === 'coin') {
    const side = face === 1 ? 'heads' : 'tails';
    return (
      <div className="dice-item" data-state={state}>
        <div className="dice-coin" data-side={side}>
          {side === 'heads' ? 'H' : 'T'}
        </div>
        <div className="dice-caption">
          {settled ? rollResultText(roll) : roll.call === null ? 'flipping' : `calls ${roll.call}`}
        </div>
      </div>
    );
  }
  const best = settled && roll.result === roll.sides;
  return (
    <div className="dice-item" data-state={state}>
      <div className={`dice-die${roll.sides === 6 ? ' dice-d6' : ''}${best ? ' dice-best' : ''}`}>
        {face}
      </div>
      <div className="dice-caption">
        {settled && roll.modifier !== undefined
          ? `${roll.modifier < 0 ? '−' : '+'}${Math.abs(roll.modifier)} = ${roll.total}`
          : `d${roll.sides}`}
      </div>
    </div>
  );
}
