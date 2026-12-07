/**
 * The game summary as the Claude opponent reads it: compact lines, not JSON (the owner's Claude game: the summary
 * sent as JSON grew four times over the game and was most of the cost of each call; JSON spent about one token
 * for every two characters on keys, quotes and braces).
 *
 * - Every object keeps its id, the one a plan must use; nothing of the summary is dropped.
 * - Permanents are listed under their controller. Identical ones (same name and the same state: lands, tokens)
 *   share one line that lists all their ids; a commander always has its own line.
 * - A card's rules text, types, printed cost and support are written once, in "Cards", for every name on the
 *   battlefield, in a hand or in a command zone. An object whose types or text differ from its name's entry
 *   (a copy, an animated land) carries its own.
 * Pure.
 */
import type { PlanSummary } from '@commander-arena/ai';

type SummaryObject = PlanSummary['battlefield'][number];

interface CardEntry {
  readonly types: string;
  readonly cost: string | null;
  readonly text: string | undefined;
  readonly unsupported: boolean;
}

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
  if (card !== undefined && card.types !== o.types) parts.push(`types ${o.types}`);
  if (card !== undefined && card.text !== o.text)
    parts.push(o.text === undefined ? 'no rules text' : `text: ${oneLine(o.text)}`);
  if (card !== undefined && card.unsupported !== (o.unsupported === true))
    parts.push(o.unsupported ? 'unsupported' : 'supported');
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

function cardEntries(objects: readonly SummaryObject[]): Map<string, CardEntry> {
  const cards = new Map<string, CardEntry>();
  for (const o of objects) {
    if (cards.has(o.name)) continue;
    cards.set(o.name, {
      types: o.types,
      cost: o.cost,
      text: o.text,
      unsupported: o.unsupported === true,
    });
  }
  return cards;
}

function cardLine(name: string, c: CardEntry): string {
  const head = [c.types, ...(c.cost === null ? [] : [`cost ${c.cost}`])];
  if (c.unsupported) head.push('UNSUPPORTED: its text does nothing');
  return `- ${name} (${head.join('; ')})${c.text === undefined ? '' : `: ${oneLine(c.text)}`}`;
}

function section(title: string, lines: readonly string[]): string {
  return lines.length === 0 ? `${title}: none.` : `${title}:\n${lines.join('\n')}`;
}

/** The summary without its decklists (they are their own cached block, `decklistsText`), as compact lines. */
export function boardText(s: PlanSummary): string {
  const objects = [...s.battlefield, ...s.yourHand, ...s.commandZone];
  const cards = cardEntries(objects);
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
          `- ${o.id} ${o.name}${o.ability ? ' (ability)' : ''}, seat ${o.controller}${o.targets.length === 0 ? '' : `, targets ${o.targets.join(', ')}`}: ${oneLine(o.text)}`,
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
    section(
      'Cards (rules text once per name)',
      [...cards].map(([name, c]) => cardLine(name, c)),
    ),
  ];
  return out.join('\n\n');
}
