/**
 * The combat animation layer (issue 9, D-228): a hit is a lunge, a burst with rings and sparks, a
 * shaking recipient and a big number that lingers; a permanent that dies or is exiled leaves where
 * it stood, each way with its own look; a life total pulses and shows what it gained or lost. Each effect lasts about 1.5 to
 * 2 s at Normal speed, and the effects of one snapshot are queued and staggered
 * (`combat-effects.ts`) so each can be seen.
 *
 * It is visual only. It listens to the store, so it sees a snapshot the moment it arrives, before
 * React has redrawn the board: a dying permanent is still on the page then, and its tile is copied
 * to stay as a ghost. It plays with the Web Animations API on elements it adds itself to a layer
 * that ignores the pointer, never changes the game, and draws nothing under
 * `prefers-reduced-motion`, in a hidden tab or when the setting is off. The one thing it asks of
 * the rest of the page is to keep the slot of a permanent that left until its effect ends
 * (`departing.ts`). The game does not wait for the effects.
 */
import { useEffect, useRef } from 'react';
import type { Snapshot } from '../../game/protocol';
import {
  currentAnimationSpeed,
  currentCombatAnimations,
  motionAllowed,
  SPEED_FACTOR,
} from '../panels/animations';
import { useStoreApi } from '../store-context';
import { planCombat } from './combat-effects';
import { createPlayer } from './combat-fx-play';
import { clearSlots, holdSlot, releaseSlots } from './departing';
import { clearEffectsBusy, markEffectsBusy } from './effects-busy';

export function CombatEffects() {
  const store = useStoreApi();
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = layer.current;
    if (root === null) return;
    const player = createPlayer(root);
    const onChange = (
      state: { snapshot: Snapshot | null },
      prev: { snapshot: Snapshot | null },
    ) => {
      const snapshot = state.snapshot;
      // A new game, the menu, or the effects switched off: nothing of the old game stays on screen.
      if (snapshot === null || !currentCombatAnimations() || !motionAllowed()) {
        if (snapshot !== prev.snapshot) {
          player.clear();
          clearSlots();
          clearEffectsBusy();
        }
        return;
      }
      if (snapshot === prev.snapshot) return;
      // A take-back brings a card back with no step of its own.
      releaseSlots(snapshot.view.battlefield);
      if (snapshot.steps.length === 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const scale = SPEED_FACTOR[currentAnimationSpeed()];
      const plan = planCombat(snapshot.steps, prev.snapshot?.view ?? null, scale);
      if (plan.beats.length === 0) return;
      player.play(plan, scale);
      markEffectsBusy(plan.totalMs);
      // Before React redraws, so the board never shows the empty slot.
      for (const beat of plan.beats) {
        if (beat.kind === 'died') holdSlot(beat.id, beat.start + beat.duration);
      }
    };
    const unsubscribe = store.subscribe(onChange);
    return () => {
      unsubscribe();
      player.clear();
      clearSlots();
      clearEffectsBusy();
    };
  }, [store]);
  return <div className="fx-layer" ref={layer} aria-hidden="true" />;
}
