/** What a player's page gets of the tally of a game (`recap.ts`) once the game is over for them (issue 1222). */
import type { GameState, SeatId } from '@commander-arena/engine';
import { cardName, type Tally } from './recap';
import type {
  DeckRecap,
  GameRecap,
  RecapMarker,
  RecapMoment,
  RecapOut,
  RecapSwing,
  SeatStats,
} from './recap-types';

/** A board wipe, marked on the graph: a spell or ability that took this many permanents off the battlefield. */
const WIPE_MIN = 4;
const MAX_MOMENTS = 5;

/**
 * The recap of `seat`, or null while the game goes on for them. A player who left a game that others play on gets the game up to
 * there, or the whole of it once the AI players were asked to finish it (`whole`). Only `deck` holds anything hidden (their hand), and it is their own.
 */
export function recapFor(
  tally: Tally,
  state: GameState,
  seat: SeatId,
  whole = false,
): GameRecap | null {
  const ending = tally.endings[seat];
  if (ending === undefined && state.result === null) return null;
  const own = ending ?? tally;
  const of = whole ? tally : own;
  return {
    turns: of.turns.map(({ lifeAction: _, ...turn }) => turn),
    markers: markersOf(of),
    moments: momentsOf(of, seat),
    stats: state.seats.map((s) => statsOf(of, state, s.id)),
    deck: deckOf(own, state, seat),
  };
}

function markersOf(tally: Tally): RecapMarker[] {
  return [
    ...tally.casts,
    ...tally.losses.filter((l) => !l.combat && l.permanents >= WIPE_MIN),
    ...(tally.hit === null ? [] : [tally.hit]),
    ...tally.outs,
  ].sort(inOrder);
}

const inOrder = (a: RecapMoment, b: RecapMoment): number => a.action - b.action;

/** The biggest change of one player's life from one turn's end to the next one's. */
function swingOf(tally: Tally): RecapSwing | null {
  let best: RecapSwing | null = null;
  tally.turns.forEach((turn, i) => {
    const previous = tally.turns[i - 1];
    if (previous === undefined) return;
    turn.life.forEach((to, seat) => {
      const from = previous.life[seat];
      const action = turn.lifeAction[seat];
      if (to === null || from === null || from === undefined || action === undefined) return;
      if (Math.abs(to - from) <= (best === null ? 0 : Math.abs(best.to - best.from))) return;
      best = { kind: 'swing', turn: turn.turn, action, seat, from, to };
    });
  });
  return best;
}

/** How the game ended for `seat`: their own loss, else the last one of the others. */
function finalOut(tally: Tally, seat: SeatId): RecapOut | null {
  return tally.outs.find((o) => o.seat === seat) ?? tally.outs.at(-1) ?? null;
}

/** The moments, the most telling first until there are enough, then in the order they happened. */
function momentsOf(tally: Tally, seat: SeatId): RecapMoment[] {
  const final = finalOut(tally, seat);
  // The last player to go out ends the game, also one that went on without `seat`.
  const last = tally.outs.at(-1);
  const { hit } = tally;
  const swing = swingOf(tally);
  // One hit that was the whole swing is told once.
  const sameAsHit =
    swing !== null &&
    hit !== null &&
    swing.seat === hit.seat &&
    swing.turn === hit.turn &&
    swing.from - swing.to === hit.amount;
  const losses = tally.losses.reduce<Tally['losses'][number] | null>(
    (best, l) => (best === null || l.permanents > best.permanents ? l : best),
    null,
  );
  const ranked: (RecapMoment | null | undefined)[] = [
    final,
    last === final ? null : last,
    hit,
    sameAsHit ? null : swing,
    losses,
    ...tally.outs.filter((o) => o !== final && o !== last),
    tally.casts[0],
  ];
  const chosen = ranked.filter((m) => m !== null && m !== undefined).slice(0, MAX_MOMENTS);
  return chosen.sort((a, b) => inOrder(a, b) || (a === final ? 1 : b === final ? -1 : 0));
}

function statsOf(tally: Tally, state: GameState, seat: SeatId): SeatStats {
  const s = tally.seats[seat];
  const commanders = state.seats[seat]?.commanders ?? [];
  const casts = new Map<string, number>();
  for (const cast of tally.casts) {
    if (cast.seat === seat) casts.set(cast.name, (casts.get(cast.name) ?? 0) + 1);
  }
  // The engine's keys are "<victim>:<card>".
  const commanderDamage = Object.entries(tally.commanderDamage).flatMap(([key, amount]) => {
    const at = key.indexOf(':');
    const card = commanders.find((c) => c === key.slice(at + 1));
    const name = card === undefined ? null : cardName(state, card);
    return name === null ? [] : [{ name, to: Number(key.slice(0, at)), amount }];
  });
  return {
    seat,
    commanders: commanders.flatMap((c) => cardName(state, c) ?? []),
    combatDamage: s?.combatDamage ?? 0,
    otherDamage: s?.otherDamage ?? 0,
    commanderDamage,
    commanderCasts: [...casts].map(([name, times]) => ({ name, times })),
    lifeGained: s?.lifeGained ?? 0,
    cardsDrawn: s?.cardsDrawn ?? 0,
    landsPlayed: Object.values(s?.lands ?? {}).reduce((a, b) => a + b, 0),
    spellsCast: s?.spellsCast ?? 0,
    tokensCreated: s?.tokensCreated ?? 0,
    creaturesLost: s?.creaturesLost ?? 0,
  };
}

function deckOf(tally: Tally, state: GameState, seat: SeatId): DeckRecap {
  const mine = tally.seats[seat];
  const best = Object.entries(mine?.damageByCard ?? {}).reduce<[string, number] | null>(
    (top, entry) => (top === null || entry[1] > top[1] ? entry : top),
    null,
  );
  const last = tally.turns.at(-1);
  const lands = tally.turns
    .filter((t) => t.turn > 0 && t.activeSeat === seat)
    .map((t) => ({ t, played: mine?.lands[t.turn] ?? 0 }))
    // The game ended in this turn: the player may still have played a land.
    .filter(({ t, played }) => t !== last || played > 0)
    .map(({ t, played }) => ({ round: t.round, played }));
  const roundOfTurn = new Map(tally.turns.map((t) => [t.turn, t.round]));
  const commanders = (state.seats[seat]?.commanders ?? []).flatMap((card) => {
    const name = cardName(state, card);
    if (name === null) return [];
    const first = tally.casts.find((c) => c.seat === seat && c.name === name);
    return [{ name, round: first === undefined ? null : (roundOfTurn.get(first.turn) ?? null) }];
  });
  const hand =
    tally.hands[seat] ??
    (state.seats[seat]?.hand ?? []).flatMap((id) => {
      const card = state.objects[id]?.card;
      const name = card === null || card === undefined ? null : cardName(state, card);
      return name === null ? [] : [name];
    });
  return {
    bestCard: best === null ? null : { name: best[0], damage: best[1] },
    lands,
    commanders,
    hand: [...hand].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
  };
}
