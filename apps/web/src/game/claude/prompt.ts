/**
 * The prompts of the Claude opponent (issue 624). The system prompts are static, so they are the cached prefix
 * of every call (`client.ts`); the opponents' decklists, which do not change during a game, are a second cached
 * block; the cards seen so far are cached blocks that only grow (`board-text.ts`); the game summary of the moment
 * is the user message. Nothing here holds the API key.
 *
 * The summary is the deciding seat's view only (`summarize` of the ai package): no hidden card is ever sent.
 */
import type {
  CheckRequest,
  MulliganRequest,
  PlanOpponent,
  PlanRequest,
  PlanSummary,
} from '@commander-arena/ai';
import { boardText, type CardEntry } from './board-text';

export const PLANNER_SYSTEM = `You are the planner of an AI opponent in Commander Arena, a browser game of Magic: The Gathering Commander. You plan the turn of one seat ("you"); a rules engine plays it. You see exactly what that seat may see: never another player's hand or any library order.

How the game works here
- The engine follows the Comprehensive Rules. Commander: 40 life to start, commander damage of 21 from one commander loses the game, the commander is cast from the command zone for its cost plus 2 for each earlier cast from there.
- Each object has an id like "o123". A card gets a new id every time it changes zones, so a card cast from your hand has a new id on the stack and another on the battlefield.
- The summary gives the players, each seat's battlefield, your hand, the command zones, every graveyard, exile, the stack, combat, and "legalNow": the plays legal at the moment you are asked, with the ids and ability numbers to use. Opponents' decklists are given separately; their hands are unknown.
- Each object is one line: its id, its name, then its state (power/toughness, tapped, counters, ...). Identical permanents share one line that lists all their ids. A card's types, printed cost and rules text are in the list "Cards seen in this game", before the summary, once per name; an object whose types, cost or text differ from that entry says so on its own line.
- A card marked "UNSUPPORTED" does nothing the engine does not understand: do not count on its text.
- Mana is paid for you, land drops and summoning sickness are enforced, and illegal steps are skipped. You do not order triggers or assign combat damage.
- A card's "cost" (in the cards list) is its printed cost. "castNow", when given, is what casting it costs now (commander tax, cost reductions): plan with that one. A play legalNow does not list cannot be made now.
- All the steps of a turn are paid from the same untapped mana sources. "Mana you can make now" counts them, by the colors each can make ("G/W" is one mana of either color); a land you play adds to it only if it enters untapped. Add up the costs of your steps against it before you plan them. A permanent whose ability has {T} in its cost cannot also tap for mana to pay for that ability or for an earlier step.

What you return: one JSON plan.
- rationale: one or two short sentences, shown to the human player in the game log. Plain words, no ids.
- steps: in order, what to do this turn from now on. Each step has every field; use null or [] for those that do not apply.
  - playLand: object = the land card's id in your hand.
  - cast: object = the card's id (hand, command zone, or a graveyard if legalNow lists it). targets, modes (mode indices) and x as needed.
  - activate: object = the permanent's id, ability = the ability number from legalNow, targets as needed.
  - attack: attacks = [{attacker, player, permanent}], player = the seat attacked, or permanent = the id of a planeswalker or battle. An attack step with an empty attacks list means "do not attack". With no attack step at all, the engine decides the attack.
  - holdMana: stop playing in this main phase and keep the mana up for the responses below.
  Steps before the attack step happen in the first main phase, steps after it in the second. A plan asked in the second main phase or on an opponent's turn has no attack step.
- responses: what to do if an opponent puts a spell or ability on the stack. when = "opponentTargetsMyPermanent" (about = your permanent's id, or null for any of yours), "opponentTargetsMe", or "opponentCastsSpell" (any spell). textContains narrows it to spells whose name or text contains those words (for example "destroy all" for a board wipe), or null. action = cast or activate, with object, ability and targets; a target object of "trigger" means the opponent's spell or ability itself (a counterspell's target).
- blocks: if you are attacked this turn: [{blocker, attacker}], attacker = an attacking creature's id, or "biggest" for the attacker of greatest power that blocker can block. Leave it empty to let the engine block.
- Use only ids from the summary. Never name an object by its name alone.
- Targets are {object, player}: exactly one of the two is set.

How to plan
- Think about what wins: the opponents' life and commander damage, your clock and theirs, what they can do on their turn from the cards they have shown and their decklist.
- Spend your mana well across the turn, keep removal for real threats, do not attack into bad blocks, and keep enough back to survive the crack-back.
- Keep the plan short and concrete: the next few plays, the attack, and the responses that matter.`;

