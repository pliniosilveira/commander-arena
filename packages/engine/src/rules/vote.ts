/**
 * "Starting with you, each player votes for profit or security" (`vote`, CR 701.38a, 701.38b, D-194) and "each player votes for a player" / "secretly votes for a creature you don't control"
 * (`voteFor`). Each player still in the game, in turn order from the controller of the spell or ability that resolves, chooses one of the choices with a `chooseOption` decision (`purpose`
 * 'vote'), asked of that player and answered by them (`vote-answer.ts` records the answer on the instruction and goes on). The choices are words of the card (an option is the word), players
 * (`seat:<n>`) or permanents (`object:<id>`), CR 701.38b. A vote is public as it is cast: every decision carries the votes already made and each vote is logged as it happens (an
 * `optionChosen` event). A secret vote (CR 701.38a, "secretly") shows nothing: the decision carries no votes, nothing is logged, and when every player has voted one `votesRevealed` event
 * shows them all. When every player has voted the tally goes to the resolution (`ResolutionContext.votes`), which the amount `votesFor` reads, and the record of who voted for what to
 * `ResolutionContext.voteCast` and to the triggers `votingFinished` (the event). CR 701.38d (Tivit, Seller of Secrets, "While voting, you may vote an additional time"): a voter with `extraVote`
 * abilities votes once, then is asked again, still before the next player, for each additional vote they may cast, with `NO_VOTE_OPTION` among the options to say no more; all the votes of a
 * player are made at the position where they would otherwise have voted, so the players after them see every one.
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { getObject, objectsInZone, seatsInOrder } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { matchesFilter } from './select';
import { sourceInfo } from './source-info';
import { extraVotes } from './statics';
import { done, type StepOutcome } from './step-outcome';
import { NO_VOTE_OPTION, objectOption, seatOption, tallyCast } from './vote-options';

type VoteInstruction = Extract<Instruction, { kind: 'vote' }>;

/** The tally of a finished vote of words: the votes for each of the options (kept for the callers that name them). */
export function tallyOf(
  options: readonly string[],
  cast: VoteInstruction['cast'],
): Readonly<Record<string, number>> {
  const tally: Record<string, number> = {};
  for (const option of options) {
    const n = cast.filter((c) => c.option === option).length;
    if (n > 0) tally[option] = n;
  }
  return tally;
}

/**
 * The permanents on the battlefield `filter` names, read for the controller of the effect (CR 701.38b: "a creature you don't control"), or, with a filter of the zone `graveyard`, the cards
 * in the graveyards it names ("a creature card in your graveyard", CR 404.1).
 */
function candidatePermanents(
  state: GameState,
  res: ResolutionContext,
  filter: ObjectFilter,
): ObjectId[] {
  const zone = filter.zone === 'graveyard' ? 'graveyard' : 'battlefield';
  return objectsInZone(state, zone).filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      matchesFilter(
        state,
        obj,
        { ...filter, zone },
        { controller: res.controller, source: res.source },
      )
    );
  });
}

/** What a voter chooses among: the words of the card, every player still in the game, or the permanents the filter names (CR 701.38b), with what each stands for. */
function choicesOf(
  state: GameState,
  res: ResolutionContext,
  instruction: VoteInstruction,
  voter: SeatId,
): {
  readonly options: readonly string[];
  readonly labels?: NonNullable<
    NonNullable<Extract<StepOutcome['needs'], { kind: 'chooseOption' }>['vote']>['choices']
  >;
} {
  const choices = instruction.choices;
  if (choices === undefined) return { options: instruction.options };
  if (choices.kind === 'players') {
    // CR 701.38b ("votes for another player"): with `other` a voter's own seat is not offered.
    const seats = seatsInOrder(state, res.controller).filter(
      (seat) => instruction.other !== true || seat !== voter,
    );
    return {
      options: seats.map(seatOption),
      labels: seats.map((seat) => ({ kind: 'player' as const, seat })),
    };
  }
  const ids = candidatePermanents(state, res, choices.filter);
  // CR 701.38a, 701.38b ("up to one"): a voter with a permanent to choose among may also vote for none; one with none is not asked.
  return {
    options: [
      ...ids.map(objectOption),
      ...(instruction.upToOne === true && ids.length > 0 ? [NO_VOTE_OPTION] : []),
    ],
    labels: ids.map((object) => ({
      kind: 'object' as const,
      object,
      name: sourceInfo(state, object)?.name ?? '',
      controller: controllerOf(state, getObject(state, object)),
    })),
  };
}

