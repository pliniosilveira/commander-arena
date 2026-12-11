/**
 * CasualAgent's vote (CR 701.38a, D-194, `purpose` 'vote': "starting with you, each player votes for profit or security"). The decision carries the
 * words of the options and the votes already cast, and nothing about what each option does (the options are words with no rules meaning, CR 701.38b,
 * so a casual agent that reads only the decision cannot weigh them; the HeuristicAgent plays the vote out on a sample instead, `heuristic-vote.ts`).
 * The rule is the same for every card and needs no randomness:
 *  - the player who controls the effect votes for the first option the card lists (the one the card names first);
 *  - any other player does not add to what the controller backs: it votes for the option with the fewest votes so far, and on a tie for the later
 *    option, so with two options it takes the one the controller did not.
 * "For each player, choose friend or foe" (CR 101.4, `VoteQuestion.forSeat`: the controller answers for another player): the agent backs itself and takes the card's first option for its own
 * seat, and the last option for every other player (the first option of such a card is the good one for the player, the last the bad one). Every answer is one of the options, so it is always legal.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';

const COLOR_WORDS: Readonly<Record<string, string>> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
};

/**
 * "Each player chooses a color" (CR 105.1, 101.4: Selective Obliteration keeps the permanents of only the color each controller chose): when every option is a color word, the
 * color of most of the agent's own monocolored permanents, the first listed on a tie; null when the options are not colors. Deterministic, no randomness.
 */
export function chooseColorWord(view: GameView, d: ChooseOptionDecision): Action | null {
  const first = d.options[0];
  if (first === undefined || !d.options.every((o) => COLOR_WORDS[o] !== undefined)) return null;
  const mine = view.battlefield.filter((o) => o.controller === d.seat && o.colors.length === 1);
  let best = first;
  let most = -1;
  for (const option of d.options) {
    const count = mine.filter((o) => o.colors[0] === COLOR_WORDS[option]).length;
    if (count > most) {
      best = option;
      most = count;
    }
  }
  return { kind: 'chooseOption', option: best };
}

export function chooseVote(decision: ChooseOptionDecision): Action {
  // CR 701.38d (Tivit, Seller of Secrets: "you may vote an additional time"): an additional vote for a word of the card is taken, as the first was (`noVote` only says no more votes; a vote is
  // worth casting, since the options have no cost). Without the decline option the rule below is the one of every vote.
  const d: ChooseOptionDecision =
    decision.vote?.additional === true && decision.vote.choices === undefined
      ? { ...decision, options: decision.options.filter((o) => o !== 'noVote') }
      : decision;
  const first = d.options[0];
  if (first === undefined) throw new Error('a vote with no options');
  // `voteFor.upToOne` (Vault 11: Voter's Dilemma, "votes for up to one creature"): the last option, `noVote`, votes for none. A vote for a creature is a vote to lose it, so the agent
  // votes for a creature of another player (the first listed) and, with none, for no creature at all.
  if (d.options.includes('noVote')) {
    const theirs = d.vote?.choices?.findIndex(
      (c) => c.kind === 'object' && c.controller !== d.seat,
    );
    const pick = theirs === undefined || theirs < 0 ? undefined : d.options[theirs];
    return { kind: 'chooseOption', option: pick ?? 'noVote' };
  }
  const cast = d.vote?.cast ?? [];
  if (d.vote?.forSeat !== undefined) {
    const last = d.options[d.options.length - 1] ?? first;
    return { kind: 'chooseOption', option: d.vote.forSeat === d.seat ? first : last };
  }
  if (d.vote === undefined || d.vote.controller === d.seat) {
    return { kind: 'chooseOption', option: first };
  }
  let best = first;
  let bestVotes = Number.POSITIVE_INFINITY;
  for (const option of d.options) {
    const votes = cast.filter((c) => c.option === option).length;
    if (votes <= bestVotes) {
      best = option;
      bestVotes = votes;
    }
  }
  return { kind: 'chooseOption', option: best };
}
