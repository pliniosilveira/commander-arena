/**
 * `effect.target-opponent-puts-graveyard-card`: "target opponent whose turn it is puts target nonlegendary creature card from your graveyard onto the battlefield under their control"
 * (The Beamtown Bullies; CR 115.1 Targets, 500.1 Beginning Phase, 110.2a Permanents, 400.7 General): the controller of the ability targets the active opponent and a card of a graveyard, and
 * that player puts the card onto the battlefield, so it enters under their control: the engine's `moveToZone` with `controlledBy` that player. Not read: another player word ("target
 * player", "target opponent" with no turn), another verb, another zone or a hand, another control ("under your control", "under its owner's control"), "tapped", a trailing clause.
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, GRAVEYARD_OPERANDS, operands, single } from './operands';

const RULE = 'effect.target-opponent-puts-graveyard-card';
const END = '(?![\\p{L}\\p{N}])';

export const EFFECT_TARGET_OPPONENT_PUTS_GRAVEYARD_CARD = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 500.1 (Beginning Phase)',
    'CR 110.2a (Permanents)',
    'CR 400.7 (General)',
  ],
  examples: [
    'target opponent whose turn it is puts target nonlegendary creature card from your graveyard onto the battlefield under their control',
    'target opponent whose turn it is puts target creature card from your graveyard onto the battlefield under their control',
  ],
  rejects: [
    'target opponent whose turn it is puts target creature card from your graveyard onto the battlefield under your control',
    "target opponent whose turn it is puts target creature card from your graveyard onto the battlefield under its owner's control",
    'target opponent whose turn it is puts target creature card from your graveyard onto the battlefield',
    'target opponent whose turn it is puts target creature card from your graveyard onto the battlefield tapped under their control',
    'target opponent puts target creature card from your graveyard onto the battlefield under their control',
    'target player whose turn it is puts target creature card from your graveyard onto the battlefield under their control',
    'target opponent whose turn it is puts target creature card from your graveyard into their hand',
    'target opponent whose turn it is puts target creature card from your graveyard onto the battlefield under their control and draws a card',
  ],
  parse: single(
    RULE,
    map(
      sequence(
        map(
          spanned(pattern(new RegExp(`target opponent whose turn it is${END}`, 'iu'))),
          ({ span }): IrNoun => ({
            kind: 'noun',
            det: 'target',
            filter: { player: 'opponentWhoseTurn', raw: 'target opponent whose turn it is' },
            upTo: false,
            plural: false,
            other: false,
            span,
            rule: RULE,
          }),
        ),
        literal(' puts '),
        operands(GRAVEYARD_OPERANDS, RULE),
        pattern(
          new RegExp(
            ` onto the battlefield under their control${END}(?!\\s+(?:and|then|tapped|with)${END})`,
            'iu',
          ),
        ),
      ),
      ([who, , objects]) => ({ who, objects }),
    ),
    ({ who, objects }) => ({ verb: 'targetPlayerPutsOntoBattlefield', args: { who, objects } }),
  ),
});

export const PLAYER_PUTS_GRAVEYARD_CARD_EFFECT_RULES = [
  quietly(EFFECT_TARGET_OPPONENT_PUTS_GRAVEYARD_CARD),
];