export const CHECKER_SYSTEM = `You check whether the turn plan of an AI opponent in Commander Arena (Magic: The Gathering, Commander) still holds after something changed. You get the game summary from the AI seat's view, the plan in force, what changed, the plan as the planner last made it, and the small fixes ("adjusts") applied to it since. In the summary each object is one line (its id, its name, its state); a card's types, printed cost and rules text are in the list "Cards seen in this game" before it, once per name.

Answer one verdict:
- holds: only if you are sure the plan in force is still sound as written: its steps still make sense, its attack is still safe and useful, its responses still cover the threats.
- adjust: only for a small local fix you can write as a patch, such as a target that died, a blocker that is gone or a land drop to swap. A patch may only: drop a step not taken yet (dropStep), change one target of a step to another object or player (retarget), change the attacker of one planned block (reblock, one at most), reorder the steps not taken yet (reorder, a permutation of their indices), replace the land of a land drop with another land card of the hand (swapLand), or remove from an attack step an attacker that is gone (dropAttacker). Step numbers count the steps not taken yet, from 0. A patch never adds a spell, an ability or a step, never changes an attack otherwise, and never touches the responses.
- update: anything larger, or when unsure. A needless update costs little; a stale plan can lose the game.

Each adjust degrades the plan a little. Before adjusting again, weigh the drift: how many adjusts there were and how large; whether the planner's original idea (its rationale) still holds; what the board now opens; the game context (lethal threats, a big swing, a new key card). Choose update when the patched plan no longer serves the original idea, or when a fresh plan would clearly be better.

Give a one-line reason, and a one-line drift note: how far the plan in force has moved from the planner's. With holds or update, the patch is an empty list.`;

export const MULLIGAN_SYSTEM = `You decide the opening hand of an AI opponent in Commander Arena, a browser game of Magic: The Gathering Commander. You see the seat's seven-card hand, its commander(s) and its own decklist, and the mulligan rules of this game as the engine applies them.

The rules (London mulligan): to mulligan, the hand is shuffled back and seven new cards are drawn. A keep after mulligans puts some cards from the hand on the bottom of the library; the request says how many a keep puts there now (bottomIfKeep) and how many after one more mulligan (bottomAfterNext). freeFirstMulligan says whether the game's first mulligan costs no card.

Answer keep or mulligan, with a one-sentence reason shown to the human player (plain words, no ids). With keep and bottomIfKeep above 0, bottom lists exactly that many ids of cards from the hand, the ones you want least; otherwise bottom is an empty list.

Keep hands that can cast spells on time: enough lands for the colors they need, early plays, a route to the commander. Weigh the card you lose to a mulligan against how bad the hand is.`;

/** The user message of a mulligan request. */
export function mulliganMessage(request: MulliganRequest): string {
  return `You are seat ${request.seat}. The mulligan decision:\n${JSON.stringify(request)}`;
}

/**
 * The decklists block: static for a game, so cached after the system prompt. With `profiles`, the opponents' deck
 * profiles follow, with how to use them (`profilesText`): they are static for a game too.
 */
export function decklistsText(summary: PlanSummary, profiles = false): string {
  if (summary.decklists.length === 0) return 'The opponents’ decklists are not known.';
  const lists = summary.decklists
    .map((d) => `Seat ${d.seat}'s initial decklist:\n${d.cards.join('\n')}`)
    .join('\n\n');
  const opponents = summary.opponents ?? [];
  return profiles && opponents.length > 0 ? `${lists}\n\n${profilesText(opponents)}` : lists;
}