export function runVote(
  state: GameState,
  res: ResolutionContext,
  instruction: VoteInstruction,
): StepOutcome {
  // CR 701.38a: starting with the player named (the controller) and proceeding in turn order. A voter with no choice to vote for (no permanent matches) does not vote.
  // `eachPlayerChooses` (CR 101.4): the players the effect named, in the order it gave; not a vote (CR 701.38c).
  // CR 701.38a, 800.4g: once the first vote is cast, the voters are fixed (`order`): one who has left since is asked, and another player votes for them (rules/stand-in.ts).
  const voters = instruction.voters ?? instruction.order ?? seatsInOrder(state, res.controller);
  // CR 701.38d: a voter who has voted and has more votes to make (and has not said no) votes again before the next player.
  const votesCast = (seat: SeatId) => instruction.cast.filter((c) => c.seat === seat).length;
  const additional = (seat: SeatId) =>
    instruction.voters === undefined &&
    instruction.declined?.includes(seat) !== true &&
    votesCast(seat) >= 1 &&
    votesCast(seat) < 1 + extraVotes(state, seat);
  const next = voters.find(
    (seat) =>
      (votesCast(seat) === 0 || additional(seat)) &&
      choicesOf(state, res, instruction, seat).options.length > 0,
  );
  if (next === undefined) {
    const cast = instruction.cast;
    const revealed =
      // CR 701.38c: a secret choice (`eachPlayerChooses`) is revealed together too, but it is not a vote (`choice`), so no "players finish voting" trigger reads it.
      cast.length === 0 || (instruction.voters !== undefined && instruction.secret !== true)
        ? []
        : [
            {
              kind: 'votesRevealed' as const,
              source: res.object,
              controller: res.controller,
              cast,
              secret: instruction.secret === true,
              ...(instruction.voters === undefined ? {} : { choice: true as const }),
            },
          ];
    return {
      ...done(state, revealed),
      votes: tallyCast(cast),
      voteCast: cast,
    };
  }
  const chosen = choicesOf(state, res, instruction, next);
  const labels = chosen.labels;
  const extra = votesCast(next) >= 1;
  // CR 701.38d: "you may vote an additional time": the options of the vote and one that says no more votes (a vote for none, when the vote has one already).
  const options =
    extra && !chosen.options.includes(NO_VOTE_OPTION)
      ? [...chosen.options, NO_VOTE_OPTION]
      : chosen.options;
  const info = sourceInfo(state, res.source);
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'chooseOption',
      // "For each player, choose friend or foe" (CR 101.4): the controller of the effect answers for the player `next`.
      seat: instruction.byController === true ? res.controller : next,
      purpose: 'vote',
      options,
      source: res.object,
      sourceName: info?.name ?? '',
      sourceOracleText: info?.oracleText ?? '',
      vote: {
        controller: res.controller,
        // CR 701.38a ("secretly"): a later voter is not told what the earlier ones chose.
        cast: instruction.secret === true ? [] : instruction.cast,
        ...(instruction.voters === undefined ? {} : { choice: true as const }),
        ...(instruction.byController === true ? { forSeat: next } : {}),
        ...(instruction.secret === true ? { secret: true as const } : {}),
        ...(extra ? { additional: true as const } : {}),
        ...(labels === undefined ? {} : { choices: labels }),
      },
    },
  };
}
