/**
 * Effect rules of the secret player choice (Stalking Leonin): "secretly choose an opponent" as the permanent enters, and "Exile target creature that's attacking you if it's controlled by the
 * chosen player" as the ability that reveals it is paid. The engine runs `choosePlayer` with `secret`, and an `exile` of a target inside a `conditional` over `objectMatches` of the
 * controller `chosenPlayer` (`lower/secret-player.ts`).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { type Clauses, operands, single } from './operands';

/**
 * `effect.secretly-choose-opponent`: "secretly choose an opponent" (CR 102.2: an opponent; the CR has no rule for a secret choice, the ruling says to note it on paper kept with the
 * permanent): the controller chooses one opponent still in the game and nobody else is told which. The engine's `choosePlayer` with `secret`. Not read: "choose an opponent" (that is a
 * public choice, `effect.choose-an-opponent`), "secretly choose a player", "secretly choose two opponents", "secretly choose an opponent at random", any words after it.
 */
export const EFFECT_SECRETLY_CHOOSE_OPPONENT = defineRule<Clauses>({
  id: 'effect.secretly-choose-opponent',
  family: 'effect',
  leading: ['secretly'],
  cites: ['CR 102.2 (Players and Opponents)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['secretly choose an opponent', 'Secretly choose an opponent'],
  rejects: [
    'choose an opponent',
    'secretly choose a player',
    'secretly choose two opponents',
    'secretly choose an opponent at random',
    'secretly choose an opponent and draw a card',
    'secretly choose opponent',
    'secretly chooses an opponent',
  ],
  parse: single(
    'effect.secretly-choose-opponent',
    pattern(new RegExp(`secretly choose an opponent${BOUNDARY}(?! at random)`, 'iu')),
    () => ({ verb: 'secretlyChooseOpponent', args: {} }),
  ),
});

/** Whether the noun names one creature attacking you (a target, "that's attacking you"), the one the exile reads. */
const attackerOfYou = (n: IrNoun): boolean =>
  n.det === 'target' &&
  !n.plural &&
  n.filter.types?.length === 1 &&
  n.filter.types[0] === 'creature' &&
  n.filter.attackingYou === true;

/**
 * `effect.exile-attacker-if-chosen-player`: "exile target creature that's attacking you if it's controlled by the chosen player" (CR 115.1, 608.2b, 701.13, 113.7a): the target is any
 * creature attacking you, and as the ability resolves the creature is exiled only if its controller is the player the permanent chose secretly (the check is made on resolution, not when
 * the target is chosen). The engine's `conditional` over `objectMatches` of the controller `chosenPlayer`, whose effect is the `exile` of the target. Not read: another verb, another noun
 * (a permanent, "each creature"), a creature that attacks a planeswalker too ("attacking you or a planeswalker you control"), another condition ("if it's controlled by an opponent",
 * "if it's controlled by that player"), no condition.
 */
export const EFFECT_EXILE_ATTACKER_IF_CHOSEN_PLAYER = defineRule<Clauses>({
  id: 'effect.exile-attacker-if-chosen-player',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 608.2b (Resolving Spells and Abilities)',
    'CR 701.13 (Exile)',
    'CR 113.7a (Abilities)',
  ],
  examples: [
    "exile target creature that's attacking you if it's controlled by the chosen player",
    "Exile target creature that's attacking you if it's controlled by the chosen player",
  ],
  rejects: [
    "exile target creature that's attacking you",
    "exile target creature that's attacking you or a planeswalker you control if it's controlled by the chosen player",
    "exile target creature that's attacking you if it's controlled by an opponent",
    "exile target creature that's attacking you if it's controlled by that player",
    "exile target permanent that's attacking you if it's controlled by the chosen player",
    "exile each creature that's attacking you if it's controlled by the chosen player",
    "destroy target creature that's attacking you if it's controlled by the chosen player",
    "exile target creature that's attacking you if it's controlled by the chosen player and",
  ],
  parse: single(
    'effect.exile-attacker-if-chosen-player',
    sequence(
      literal('exile '),
      operands(
        ['noun.target-creature-attacking-you-plain'],
        'effect.exile-attacker-if-chosen-player',
        {
          accept: (n) => attackerOfYou(n),
          locate: (n) => n.span.start,
        },
      ),
      pattern(
        new RegExp(` if it['’]s controlled by the chosen player${BOUNDARY}(?!\\s+and)`, 'iu'),
      ),
    ),
    ([, objects]) => ({ verb: 'exileIfChosenPlayerControls', args: { objects } }),
  ),
});

export const SECRET_PLAYER_EFFECT_RULES = [
  EFFECT_SECRETLY_CHOOSE_OPPONENT,
  EFFECT_EXILE_ATTACKER_IF_CHOSEN_PLAYER,
];
