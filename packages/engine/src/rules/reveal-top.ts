/**
 * "The owner of target permanent shuffles it into their library, then reveals the top card of their library. If it's a permanent card, they put it onto
 * the battlefield." (D-151, CR 701.20 Reveal): the `revealTop` effect. Each player the selector names reveals the top card of their own library (a
 * `cardsRevealed` event, public); when the filter matches it, it goes onto the battlefield under that player's control or into their hand, and
 * otherwise it stays on top, or (`otherwiseTo`) goes into their hand, to the bottom of their library or (when they say so) into their graveyard.
 */
import type { Effect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { matchesFilter, resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type RevealTop = Extract<Effect, { kind: 'revealTop' }>;

const DRAW_A_CARD: Effect = { kind: 'draw', player: { kind: 'you' }, count: 1 };

/** Where a card that does not match goes: the hand, the bottom of its owner's library (CR 401.4), or its owner's graveyard (CR 404.1). */
function otherwiseMove(top: ObjectId, to: 'hand' | 'bottom' | 'graveyard' | 'draw'): Effect {
  if (to === 'draw') return DRAW_A_CARD;
  const objects = { kind: 'boundObjects', ids: [top], zone: 'library' } as const;
  return to === 'bottom'
    ? { kind: 'moveToZone', objects, to: 'library', position: 'bottom' }
    : { kind: 'moveToZone', objects, to };
}

export function runRevealTop(
  state: GameState,
  res: ResolutionContext,
  effect: RevealTop,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const events: GameEvent[] = [];
  const moves: Instruction[] = [];
  const seats: SeatId[] = resolvePlayers(state, effect.player, ctx, targets);
  for (const seat of seats) {
    const top = getSeat(state, seat).library[0];
    const card = top === undefined ? undefined : state.objects[top];
    if (top === undefined || card === undefined || card.card === null) {
      // CR 121.4, 704.5b: no land card was revealed from an empty library, so the player draws all the same.
      if (effect.otherwiseTo === 'draw')
        moves.push({ kind: 'effect', as: seat, effect: DRAW_A_CARD });
      continue;
    }
    events.push({
      kind: 'cardsRevealed',
      seat,
      cards: [card.card],
      names: [derive(state, card).name],
      from: 'library',
    });
    if (
      matchesFilter(
        state,
        card,
        { ...effect.ifMatches, zone: 'library' },
        {
          controller: seat,
          source: res.source,
          // CR 201.4, 608.2d (Conundrum Sphinx): "the name they chose" is the one the player who revealed the card chose.
          ...(ctx.chosenCardNames === undefined ? {} : { chosenCardNames: ctx.chosenCardNames }),
        },
      )
    ) {
      if (effect.onMatch !== undefined) {
        // "If it's a creature or land card, draw a card": the effect is the revealing player's own ("you" is that player), and the card stays on top.
        // Vesuvan Drifter (CR 701.20a, 707.2): "becomes a copy of that card": the revealed card is what `moved` names while the effect runs.
        moves.push({ kind: 'effect', effect: effect.onMatch, as: seat, moved: [top] });
      } else if (effect.to !== undefined && effect.optional === true) {
        // "You may put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that card into your hand." (CR 608.2d, 701.20a): the player who
        // revealed it is asked; a card they decline goes where a card that does not match goes (the `otherwiseTo` the validator requires), as the ruling says.
        const card: Effect = {
          kind: 'moveToZone',
          objects: { kind: 'boundObjects', ids: [top], zone: 'library' },
          to: effect.to,
          ...(effect.to === 'battlefield' ? { controller: 'owner' as const } : {}),
          ...(effect.to === 'battlefield' && effect.tapped === true
            ? { tapped: true as const }
            : {}),
        };
        moves.push({ kind: 'effect', as: seat, effect: { kind: 'may', effect: card } });
        if (effect.otherwiseTo !== undefined) {
          moves.push({
            kind: 'effect',
            as: seat,
            effect: {
              kind: 'conditional',
              condition: { kind: 'not', term: { kind: 'didPrevious' } },
              // Aid from the Cowl: "Otherwise, you may put it on the bottom" also offers the declined permanent card that choice.
              effect:
                effect.otherwiseOptional === true
                  ? { kind: 'may', effect: otherwiseMove(top, effect.otherwiseTo) }
                  : otherwiseMove(top, effect.otherwiseTo),
            },
          });
        }
      } else if (effect.to !== undefined) {
        // The player who revealed it puts it onto the battlefield, so it is under their control (CR 110.2a): its owner, the library being theirs.
        moves.push(
          ...moveInstructions(
            [top],
            effect.to,
            'top',
            effect.to === 'battlefield' && effect.tapped === true,
            effect.to === 'battlefield' ? 'owner' : undefined,
          ),
        );
      }
    } else if (effect.otherwiseTo === 'draw') {
      // "Otherwise, draw a card" (CR 121.1): the card revealed is still on top, so it is the one drawn.
      moves.push({ kind: 'effect', as: seat, effect: DRAW_A_CARD });
    } else if (effect.otherwiseTo !== undefined) {
      // "Otherwise, put that card into your hand" (issue 310): the card revealed is not of the kind, so it leaves the top of the library for the hand of the player who revealed it.
      if (effect.otherwiseOptional === true) {
        // "Otherwise, you may put that card on the bottom of your library" (Lurking Predators, CR 608.2d), "Otherwise, you may put it into your graveyard" (Kellan, Daring Traveler): the
        // player who revealed it is asked; a card they keep stays on top.
        moves.push({
          kind: 'effect',
          as: seat,
          effect: { kind: 'may', effect: otherwiseMove(top, effect.otherwiseTo) },
        });
      } else if (effect.otherwiseTo === 'bottom') {
        moves.push(...moveInstructions([top], 'library', 'bottom', false, undefined));
      } else {
        moves.push(...moveInstructions([top], effect.otherwiseTo, 'top', false, undefined));
      }
    }
  }
  return done(state, events, moves);
}
