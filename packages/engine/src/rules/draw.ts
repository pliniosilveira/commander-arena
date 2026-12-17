/**
 * "Draw N cards" as instructions of a resolving effect (CR 121.2: cards are drawn one at a time).
 *
 * Each run draws one card and queues the rest, so the commander question of CR 903.9b (a commander
 * on top of the library would be put into its owner's hand; its owner may put it into the command
 * zone instead) can come between two draws and the remaining draws then go on (CR 121.6b). The
 * instruction stays at the head of the queue while the owner answers; the answer is recorded on it
 * (`answerResolutionCommanderChoice`) and the same draw runs again. The turn-based draw of the draw
 * step (CR 504.1) has no resolution and keeps its own pending decision (flow.ts). A card drawn as the first of its owner's turn that has
 * miracle is followed by the instruction `miracleReveal` (CR 702.94a, D-274, `rules/miracle.ts`).
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { performDrawExile } from './draw-exile';
import { drawQuestion, drawRows } from './draw-order';
import { drawRevealKindQuestion, isRevealSource, performDrawReveal } from './draw-reveal';
import { performDredge } from './dredge';
import { drawCard } from './effect-support';
import { drawRevealOffer } from './miracle';
import { done, type StepOutcome } from './step-outcome';

type DrawInstruction = Extract<Instruction, { kind: 'draw' }>;

/** The draws of `input` that are left after one card (replaced or drawn): the next one starts without the answers given for this one (CR 121.2, 121.6b). */
function restOf(input: DrawInstruction): Instruction[] {
  const {
    redirectedBy: _by,
    dredgeAnswer: _answer,
    dredgeAfter: _after,
    revealKind: _kind,
    orderChoice: _order,
    replacedLeft: _left,
    ...plain
  } = input;
  const stillReplaced = (input.replacedLeft ?? 0) - 1;
  return input.count > 1
    ? [
        {
          ...plain,
          count: input.count - 1,
          commanderChoice: null,
          counted: true,
          ...(stillReplaced > 0 ? { replacedLeft: stillReplaced } : {}),
        },
      ]
    : [];
}

/** Whether the draw is the first of an instruction that draws two or more cards and no replacement made it (the event of CR 121.2 that an effect of two or more cards replaces). */
const isWholeDraw = (input: DrawInstruction): boolean =>
  input.count >= 2 && input.counted !== true && (input.replacedLeft ?? 0) === 0;

