/**
 * The prompts of the Claude opponent (issue 624). The system prompts are static, so they are the cached prefix
 * of every call (`client.ts`); the opponents' decklists, which do not change during a game, are a second cached
 * block; the game summary of the moment is the user message. Nothing here holds the API key.
 *
 * The summary is the deciding seat's view only (`summarize` of the ai package): no hidden card is ever sent.
 */
import type { CheckRequest, PlanRequest, PlanSummary } from '@commander-arena/ai';

export const PLANNER_SYSTEM = `You are the planner of an AI opponent in Commander Arena, a browser game of Magic: The Gathering Commander. You plan the turn of one seat ("you"); a rules engine plays it. You see exactly what that seat may see: never another player's hand or any library order.

How the game works here
- The engine follows the Comprehensive Rules. Commander: 40 life to start, commander damage of 21 from one commander loses the game, the commander is cast from the command zone for its cost plus 2 for each earlier cast from there.
- Each object has an id like "o123". A card gets a new id every time it changes zones, so a card cast from your hand has a new id on the stack and another on the battlefield.
- The summary gives the board, your hand with each card's rules text, every graveyard, exile, the stack, combat, life totals, and "legalNow": the plays legal at the moment you are asked, with the ids and ability numbers to use. Opponents' decklists are given separately; their hands are unknown.
- A card marked "unsupported" does nothing the engine does not understand: do not count on its text.
- Mana is paid for you, land drops and summoning sickness are enforced, and illegal steps are skipped. You do not order triggers or assign combat damage.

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

export const CHECKER_SYSTEM = `You check whether the turn plan of an AI opponent in Commander Arena (Magic: The Gathering, Commander) still holds after something changed. You get the game summary from the AI seat's view, the plan as it stands, and what changed.

Answer holds = true only if you are sure the plan is still sound as written after the change: its steps still make sense, its attack is still safe and useful, its responses still cover the threats. If the change makes any part of the plan worse, if a new threat needs an answer the plan lacks, or if you are unsure, answer holds = false: a needless update costs little, a stale plan can lose the game. Give a one-line reason in plain words.`;

/** The decklists block: static for a game, so cached after the system prompt. */
export function decklistsText(summary: PlanSummary): string {
  if (summary.decklists.length === 0) return 'The opponents’ decklists are not known.';
  return summary.decklists
    .map((d) => `Seat ${d.seat}'s initial decklist:\n${d.cards.join('\n')}`)
    .join('\n\n');
}

/** The summary without the decklists (they are in their own block). */
function board(summary: PlanSummary): Omit<PlanSummary, 'decklists'> {
  const { decklists: _decklists, ...rest } = summary;
  return rest;
}

const REASONS: Record<PlanRequest['reason'], string> = {
  main: 'It is your first main phase: plan your turn.',
  postCombat: 'Combat is over and it is your second main phase: plan the rest of your turn.',
  defense:
    "It is an opponent's turn: plan your defense (blocks, responses, mana to hold up). Do not plan an attack.",
  replan: 'Something changed: update the plan from here.',
};

/** The user message of a plan request. */
export function planMessage(request: PlanRequest): string {
  const lines = [REASONS[request.reason]];
  if (request.trigger !== null) lines.push(`What changed: ${request.trigger}.`);
  if (request.escalation !== null)
    lines.push(`This turn may decide the game: ${request.escalation}.`);
  if (request.previous !== null) {
    lines.push(`The plan being replaced:\n${JSON.stringify(request.previous)}`);
  }
  lines.push(
    `You are seat ${request.seat}. The game now:\n${JSON.stringify(board(request.summary))}`,
  );
  return lines.join('\n\n');
}

/** The user message of a check. */
export function checkMessage(request: CheckRequest): string {
  return [
    `What changed: ${request.change}.`,
    `The plan:\n${JSON.stringify(request.plan)}`,
    `You are seat ${request.seat}. The game now:\n${JSON.stringify(board(request.summary))}`,
  ].join('\n\n');
}
