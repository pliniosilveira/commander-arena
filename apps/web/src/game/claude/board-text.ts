/**
 * The game summary as the Claude opponent reads it: compact lines, not JSON (the owner's Claude game: the summary
 * sent as JSON grew four times over the game and was most of the cost of each call; JSON spent about one token
 * for every two characters on keys, quotes and braces).
 *
 * - Every object keeps its id, the one a plan must use; nothing of the summary is dropped.
 * - Permanents are listed under their controller. Identical ones (same name and the same state: lands, tokens)
 *   share one line that lists all their ids; a commander always has its own line.
 * - A card's types, printed cost, rules text and support are not on its line: they are written once per name in
 *   the seat's card book (`CardBook`), which the client sends before the board as blocks that only ever grow
 *   (`learnCards`), so the prompt cache holds every card already listed and a call pays in full only for the
 *   cards it shows for the first time. In that game nine tenths of the card text of a call had been sent before.
 * - An object whose types, cost or text differ from its name's entry (a copy, an animated land), or whose name
 *   the book lacks, carries them on its own line.
 * Pure, except `learnCards`, which adds to the book it is given.
 */
import type { PlanSummary } from '@commander-arena/ai';

type SummaryObject = PlanSummary['battlefield'][number];

/** What the book says of a card name: as the first object seen with that name had it. */
export interface CardEntry {
  readonly types: string;
  readonly cost: string | null;
  readonly text: string | undefined;
  readonly unsupported: boolean;
}

/** The cards listed so far for one seat of one game, by name, in the order they were first seen. */
export type CardBook = Map<string, CardEntry>;

/** What precedes the first block of card lines. */
export const CARDS_HEADER =
  'Cards seen in this game, once per name: types; printed cost; rules text. A card stays listed after it leaves play.';

const UNSUPPORTED = 'UNSUPPORTED: its text does nothing';

function oneLine(text: string): string {
  return text.replace(/\s*\n\s*/g, ' / ');
}

/** What the object's line says after its id and name: its state, and anything that differs from its card entry. */
function stateParts(o: SummaryObject, card: CardEntry | undefined): string[] {
  const parts: string[] = [];
  if (o.pt !== null) parts.push(o.pt);
  if (o.tapped) parts.push('tapped');
  if (o.sick) parts.push('summoning sick');
  if (o.commander) parts.push('commander');
  if (o.token) parts.push('token');
  if (o.damage !== undefined) parts.push(`damage ${o.damage}`);
  for (const [kind, n] of Object.entries(o.counters ?? {}))
    parts.push(`${n} ${kind} counter${n === 1 ? '' : 's'}`);
  if (o.keywords !== undefined) parts.push(`keywords ${o.keywords.join(', ')}`);
  if (o.castNow !== undefined) parts.push(`castNow ${o.castNow}`);
  if (o.castNowLife !== undefined) parts.push(`castNowLife ${o.castNowLife}`);
  if (card === undefined) {
    // Not in the book: the line says everything itself.
    parts.push(`types ${o.types}`);
    if (o.cost !== null) parts.push(`cost ${o.cost}`);
    if (o.unsupported) parts.push(UNSUPPORTED);
    if (o.text !== undefined) parts.push(`text: ${oneLine(o.text)}`);
    return parts;
  }
  if (card.types !== o.types) parts.push(`types ${o.types}`);
  if (card.cost !== o.cost) parts.push(o.cost === null ? 'no cost' : `cost ${o.cost}`);
  if (card.text !== o.text)
    parts.push(o.text === undefined ? 'no rules text' : `text: ${oneLine(o.text)}`);
  if (card.unsupported !== (o.unsupported === true))
    parts.push(o.unsupported ? UNSUPPORTED : 'supported');
  return parts;
}

function objectLine(o: SummaryObject, cards: ReadonlyMap<string, CardEntry>): string {
  const parts = stateParts(o, cards.get(o.name));
  return `- ${o.id} ${o.name}${parts.length === 0 ? '' : `: ${parts.join(', ')}`}`;
}

/** The objects of one list, identical ones merged into one line of ids. */
function objectLines(
  list: readonly SummaryObject[],
  cards: ReadonlyMap<string, CardEntry>,
): string[] {
  const lines: (string | { ids: string[]; o: SummaryObject })[] = [];
  const groups = new Map<string, { ids: string[]; o: SummaryObject }>();
  for (const o of list) {
    const parts = stateParts(o, cards.get(o.name));
    if (o.commander) {
      lines.push(objectLine(o, cards));
      continue;
    }
    const key = `${o.name}\u0000${parts.join('\u0000')}`;
    const group = groups.get(key);
    if (group !== undefined) group.ids.push(o.id);
    else {
      const fresh = { ids: [o.id], o };
      groups.set(key, fresh);
      lines.push(fresh);
    }
  }
  return lines.map((l) => {
    if (typeof l === 'string') return l;
    if (l.ids.length === 1) return objectLine(l.o, cards);
    const parts = stateParts(l.o, cards.get(l.o.name));
    return `- ${l.ids.join(', ')} ${l.o.name} (${l.ids.length})${parts.length === 0 ? '' : `: ${parts.join(', ')}`}`;
  });
}

