/** Pure helpers of the recap (issue 1222): the words of its lines and the scale of its life graph. */
import type { SeatId } from '@commander-arena/engine';
import type { LogEntry } from '../../game/protocol';
import type {
  GameRecap,
  LifeChange,
  RecapMarker,
  RecapMoment,
  RecapTurn,
  SeatStats,
} from '../../game/recap-types';
import { midNameOf, seatNameOf, startNameOf, startPossessiveOf } from '../../game/seat-name';
import { turnOwner } from '../../game/turn-label';
import { lossText } from './game-over-model';

/** Who reads the recap: the names of the seats depend on it. */
export interface Reader {
  readonly viewer: SeatId;
  readonly seatCount: number;
}

const start = (seat: SeatId, r: Reader) => startNameOf(seat, r.viewer, r.seatCount);
const mid = (seat: SeatId, r: Reader) => midNameOf(seat, r.viewer, r.seatCount);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Start", "Your turn 5" or "Opponent 2's turn 5", as the log heads it. */
export function recapTurnLabel(turn: RecapTurn, r: Reader): string {
  if (turn.turn === 0) return 'Start';
  return `${turnOwner(turn.activeSeat, r.viewer, r.seatCount)} turn ${turn.round}`;
}

// ---- The scale of the graph ----

/** Life totals up to here never need squeezing. */
const SMALL_AXIS = 50;
/** The part of the graph's height the squeezed totals get. */
const SQUEEZED = 0.2;

export interface LifeScale {
  /** 0 at the bottom of the graph, 1 at its top; a total outside the graph is on its edge. */
  readonly at: (life: number) => number;
  /** Totals above this one are squeezed into the top of the graph; null when the scale is even. */
  readonly knee: number | null;
  /** The totals to write on the axis. */
  readonly ticks: readonly number[];
}

/**
 * The vertical scale. It is even up to the `knee`, chosen from the peak of a middling player, and squeezes what is above it into the top
 * of the graph, so that one player at 400 life does not flatten the others' lines.
 */
export function lifeScale(turns: readonly RecapTurn[]): LifeScale {
  const seats = turns[0]?.life.length ?? 0;
  const peaks = Array.from({ length: seats }, (_, seat) =>
    Math.max(0, ...turns.map((t) => t.life[seat] ?? 0)),
  ).sort((a, b) => a - b);
  const top = Math.max(SMALL_AXIS, ...peaks);
  const middling = peaks[Math.floor((peaks.length - 1) / 2)] ?? 0;
  const comfortable = Math.max(SMALL_AXIS, middling * 1.25);
  const knee = top > comfortable * 2 ? Math.ceil(comfortable / 10) * 10 : null;
  const even = knee ?? top;
  const height = knee === null ? 1 : 1 - SQUEEZED;
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const step = even <= 60 ? 10 : even <= 120 ? 20 : Math.ceil(even / 5 / 50) * 50;
  const ticks: number[] = [];
  for (let t = 0; t <= even; t += step) ticks.push(t);
  if (knee !== null) ticks.push(top);
  return {
    at: (life) =>
      knee !== null && life > knee
        ? clamp(height + ((life - knee) / (top - knee)) * SQUEEZED)
        : clamp((life / even) * height),
    knee,
    ticks,
  };
}

/** One for each player in seat order from the reader's, in pixels: a line is known without its colour. */
const DASHES: readonly (readonly number[])[] = [[], [7, 4], [2, 4], [10, 3, 2, 3]];

export const dashOf = (seat: SeatId, r: Reader): readonly number[] =>
  DASHES[((seat - r.viewer + r.seatCount) % r.seatCount) % DASHES.length] ?? [];

/** The rounds to write under the graph, each at the index of its first turn: about ten fit. */
export function roundTicks(turns: readonly RecapTurn[]): readonly { round: number; i: number }[] {
  const rounds = turns.flatMap((t, i) =>
    t.turn > 0 && t.round !== turns[i - 1]?.round ? [{ round: t.round, i }] : [],
  );
  const every = Math.max(1, Math.ceil(rounds.length / 10));
  return rounds.filter((_, n) => n % every === 0);
}

// ---- The words ----

const joined = (names: readonly string[]): string =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** "Krenko", "Krenko and Goblin" or "Krenko, Goblin and 3 others". */
function sourcesText(sources: readonly string[]): string {
  const names = [...new Set(sources)];
  if (names.length <= 3) return joined(names);
  return joined([...names.slice(0, 2), `${names.length - 2} others`]);
}

/** One line for a marker of the graph or a key moment. */
export function momentText(moment: RecapMoment, r: Reader): string {
  switch (moment.kind) {
    case 'out': {
      const text = lossText(moment.reason, moment.seat, r.viewer, r.seatCount);
      if (moment.reason !== 'life' || moment.blow === undefined) return text;
      const { amount, sources } = moment.blow;
      return `${text.slice(0, -1)} by ${amount} damage from ${sourcesText(sources)}.`;
    }
    case 'commander':
      return `${start(moment.seat, r)} cast ${moment.name}.`;
    case 'hit':
      return `The biggest hit: ${moment.source} dealt ${moment.amount} damage to ${mid(moment.seat, r)}.`;
    case 'losses': {
      const what = `${moment.permanents} permanents left the battlefield at once`;
      if (moment.combat) return `${what}, in combat.`;
      return moment.source === null ? `${what}.` : `${what}, because of ${moment.source}.`;
    }
    case 'swing':
      return `The biggest swing in one turn: ${mid(moment.seat, r)} went from ${moment.from} to ${moment.to} life.`;
  }
}