export function runDraw(
  state: GameState,
  input: DrawInstruction,
  lastMoved: readonly ObjectId[] = [],
): StepOutcome {
  // CR 616.1, 614.1a, 702.52a (Dredge, Abundance, Notion Thief, "draw two instead"): the replacements of this draw are listed for the player who would draw (`rules/draw-order.ts`): the
  // answer is the plan, whose first row is applied (the others, an optional one switched off or one a replaced draw no longer reaches, do not apply to this event, CR 614.5). A lone
  // optional replacement is the plain question "use it?". The answer is recorded on the instruction, which runs again.
  const answer = input.dredgeAnswer;
  const insteadDone = (input.replacedLeft ?? 0) > 0;
  if (answer === undefined) {
    if (input.orderChoice === undefined) {
      const rows = drawRows(
        state,
        input.seat,
        input.redirectedBy ?? [],
        insteadDone,
        input.dredgeAfter,
        isWholeDraw(input),
      );
      const needs = drawQuestion(state, input.seat, rows);
      if (needs !== null) return { state, events: [], front: [], needs };
    }
  } else if (!answer.accepted) {
    // Declined: the next candidate is asked about, and when there is none the draw goes on.
    const { dredgeAnswer: _answer, ...unanswered } = input;
    return done(state, [], [{ ...unanswered, dredgeAfter: answer.card }]);
  } else if (isRevealSource(state, input.seat, answer.card)) {
    // CR 614.1a (Abundance): accepted, so land or nonland is asked (once), then the cards are revealed.
    if (input.revealKind === undefined) {
      return {
        state,
        events: [],
        front: [],
        needs: drawRevealKindQuestion(state, input.seat, answer.card),
      };
    }
    const revealed = performDrawReveal(
      state,
      input.seat,
      answer.card,
      input.revealKind,
      input.commanderChoice,
    );
    // CR 903.9b: the card found is a commander: its owner is asked (nothing was changed) and the reveal is made again with the answer.
    if (revealed?.kind === 'needsDecision') {
      return { state, events: [], front: [], needs: revealed.decision };
    }
    if (revealed !== null) {
      // The draw was replaced: no card was drawn (CR 121.1), the cards revealed but not taken go on the bottom in the order the owner chooses (an `arrange` of purpose `bottom`, CR 401.4),
      // and the draws that are left go on (CR 121.6b).
      const arrange: Instruction[] =
        revealed.others.length === 0
          ? []
          : [
              {
                kind: 'arrange',
                purpose: 'bottom',
                seat: input.seat,
                count: revealed.others.length,
                cards: revealed.others,
                arranged: null,
              },
            ];
      return {
        ...done(revealed.state, revealed.events, [...arrange, ...restOf(input)]),
        performed: 0,
      };
    }
  } else {
    const dredged = performDredge(state, input.seat, answer.card, input.commanderChoice);
    // CR 903.9b: the card returned is a commander: its owner is asked (nothing was changed) and the dredge is made again with the answer.
    if (dredged?.kind === 'needsDecision') {
      return { state, events: [], front: [], needs: dredged.decision };
    }
    if (dredged !== null) {
      // The draw was replaced: no card was drawn (CR 121.1), and the draws that are left go on (CR 121.6b).
      return { ...done(dredged.state, dredged.events, restOf(input)), performed: 0 };
    }
  }
  // The replacements that are not optional: the one the plan named, or the only or default one when nothing was asked (the rows that lead to the same draw are one).
  const mandatory = drawRows(
    state,
    input.seat,
    input.redirectedBy ?? [],
    insteadDone,
    undefined,
    isWholeDraw(input),
  ).filter((r) => !r.optional);
  const chosen = mandatory.find((r) => r.key === input.orderChoice) ?? mandatory[0] ?? null;
  // CR 614.1a, 614.11, 614.5 (Notion Thief): "If an opponent would draw a card except the first one ..., instead that player skips that draw and you draw a card": the draw does not
  // happen and its controller draws a card of their own, which the effects that did not replace this draw can replace again (CR 614.5). The draws this instruction still has to make
  // follow the replacement draw.
  const thief = chosen?.kind === 'drawRedirect' ? chosen.sources[0] : undefined;
  if (chosen !== null && thief !== undefined) {
    const instead: Instruction = {
      kind: 'draw',
      seat: chosen.by,
      count: 1,
      commanderChoice: null,
      redirectedBy: [...(input.redirectedBy ?? []), ...chosen.sources],
    };
    return {
      ...done(
        state,
        [{ kind: 'drawSkipped', seat: input.seat, source: thief }],
        [instead, ...restOf(input)],
      ),
      performed: 0,
    };
  }
  // CR 614.1a, 614.11, 406.3 (Shared Fate): "If a player would draw a card, that player exiles the top card of one of their opponents' libraries face down instead": the draw does not
  // happen and the card is exiled; the draws this instruction still has to make go on (CR 121.6b), each replaced on its own.
  if (
    chosen?.kind === 'drawExile' &&
    chosen.from !== undefined &&
    chosen.sources[0] !== undefined
  ) {
    const exiled = performDrawExile(state, input.seat, chosen.sources[0], chosen.from);
    return { ...done(exiled.state, exiled.events, restOf(input)), performed: 0 };
  }
  // CR 614.1a, 121.2 (Alms Collector): "If an opponent would draw two or more cards, instead you and that player each draw a card": the whole draw does not happen (the rest of the
  // instruction is dropped too) and the controller of the permanent draws a card, then the player does; those are draws of one card each, which the other effects can replace.
  const splitter = chosen?.kind === 'drawSplit' ? chosen.sources[0] : undefined;
  const splitObject = splitter === undefined ? undefined : state.objects[splitter];
  if (splitter !== undefined && splitObject !== undefined) {
    const drawOf = (seat: SeatId): Instruction => ({
      kind: 'draw',
      seat,
      count: 1,
      commanderChoice: null,
    });
    return {
      ...done(
        state,
        [{ kind: 'drawSplit', seat: input.seat, source: splitter }],
        [drawOf(controllerOf(state, splitObject)), drawOf(input.seat)],
      ),
      performed: 0,
    };
  }
  // CR 614.1a, 614.11a (D-379): a draw that a `drawInstead` replaces becomes the draws it says, which are made first (before the draws this instruction still has to make) and are not
  // replaced again by it (CR 614.5). They are draws of their own, so the optional replacements are asked about again for each of them: the instruction runs again from the start with them
  // counted. The state is not changed until the first of them is drawn, so a question (CR 903.9b) that comes up asks again from the same state.
  if (chosen?.kind === 'drawInstead' && chosen.count !== undefined) {
    const {
      dredgeAnswer: _a,
      dredgeAfter: _after,
      revealKind: _kind,
      orderChoice: _order,
      ...plain
    } = input;
    return done(
      state,
      [{ kind: 'drawReplaced', seat: input.seat, sources: chosen.sources, count: chosen.count }],
      [{ ...plain, count: input.count - 1 + chosen.count, replacedLeft: chosen.count }],
    );
  }
  const instruction = input;
  const r = drawCard(state, instruction.seat, instruction.commanderChoice);
  if (r.kind === 'needsDecision') return { state, events: [], front: [], needs: r.decision };
  // CR 614.1a, 614.11 (Out of the Tombs): the draw is replaced by returning a creature card of the graveyard, which its player chooses: a resolving effect asks as it would for any card.
  if (r.kind === 'needsReturn') {
    return {
      ...done(
        state,
        [{ kind: 'drawSkipped', seat: instruction.seat, source: r.source }],
        [
          {
            kind: 'effect',
            effect: {
              kind: 'moveToZone',
              objects: {
                kind: 'choose',
                filter: { ...r.filter, zone: 'graveyard', controller: 'you' },
              },
              to: 'battlefield',
            },
            as: instruction.seat,
          },
          ...restOf(instruction),
        ],
      ),
      performed: 0,
    };
  }
  const rest = restOf(instruction);
  // D-131: "for each opponent who drew a card this way" counts a player once, at their first card drawn.
  const drew = r.events.some((e) => e.kind === 'cardDrawn');
  const first = instruction.counted !== true && drew;
  // CR 702.94a (D-274): the card drawn may be revealed as it is drawn, so the question comes before the next card of this instruction.
  const offer = drawRevealOffer(r.state, instruction.seat, r.events);
  const queue: Instruction[] =
    offer === null
      ? rest
      : [{ kind: 'miracleReveal', seat: instruction.seat, card: offer, answer: null }, ...rest];
  // CR 701.20a, 400.7j (Galadriel group 3): "Draw a card and reveal it": the card drawn is shown to every player and is what `moved` names for the rest of the resolution (a draw
  // that drew no card reveals nothing and leaves `moved` empty). Mad Wizard's Lair: "Draw three cards and reveal them": each card is revealed as it is drawn, and `moved` names all
  // of them (the earlier cards of the instruction, `counted`, are kept).
  const drawn = r.events.find((e) => e.kind === 'cardDrawn');
  const revealed: GameEvent[] = [];
  if (instruction.reveal === true && drawn?.kind === 'cardDrawn') {
    const card = r.state.objects[drawn.object];
    if (card?.card != null) {
      revealed.push({
        kind: 'cardsRevealed',
        seat: instruction.seat,
        cards: [card.card],
        names: [derive(r.state, card).name],
        from: 'hand',
      });
    }
  }
  // D-135: "if you do" counts the cards actually drawn (an empty library draws none).
  const base = done(r.state, [...r.events, ...revealed], queue);
  const outcome = {
    ...base,
    performed: drew ? 1 : 0,
    ...(instruction.reveal === true
      ? {
          lastMoved: [
            ...(instruction.counted === true ? lastMoved : []),
            ...(drawn?.kind === 'cardDrawn' ? [drawn.object] : []),
          ],
        }
      : {}),
  };
  // Kwain, Itinerant Meddler (CR 121.1): "each player who drew a card this way" names this player.
  // Communal Brewing (CR 121.1): "for each card drawn this way" counts every card drawn, beside the players who drew.
  if (!drew) return outcome;
  return {
    ...outcome,
    thisWay: first
      ? { playersDrew: 1, drewBy: [instruction.seat], cardsDrawn: 1 }
      : { cardsDrawn: 1 },
  };
}
