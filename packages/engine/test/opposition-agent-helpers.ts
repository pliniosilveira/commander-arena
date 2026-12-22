// Shared board and helpers of the Opposition Agent tests (CR 723.2, 701.23, 609.4b). The cards are SYNTHETIC (`src/cards/fixtures/synthetic-opposition-agent.ts`).
import { type ScenarioGame, SYNTHETIC_OPPOSITION_AGENT_LIST, scenario } from '../src/testing/index';

export const AGENT = 'SYNTHETIC Opposition Agent';
export const CONTROL_AGENT = 'SYNTHETIC Control Agent';
export const EXILE_AGENT = 'SYNTHETIC Exile Agent';
export const TUTOR = 'SYNTHETIC Instant Tutor';
export const CREATURE_TUTOR = 'SYNTHETIC Instant Creature Tutor';
export const GROUP_TUTOR = 'SYNTHETIC Group Tutor';
export const FETCH = 'SYNTHETIC Test Fetch';

const FILLER = Array.from({ length: 6 }, () => 'Plains');

/**
 * Seat 0 has the Agent (`agent`) and two Mountains on the battlefield and is the active player. Every other seat `n` has an Instant Tutor (`tutor<n>`), an Instant Creature Tutor
 * (`creature<n>`) in hand, a Test Fetch (`fetch<n>`) and three Islands on the battlefield, and a library of a Forest (`forest<n>`), Grizzly Bears (`bears<n>`), Giant Spider (`spider<n>`)
 * and Plains. Seat 0 has a library too (a Forest `forest0`, Grizzly Bears `bears0`).
 */
/** A scenario with the cards of the Agent fixtures defined. */
export function scene(seats: number): ReturnType<typeof scenario> {
  const b = scenario({ seats });
  for (const card of SYNTHETIC_OPPOSITION_AGENT_LIST) b.define(card);
  return b;
}

export function board(
  options: { seats?: number; agents?: readonly string[]; active?: number } = {},
): ReturnType<typeof scenario> {
  const seats = options.seats ?? 2;
  const b = scene(seats);
  const mine = b.seat(0);
  for (const [i, name] of (options.agents ?? [AGENT]).entries()) {
    mine.battlefield(name, { label: i === 0 ? 'agent' : `agent${i}` });
  }
  mine
    .battlefield('Mountain', { label: 'mountain1' })
    .battlefield('Mountain', { label: 'mountain2' });
  mine
    .library('Forest', { label: 'forest0' })
    .library('Grizzly Bears', { label: 'bears0' })
    .library(...FILLER);
  for (let seat = 1; seat < seats; seat++) {
    b.seat(seat)
      .hand(TUTOR, { label: `tutor${seat}` })
      .hand(CREATURE_TUTOR, { label: `creature${seat}` })
      .battlefield(FETCH, { label: `fetch${seat}` })
      .battlefield('Island', { label: `island${seat}a` })
      .battlefield('Island', { label: `island${seat}b` })
      .battlefield('Island', { label: `island${seat}c` })
      .library('Forest', { label: `forest${seat}` })
      .library('Grizzly Bears', { label: `bears${seat}` })
      .library('Giant Spider', { label: `spider${seat}` })
      .library(...FILLER);
  }
  return b;
}

export const built = (b: ReturnType<typeof board>, active = 0): ScenarioGame =>
  b.at('precombatMain', { active, turn: 3 }).build();

export const zoneOf = (g: ScenarioGame, label: string) => g.state.objects[g.id(label)]?.zone;

/** The pending search choice. */
export function searchDecision(g: ScenarioGame) {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards' || d.purpose !== 'search') {
    throw new Error(`expected a search choice, got ${d?.kind}`);
  }
  return d;
}

/** Gives priority to `seat` (the active player passes first when it is not them), casts the card `label` with mana, and lets it resolve down to the first decision. */
export function castAt(
  g: ScenarioGame,
  seat: number,
  label: string,
  targets: readonly string[] = [],
) {
  // Seats that hold priority before `seat` pass first.
  for (let n = 0; n < 8 && g.state.pending?.seat !== seat; n++)
    g.act(g.state.pending?.seat ?? seat).pass();
  g.act(seat).cast(label, { pay: true, ...(targets.length > 0 ? { targets } : {}) });
  g.passAll();
  return g;
}

/** The cards of a zone of a seat by card name, in the engine's order. */
export const exiledNamed = (g: ScenarioGame, name: string) => g.find({ name, zone: 'exile' });
