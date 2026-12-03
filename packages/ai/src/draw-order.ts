/**
 * The list of the replacement effects of one draw (CR 616.1, `purpose` 'replacement' with `replacement.draw`): the agent is the player who would draw, so it answers with the plan whose
 * first row it wants applied (the engine applies the first row of the plan to the draw and asks again for the events that come of it).
 *
 * An optional replacement is used when it is worth it: the one that reveals cards (Abundance) always, so the agent takes the card it needs and, with an empty library, does not lose to
 * the draw; dredge only while the library is deep enough that milling it is no danger (more than 12 cards left after the mill), as the plain question was answered before. The
 * optional replacements go first, in the engine's order. Otherwise the replacement that is not optional that leaves the agent the most cards goes first, and none that makes it draw
 * more cards than its library holds (it would lose, CR 704.5b); on a tie the engine's default order. Reads the decision only, so it is deterministic and every answer it gives is one of
 * the options. Null when the decision is not about a draw.
 */
import type { Action, ChooseOptionDecision } from '@commander-arena/engine';

export function chooseDrawOrder(d: ChooseOptionDecision): Action | null {
  const question = d.replacement;
  if (question === undefined || !('draw' in question)) return null;
  const { seat, library } = question.draw;
  const wanted = question.choices.find(
    (c) =>
      c.optional &&
      (c.kind === 'drawReveal' || (c.kind === 'dredge' && library - (c.count ?? 3) > 12)),
  );
  let first = wanted?.option;
  if (first === undefined) {
    let best = Number.NEGATIVE_INFINITY;
    for (const c of question.choices) {
      if (c.optional) continue;
      const mine = c.outcome.by === seat;
      const score = mine ? (c.outcome.draws > library ? -1000 : c.outcome.draws) : 0;
      if (score > best) {
        best = score;
        first = c.option;
      }
    }
  }
  // Nothing is required and no optional one is wanted: the card is drawn, which is the plan with no rows.
  const plan = first === undefined ? 'plan:' : `plan:${first}`;
  const option = d.options.find((o) => o === plan || o.startsWith(`${plan},`));
  const answer = option ?? d.options[0];
  if (answer === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: answer };
}
