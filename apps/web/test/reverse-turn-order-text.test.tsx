/**
 * The web side of "reverse the game's turn order" (Aeon Engine): the log line of the event, the words of the effect on the stack and in the chooser, the chip in the top bar and
 * the pass button of the end step, which names the seat whose turn follows in the direction the table goes now. The board layout stays on the real seating.
 */
import { type GameState, type GameView, syntheticCard } from '@commander-arena/engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { describeEvent } from '../src/game/describe';
import { GameHost } from '../src/game/host';
import { createAppStore } from '../src/store';
import { activationLabel, triggerGist } from '../src/ui/decisions/ability-label';
import { nextStepLabel } from '../src/ui/decisions/priority';
import { TurnTracker } from '../src/ui/panels/TurnTracker';
import { StoreProvider } from '../src/ui/store-context';

const state = {
  objects: {},
  cards: {},
  definitions: {},
  lki: {},
  pending: null,
} as unknown as GameState;

const logLine = (reversed: boolean) =>
  describeEvent({ kind: 'turnOrderReversed', reversed } as never, state, state, 0);

test('the log says the order is reversed, and that it is back to normal after a second reversal', () => {
  const first = logLine(true);
  expect(first?.text).toBe('The turn order is reversed.');
  expect(first?.level).toBe('major');
  expect(first?.seat).toBeNull();
  const second = logLine(false);
  expect(second?.text).toBe('The turn order is back to normal.');
});

test('the effect is said in the words of the card, on the stack and in the chooser', () => {
  const face = syntheticCard('SYNTHETIC Aeon Lever').faces[0];
  const ability = face?.abilities[0];
  if (ability === undefined || ability.kind !== 'activated') throw new Error('no ability');
  expect(triggerGist({ effect: ability.effect } as never, undefined)).toBe(
    "Reverse the game's turn order",
  );
  expect(activationLabel(undefined, { abilityIndex: 0, ability })).toContain(
    "Reverse the game's turn order",
  );
});

test('the end step button names the next turn in the direction of the table', () => {
  const seats = (lost: number[] = []) =>
    [0, 1, 2, 3].map((id) => ({ id, hasLost: lost.includes(id) }));
  const end = (activeSeat: number, extra: Record<string, unknown> = {}) =>
    nextStepLabel({
      viewer: 0,
      activeSeat,
      step: 'end',
      battlefield: [],
      combat: null,
      ...extra,
    } as never);
  const reversed = { turnOrderReversed: true as const };
  // default order 1, 2, 3, 0: with seat 1 active the next turn is Opponent 2's (seat 2)
  expect(end(1, { seats: seats() })).toBe("To Opponent 2's Turn");
  // reversed: 3, 2, 1, 0: seat 1 is followed by the viewer, seat 3 by Opponent 3's (seat 2)
  expect(end(1, { seats: seats(), ...reversed })).toBe('To Your Turn');
  expect(end(3, { seats: seats(), ...reversed })).toBe("To Opponent 2's Turn");
  expect(end(2, { seats: seats(), ...reversed })).toBe("To Opponent 1's Turn");
  // a seat that has lost is skipped in either direction
  expect(end(3, { seats: seats([2]), ...reversed })).toBe("To Opponent 1's Turn");
  // the step before seat 0 wraps round to seat 3 (the viewer is seat 2 here; opponents are numbered 1 to 3 in seat order, so seat 3 is Opponent 3)
  expect(end(0, { viewer: 2, seats: seats(), ...reversed })).toBe("To Opponent 3's Turn");
  // three seats, reversed: 2 is followed by 1, and 1 by the viewer
  expect(end(2, { seats: seats().slice(0, 3), ...reversed })).toBe("To Opponent 1's Turn");
  expect(end(1, { seats: seats().slice(0, 3), ...reversed })).toBe('To Your Turn');
  // two seats: the order cannot differ
  expect(end(1, { seats: seats().slice(0, 2), ...reversed })).toBe('To Your Turn');
});

async function gameWith(change: (view: GameView) => GameView) {
  const store = createAppStore({ client: new GameHost({ clock: () => 0 }) });
  await store.getState().startGame({ seed: 7, humanDeck: 'white-knights', aiDeck: 'swamp-forest' });
  const snap = store.getState().snapshot;
  if (snap === null) throw new Error('no game');
  store.setState({ snapshot: { ...snap, view: change(snap.view) } });
  return store;
}

const render = (store: Awaited<ReturnType<typeof gameWith>>, node: React.ReactNode) =>
  renderToStaticMarkup(
    <StoreProvider store={{ ...store, getInitialState: store.getState }}>{node}</StoreProvider>,
  );

test('the top bar says so while the turn order is reversed, and nothing otherwise', async () => {
  const normal = await gameWith((v) => v);
  expect(render(normal, <TurnTracker />)).not.toContain('data-turn-order-reversed');
  const reversed = await gameWith((v) => ({ ...v, turnOrderReversed: true as const }));
  const out = render(reversed, <TurnTracker />);
  expect(out).toContain('data-turn-order-reversed');
  expect(out).toContain('Turn order reversed');
});
