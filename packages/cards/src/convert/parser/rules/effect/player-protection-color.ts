/**
 * Effect rule of Seht's Tiger (Raining Cats and Dogs deck, issue 147): "you gain protection from the color of your choice until end of turn" (CR 702.16, 608.2d).
 */
import { fail, literal, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.you-gain-protection-from-chosen-color`: "you gain protection from the color of your choice until end of turn" (CR 702.16a, 702.16b, 702.16e, 608.2d): the controller
 * chooses one of the five colors as the effect resolves, and for the turn spells and abilities from a source of that color can't target them and damage from such a source is
 * prevented. Two clauses, the engine's `chooseColor` and `grantPlayerProtectionFromChosenColor` of "you". Not read: another player ("target player", "each opponent"), another
 * quality ("from red", "from the card type of your choice", "from the chosen player"), a permanent ("you and creatures you control"), no duration, "gains".
 */
export const EFFECT_YOU_GAIN_PROTECTION_FROM_CHOSEN_COLOR = defineRule<Clauses>({
  id: 'effect.you-gain-protection-from-chosen-color',
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 702.16 (Protection)',
    'CR 702.16b (Protection)',
    'CR 702.16e (Protection)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'you gain protection from the color of your choice until end of turn',
    'You gain protection from the color of your choice until end of turn',
  ],
  rejects: [
    'you gain protection from the color of your choice',
    'you gain protection from red until end of turn',
    'you gain protection from the card type of your choice until end of turn',
    'you gain protection from the chosen player until end of turn',
    'you gains protection from the color of your choice until end of turn',
    'you and creatures you control gain protection from the color of your choice until end of turn',
    'target player gains protection from the color of your choice until end of turn',
    'you gain protection from the color of your choice until end of turn.',
    'you gain protection from the color of your choice until your next turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('you gain protection from the color of your choice '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, duration] = r.value;
    if (duration.scope !== 'untilEndOfTurn') return fail(ctx, pos);
    const rule = 'effect.you-gain-protection-from-chosen-color';
    const you: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 3 },
      rule,
    };
    const span = { start: pos, end: r.pos };
    const choose = makeClause(rule, 'chooseColor', {}, span);
    const grant = makeClause(rule, 'grantPlayerProtectionFromChosenColor', { player: you }, span);
    return {
      ok: true,
      value: [
        { ...choose, connector: 'and' },
        { ...grant, duration },
      ],
      pos: r.pos,
    };
  },
});

export const PLAYER_PROTECTION_COLOR_EFFECT_RULES = [EFFECT_YOU_GAIN_PROTECTION_FROM_CHOSEN_COLOR];