export const MARKER_NAMES: Readonly<Record<RecapMarker['kind'], string>> = {
  out: 'Player out',
  commander: 'Commander cast',
  losses: 'Board wipe',
  hit: 'Biggest hit',
};

export const MARKER_SIGNS: Readonly<Record<RecapMarker['kind'], string>> = {
  out: '✕',
  commander: '♛',
  losses: '✹',
  hit: '➹',
};

function changeText(change: LifeChange): string {
  if (change.source !== null) return `${-change.amount} damage from ${change.source}`;
  return change.amount > 0 ? `gained ${change.amount}` : `lost ${-change.amount}`;
}

export interface SeatAtTurn {
  readonly seat: SeatId;
  readonly name: string;
  readonly life: number | null;
  /** "from 31: 12 damage from Krenko, gained 3", or null when the life total did not change. */
  readonly change: string | null;
}

/** What the readout says of each player at a turn. */
export function readout(recap: GameRecap, index: number, r: Reader): readonly SeatAtTurn[] {
  const turn = recap.turns[index];
  if (turn === undefined) return [];
  return turn.life.map((life, seat) => {
    const changes = turn.changes.filter((c) => c.seat === seat);
    const from = recap.turns[index - 1]?.life[seat] ?? null;
    return {
      seat,
      name: seatNameOf(seat, r.viewer, r.seatCount),
      life,
      change:
        life === null || from === null || changes.length === 0
          ? null
          : `from ${from}: ${changes.map(changeText).join(', ')}`,
    };
  });
}

/** The readout in one sentence, for the turn slider's value ("Your turn 5. You 38, Opponent 12"). */
export function readoutText(recap: GameRecap, index: number, r: Reader): string {
  const turn = recap.turns[index];
  if (turn === undefined) return '';
  const seats = readout(recap, index, r).map((s) =>
    s.life === null
      ? `${s.name} out`
      : `${s.name} ${s.life} life${s.change === null ? '' : ` (${s.change})`}`,
  );
  return `${recapTurnLabel(turn, r)}. ${seats.join(', ')}`;
}

export interface StatRow {
  readonly label: string;
  /** One cell for each seat, in seat order. */
  readonly cells: readonly string[];
}

export function statRows(stats: readonly SeatStats[], r: Reader): readonly StatRow[] {
  const row = (label: string, cell: (s: SeatStats) => string | number): StatRow => ({
    label,
    cells: stats.map((s) => String(cell(s))),
  });
  const list = (items: readonly string[]) => (items.length === 0 ? '0' : items.join('; '));
  return [
    row('Combat damage to other players', (s) => s.combatDamage),
    row('Other damage to other players', (s) => s.otherDamage),
    row('Commander damage', (s) =>
      list(s.commanderDamage.map((d) => `${d.name}: ${d.amount} to ${mid(d.to, r)}`)),
    ),
    row('Commander casts', (s) => list(s.commanderCasts.map((c) => `${c.name}: ${c.times}`))),
    row('Life gained', (s) => s.lifeGained),
    row('Cards drawn', (s) => s.cardsDrawn),
    row('Lands played', (s) => s.landsPlayed),
    row('Spells cast', (s) => s.spellsCast),
    row('Tokens created', (s) => s.tokensCreated),
    row('Creatures that died', (s) => s.creaturesLost),
  ];
}

/** The lines of "How my deck did". */
export function deckLines(recap: GameRecap): readonly { label: string; text: string }[] {
  const { bestCard, commanders, lands, hand } = recap.deck;
  const missed = lands.filter((t) => t.played === 0).length;
  const counts = new Map<string, number>();
  for (const name of hand) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [
    {
      label: 'Best card',
      text:
        bestCard === null
          ? 'No card of yours dealt damage to another player.'
          : `${bestCard.name}, with ${bestCard.damage} damage to other players.`,
    },
    ...commanders.map((c) => ({
      label: commanders.length === 1 ? 'Commander' : c.name,
      text:
        c.round === null
          ? `${c.name} was never cast.`
          : `${c.name} was first cast in turn ${c.round}.`,
    })),
    {
      label: 'Lands played by turn',
      text:
        lands.length === 0
          ? 'The game ended before your first turn did.'
          : `${lands.map((t) => t.played).join(', ')} (${plural(missed, 'turn')} without a land).`,
    },
    {
      label: 'Still in your hand',
      text:
        hand.length === 0
          ? 'Nothing.'
          : `${[...counts].map(([name, n]) => (n === 1 ? name : `${name} ×${n}`)).join(', ')}.`,
    },
  ];
}

/** "Your life" or "Opponent 2's life": the head of a column of the table. */
export const lifeColumn = (seat: SeatId, r: Reader): string =>
  `${startPossessiveOf(seat, r.viewer, r.seatCount)} life`;

/** The log line of a moment: of the lines its action wrote, the one that names what happened, else the first of note. */
export function logLineOf(log: readonly LogEntry[], moment: RecapMoment): number | null {
  const lines = log.filter((e) => e.action?.index === moment.action);
  const major = lines.filter((e) => e.level === 'major');
  const words = {
    out: ' the game (',
    commander: moment.kind === 'commander' ? moment.name : '',
    hit: moment.kind === 'hit' ? ` deals ${moment.amount} ` : '',
    losses: ' dies',
    swing: ' damage to ',
  }[moment.kind];
  const seated = moment.kind === 'out' ? major.filter((e) => e.seat === moment.seat) : major;
  return (seated.find((e) => e.text.includes(words)) ?? major[0] ?? lines[0])?.id ?? null;
}