function cardLine(name: string, c: CardEntry): string {
  const head = [c.types, ...(c.cost === null ? [] : [`cost ${c.cost}`])];
  if (c.unsupported) head.push(UNSUPPORTED);
  return `- ${name} (${head.join('; ')})${c.text === undefined ? '' : `: ${oneLine(c.text)}`}`;
}

/**
 * Adds to `book` the names the summary shows (battlefield, the seat's hand, command zones) that it lacks, and
 * returns their lines, the next block to send; null when the summary shows no new name.
 */
export function learnCards(book: CardBook, s: PlanSummary): string | null {
  const lines: string[] = [];
  for (const o of [...s.battlefield, ...s.yourHand, ...s.commandZone]) {
    if (book.has(o.name)) continue;
    const entry: CardEntry = {
      types: o.types,
      cost: o.cost,
      text: o.text,
      unsupported: o.unsupported === true,
    };
    book.set(o.name, entry);
    lines.push(cardLine(o.name, entry));
  }
  return lines.length === 0 ? null : lines.join('\n');
}

function section(title: string, lines: readonly string[]): string {
  return lines.length === 0 ? `${title}: none.` : `${title}:\n${lines.join('\n')}`;
}

const NO_CARDS: ReadonlyMap<string, CardEntry> = new Map();

/** How many units of each kind, as "3 G, 1 G/W". */
function manaText(units: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const u of units) counts.set(u, (counts.get(u) ?? 0) + 1);
  return [...counts].map(([u, n]) => `${n} ${u}`).join(', ');
}

/**
 * The summary as compact lines, without its decklists (their own cached block, `decklistsText`) and without the
 * card texts `cards` holds (the blocks of `learnCards`). With no book every line carries its card's text.
 */
export function boardText(
  s: PlanSummary,
  cards: ReadonlyMap<string, CardEntry> = NO_CARDS,
): string {
  const seatIds = [
    ...new Set([...s.seats.map((x) => x.seat), ...s.battlefield.map((o) => o.controller)]),
  ];
  const out: string[] = [
    `Turn ${s.turn}, step ${s.step}, active seat ${s.activeSeat}. You are seat ${s.you}.`,
    section(
      'Players',
      s.seats.map(
        (x) =>
          `- seat ${x.seat}${x.you ? ' (you)' : ''}: life ${x.life}, poison ${x.poison}, hand ${x.handCount}, library ${x.libraryCount}, mana in pool ${x.manaInPool}, lands played ${x.landsPlayedThisTurn} of ${x.landPlaysAllowed}${x.lost ? ', has lost' : ''}`,
      ),
    ),
    `Mana you can make now: ${s.manaNow.length}${s.manaNow.length === 0 ? '' : ` (${manaText(s.manaNow)})`}.`,
    ...seatIds.map((seat) =>
      section(
        `Seat ${seat}${seat === s.you ? ' (you)' : ''} battlefield`,
        objectLines(
          s.battlefield.filter((o) => o.controller === seat),
          cards,
        ),
      ),
    ),
    section('Your hand', objectLines(s.yourHand, cards)),
    section(
      'Command zones',
      s.commandZone.map((o) => `${objectLine(o, cards)} (seat ${o.controller})`),
    ),
    section(
      'Graveyards',
      s.graveyards
        .filter((g) => g.cards.length > 0)
        .map((g) => `- seat ${g.seat}: ${g.cards.map((c) => `${c.id} ${c.name}`).join('; ')}`),
    ),
    section(
      'Exile',
      s.exile.map((o) => `- ${o.id} ${o.name} (owner seat ${o.owner})`),
    ),
    section(
      'Stack, bottom first',
      s.stack.map(
        (o) =>
          `- ${o.id} ${o.name}${o.ability ? ' (ability)' : ''}${o.cantBeCountered ? " (can't be countered)" : ''}, seat ${o.controller}${o.targets.length === 0 ? '' : `, targets ${o.targets.join(', ')}`}: ${oneLine(o.text)}`,
      ),
    ),
    section(
      'Combat',
      s.combat.map(
        (a) =>
          `- ${a.attacker} attacks ${a.target}${a.blockedBy.length === 0 ? ', unblocked' : `, blocked by ${a.blockedBy.join(', ')}`}`,
      ),
    ),
    section(
      'Commander damage taken (seat:commander)',
      Object.entries(s.commanderDamage).map(([key, n]) => `- ${key}: ${n}`),
    ),
    section(
      'legalNow',
      s.legalNow.map((l) => `- ${l}`),
    ),
  ];
  return out.join('\n\n');
}
