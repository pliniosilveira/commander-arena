/**
 * Effect rules of the secret player choice (Stalking Leonin): "secretly choose an opponent" as the permanent enters, and "Exile target creature that's attacking you if it's controlled by the
 * chosen player" as the ability that reveals it is paid. The engine runs `choosePlayer` with `secret`, and an `exile` of a target inside a `conditional` over `objectMatches` of the
 * controller `chosenPlayer` (`lower/secret-player.ts`).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { type Clauses, makeClause, operands, single } from './operands';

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

/**
 * `effect.you-and-permanent-gain-protection-from-chosen-player`: "You and target permanent you control each gain protection from the chosen player until end of turn." (Guardian Archon,
 * CR 702.16k: protection from a player; CR 115.1 the target; 607.2d the chosen player is the one the permanent with the ability chose secretly): the controller and one target permanent
 * they control have protection from that player for the turn. Not read: another subject ("target creature and you", "you and each creature"), a permanent the controller does not control,
 * "gains" with the singular, another player ("from target opponent", "from each opponent"), another duration, no duration.
 */
export const EFFECT_YOU_AND_PERMANENT_PROTECTION_FROM_CHOSEN = defineRule<Clauses>({
  id: 'effect.you-and-permanent-gain-protection-from-chosen-player',
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 702.16k (Protection)',
    'CR 702.16b (Protection)',
    'CR 115.1 (Targets)',
    'CR 607.2d (Linked Abilities)',
  ],
  examples: [
    'you and target permanent you control each gain protection from the chosen player until end of turn',
    'You and target permanent you control each gain protection from the chosen player until end of turn',
  ],
  rejects: [
    'you and target permanent you control each gain protection from the chosen player',
    'you and target permanent you control each gain protection from an opponent until end of turn',
    'you and target permanent you control gain protection from the chosen player until end of turn',
    'you and target permanent an opponent controls each gain protection from the chosen player until end of turn',
    'you and each permanent you control each gain protection from the chosen player until end of turn',
    'you and target creature you control each gain protection from the chosen player until end of turn',
    'you and target permanent you control each gain protection from the chosen player until your next turn',
    'target permanent you control and you each gain protection from the chosen player until end of turn',
  ],
  parse: single(
    'effect.you-and-permanent-gain-protection-from-chosen-player',
    sequence(
      literal('you and '),
      operands(
        ['noun.target-permanent'],
        'effect.you-and-permanent-gain-protection-from-chosen-player',
        {
          accept: (n) =>
            n.det === 'target' &&
            !n.plural &&
            n.filter.controller === 'you' &&
            n.filter.types === undefined,
          locate: (n) => n.span.start,
        },
      ),
      pattern(
        new RegExp(
          ` each gain protection from the chosen player until end of turn${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ([, objects]) => ({ verb: 'protectionFromChosenPlayer', args: { objects } }),
  ),
});

const NEW_TARGETS_ID = 'effect.choose-new-targets-if-chosen-player-targets-you';

/**
 * `effect.choose-new-targets-if-chosen-player-targets-you`: "choose new targets for target spell or ability if it's controlled by the chosen player and if it targets you or a permanent you
 * control" (Emissary of Grudges; CR 115.7 and 115.7d: new targets, any of them may be left; 115.1: the target is any spell or ability; 608.2b, 113.7a): as the ability resolves, the spell or
 * ability is retargeted only if its controller is the player the permanent chose secretly and one of its targets is you or a permanent you control (the check is made on resolution, not
 * when the target is chosen). The engine's `conditional` over `objectMatches` of the stack target, whose effect is `chooseNewTargets`. Not read: only a spell or only an ability, another
 * condition ("if it targets you"), another controller ("an opponent", "that player"), only one of the two conditions, the conditions in the other order, more words after.
 */
export const EFFECT_CHOOSE_NEW_TARGETS_IF_CHOSEN_PLAYER_TARGETS_YOU = defineRule<Clauses>({
  id: NEW_TARGETS_ID,
  family: 'effect',
  leading: ['choose', 'you'],
  cites: [
    'CR 115.7 (Targets)',
    'CR 115.7d (Targets)',
    'CR 608.2b (Resolving Spells and Abilities)',
    'CR 113.7a (Abilities)',
  ],
  examples: [
    "choose new targets for target spell or ability if it's controlled by the chosen player and if it targets you or a permanent you control",
    "Choose new targets for target spell or ability if it's controlled by the chosen player and if it targets you or a permanent you control",
    "you may choose new targets for target spell or ability if it's controlled by the chosen player and if it targets you or a permanent you control",
  ],
  rejects: [
    'choose new targets for target spell or ability',
    "choose new targets for target spell or ability if it's controlled by the chosen player",
    "choose new targets for target spell or ability if it's controlled by the chosen player and if it targets you",
    "choose new targets for target spell or ability if it's controlled by the chosen player and if it targets a permanent you control",
    "choose new targets for target spell if it's controlled by the chosen player and if it targets you or a permanent you control",
    "choose new targets for target ability if it's controlled by the chosen player and if it targets you or a permanent you control",
    "choose new targets for target spell or ability if it's controlled by an opponent and if it targets you or a permanent you control",
    "choose new targets for target spell or ability if it's controlled by that player and if it targets you or a permanent you control",
    "choose new targets for target spell or ability if it targets you or a permanent you control and if it's controlled by the chosen player",
    "choose new targets for target spell or ability if it's controlled by the chosen player and if it targets you or a creature you control",
    "choose new targets for target spell or ability if it's controlled by the chosen player and if it targets you or a permanent you control and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `(?:you may )?choose new targets for target spell or ability if it['’]s controlled by the chosen player and if it targets you or a permanent you control${BOUNDARY}(?= ?\\.|$)`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const spell: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { zone: 'stack', raw: 'target spell or ability' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: NEW_TARGETS_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(NEW_TARGETS_ID, 'chooseNewTargetsIfChosenPlayerTargetsYou', { spell }, span),
      ],
      pos: r.pos,
    };
  },
});

export const SECRET_PLAYER_EFFECT_RULES = [
  EFFECT_YOU_AND_PERMANENT_PROTECTION_FROM_CHOSEN,
  EFFECT_SECRETLY_CHOOSE_OPPONENT,
  EFFECT_EXILE_ATTACKER_IF_CHOSEN_PLAYER,
  EFFECT_CHOOSE_NEW_TARGETS_IF_CHOSEN_PLAYER_TARGETS_YOU,
];
