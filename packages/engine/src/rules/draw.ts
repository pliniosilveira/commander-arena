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
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction } from '../state/types';
import { derive } from './derive';
import { drawRedirectOf, drawReplacementOf } from './draw-replace';
import {
  drawRevealKindQuestion,
  isRevealSource,
  optionalDrawCandidate,
  optionalDrawQuestion,
  performDrawReveal,
} from './draw-reveal';
import { drawSkippedBy } from './draw-skip';
import { performDredge } from './dredge';
import { drawCard } from './effect-support';
import { miracleOffer } from './miracle';
import { done, type StepOutcome } from './step-outcome';

type DrawInstruction = Extract<Instruction, { kind: 'draw' }>;

/** The draws of `input` that are left after one card (replaced or drawn): the next one starts without the answers given for this one (CR 121.2, 121.6b). */
function restOf(input: DrawInstruction): Instruction[] {
  const {
    redirectedBy: _by,
    dredgeAnswer: _answer,
    dredgeAfter: _after,
    revealKind: _kind,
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

export function runDraw(
  state: GameState,
  input: DrawInstruction,
  lastMoved: readonly ObjectId[] = [],
): StepOutcome {
  // CR 702.52a, 614.1a, 616.1 (Dredge, Abundance): "If you would draw a card, you may instead ...": the owner is asked about each card with dredge in their graveyard and each permanent that
  // reveals, one at a time and before the replacements that are not optional (so any one of them can be the one applied first, CR 616.1); the answer is recorded on the instruction, which
  // runs again. The first accepted replaces the draw, and the others and the mandatory ones no longer apply to it (CR 614.5).
  const answer = input.dredgeAnswer;
  if (answer === undefined) {
    const candidate = optionalDrawCandidate(state, input.seat, input.dredgeAfter);
    if (candidate !== null) {
      return {
        state,
        events: [],
        front: [],
        needs: optionalDrawQuestion(state, input.seat, candidate),
      };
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
    const revealed = performDrawReveal(state, input.seat, answer.card, input.revealKind);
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
    const dredged = performDredge(state, input.seat, answer.card);
    if (dredged !== null) {
      // The draw was replaced: no card was drawn (CR 121.1), and the draws that are left go on (CR 121.6b).
      return { ...done(dredged.state, dredged.events, restOf(input)), performed: 0 };
    }
  }
  // CR 614.1a, 614.11 (Notion Thief): "If an opponent would draw a card except the first one ..., instead that player skips that draw and you draw a card": the draw does not happen and
  // its controller draws a card of their own, which the effects that did not replace this draw can replace again (CR 614.5). A `skipDraw` of the player is applied first (D-332) and
  // `drawCard` skips the draw. The draws this instruction still has to make follow the replacement draw.
  const redirect =
    drawSkippedBy(state, input.seat) === null
      ? drawRedirectOf(state, input.seat, input.redirectedBy ?? [])
      : null;
  if (redirect !== null) {
    const instead: Instruction = {
      kind: 'draw',
      seat: redirect.controller,
      count: 1,
      commanderChoice: null,
      redirectedBy: [...(input.redirectedBy ?? []), redirect.source],
    };
    return {
      ...done(
        state,
        [{ kind: 'drawSkipped', seat: input.seat, source: redirect.source }],
        [instead, ...restOf(input)],
      ),
      performed: 0,
    };
  }
  // CR 614.1a, 614.11a (D-379): a draw that a `drawInstead` replaces becomes the draws it says, which are made first (before the draws this instruction
  // still has to make) and are not replaced again by it (CR 614.5). They are draws of their own, so the optional replacements are asked about again for each of them: the instruction
  // runs again from the start with them counted. The state is not changed until the first of them is drawn, so a question (CR 903.9b) that comes up asks again from the same state.
  const replacedLeft = input.replacedLeft ?? 0;
  const replaced = replacedLeft > 0 ? null : drawReplacementOf(state, input.seat);
  if (replaced !== null && replaced.count !== 1) {
    const { dredgeAnswer: _a, dredgeAfter: _after, revealKind: _kind, ...plain } = input;
    return done(
      state,
      [
        {
          kind: 'drawReplaced',
          seat: input.seat,
          sources: replaced.sources,
          count: replaced.count,
        },
      ],
      [{ ...plain, count: input.count - 1 + replaced.count, replacedLeft: replaced.count }],
    );
  }
  const instruction = input;
  const r = drawCard(state, instruction.seat, instruction.commanderChoice);
  if (r.kind === 'needsDecision') return { state, events: [], front: [], needs: r.decision };
  const rest = restOf(instruction);
  // D-131: "for each opponent who drew a card this way" counts a player once, at their first card drawn.
  const drew = r.events.some((e) => e.kind === 'cardDrawn');
  const first = instruction.counted !== true && drew;
  // CR 702.94a (D-274): the card drawn may be revealed as it is drawn, so the question comes before the next card of this instruction.
  const offer = miracleOffer(r.state, instruction.seat, r.events);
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