const CAPABILITY_WORDS: Readonly<Record<keyof PlanOpponent['can'], string>> = {
  removal: 'removal',
  wipe: 'board wipes',
  counter: 'counterspells',
  haste: 'haste creatures',
  hasteGiver: 'haste givers',
  flash: 'flash cards',
  trick: 'combat tricks',
  fog: 'fogs',
  reach: 'direct damage or drain',
  extraCombat: 'extra combats',
};

const ROUTE_WORDS: Readonly<Record<PlanOpponent['route'], string>> = {
  commander: 'wins mostly with its commander',
  combat: 'wins by combat with many creatures',
  spells: 'wins with spells more than creatures',
};

/**
 * The opponents' deck profiles as the planner reads them (issue 846: the owner asked whether the planner adapts to
 * an aggro deck and keeps its best removal for the biggest threats of a deck before they appear), then how to use
 * them. The profiles are a heuristic reading of the decklists (`plan-opponents.ts`), and the words say so.
 */
export function profilesText(opponents: readonly PlanOpponent[]): string {
  const lines = opponents.map((o) => {
    const can = (Object.keys(CAPABILITY_WORDS) as (keyof PlanOpponent['can'])[])
      .filter((k) => o.can[k] > 0)
      .map((k) => `${o.can[k]} ${CAPABILITY_WORDS[k]}`);
    return [
      `- Seat ${o.seat}: ${o.archetype}, ${ROUTE_WORDS[o.route]}. ${o.creatures} creatures among ${o.spells} nonland cards, mean mana value ${o.curve}.`,
      `  Cards that can: ${can.length === 0 ? 'none of removal, wipes, counters or haste' : can.join(', ')}.`,
      `  Threats to plan around, biggest first: ${o.threats.length === 0 ? 'none stands out' : o.threats.join('; ')}.`,
    ].join('\n');
  });
  return [
    "The opponents' decks, as a reading of their decklists (a guide, not a certainty):",
    ...lines,
    'How to use them:',
    '- Against an aggro deck, value early removal and blockers and keep your life high; race only when you are faster.',
    '- Against a control deck, do not commit more to the board than you need: play around its board wipes and counterspells.',
    '- Against a combo deck, keep interaction for the pieces that win.',
    '- Keep your best removal for the threats listed, unless something on the board must be answered now; a threat not seen yet can still come.',
  ].join('\n');
}

const REASONS: Record<PlanRequest['reason'], string> = {
  main: 'It is your first main phase: plan your turn.',
  postCombat: 'Combat is over and it is your second main phase: plan the rest of your turn.',
  defense:
    "It is an opponent's turn: plan your defense (blocks, responses, mana to hold up). Do not plan an attack.",
  replan: 'Something changed: update the plan from here.',
};

/**
 * The user message of a plan request. `cards` is the seat's card book, already sent as cached blocks (`client.ts`);
 * without one the board carries every card's text itself.
 */
export function planMessage(request: PlanRequest, cards?: ReadonlyMap<string, CardEntry>): string {
  const lines = [REASONS[request.reason]];
  if (request.trigger !== null) lines.push(`What changed: ${request.trigger}.`);
  if (request.escalation !== null)
    lines.push(`This turn may decide the game: ${request.escalation}.`);
  if (request.previous !== null) {
    lines.push(`The plan being replaced:\n${JSON.stringify(request.previous)}`);
  }
  lines.push(`You are seat ${request.seat}. The game now:\n${boardText(request.summary, cards)}`);
  return lines.join('\n\n');
}

/** The user message of a check; `cards` as for `planMessage`. */
export function checkMessage(
  request: CheckRequest,
  cards?: ReadonlyMap<string, CardEntry>,
): string {
  const adjustments = request.adjustments ?? [];
  return [
    `What changed: ${request.change}.`,
    `The plan in force:\n${JSON.stringify(request.plan)}`,
    request.original == null
      ? 'The planner made the plan in force; no adjust since.'
      : `The plan as the planner made it:\n${JSON.stringify(request.original)}`,
    adjustments.length === 0
      ? 'Adjusts applied since: none.'
      : `Adjusts applied since, oldest first:\n${JSON.stringify(adjustments)}`,
    `You are seat ${request.seat}. The game now:\n${boardText(request.summary, cards)}`,
  ].join('\n\n');
}
