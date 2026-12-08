/**
 * The condition of the names of the permanent a trigger is about (Guardian Project, the From Cute to Brute deck, group D).
 */
import { fail, pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule, spanned } from '../registry';

const END = "(?![\\p{L}\\p{N}'’])";
const KINDS = 'creature|artifact|enchantment|land';

/**
 * `condition.it-shares-name`: "it doesn't have the same name as another creature you control or a creature card in your graveyard" (CR 201.2: names; CR 603.4: the intervening "if";
 * CR 603.10a: the permanent the event is about, as it is now). The permanent has the name of another permanent of the kind that its controller controls, or of a card of the kind in the
 * controller's graveyard; either part may stand alone ("it has the same name as another creature you control"). The negative says `negated`, which the lowering writes as the engine's
 * `not` of `subjectSharesNameWith`. "It" is a pronoun for the permanent the trigger is about. Not read: another possessor ("an opponent controls", "their graveyard"), a card or permanent
 * word besides the four, "named", "the same name as ~", a second graveyard part with no battlefield part, "and" in place of "or", "the same type" and the past tense.
 */
export const CONDITION_IT_SHARES_NAME = defineRule<IrCondition>({
  id: 'condition.it-shares-name',
  family: 'condition',
  leading: ['it'],
  cites: [
    'CR 201.2 (Names)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    "it doesn't have the same name as another creature you control or a creature card in your graveyard",
    'it doesn’t have the same name as another creature you control or a creature card in your graveyard',
    'it does not have the same name as another artifact you control or an artifact card in your graveyard',
    'it has the same name as another creature you control or a creature card in your graveyard',
    "it doesn't have the same name as another creature you control",
    'it has the same name as another land you control',
  ],
  rejects: [
    "it doesn't have the same name as another creature",
    "it doesn't have the same name as another creature an opponent controls",
    "it doesn't have the same name as another creature you control or a creature card in their graveyard",
    "it doesn't have the same name as another creature you control and a creature card in your graveyard",
    "it doesn't have the same name as another creature you control or a creature card in your graveyard or exile",
    "it doesn't have the same name as another planeswalker you control",
    "it doesn't have the same name as ~",
    "it doesn't have the same name as another creature you control or a creature card",
    "it doesn't have the same type as another creature you control",
    'it had the same name as another creature you control',
    'it has the same name as a creature you control',
    "this doesn't have the same name as another creature you control",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `it (?:(doesn['’]t|does not) have|has) the same name as another (${KINDS}) you control(?: or an? (${KINDS}) card in your graveyard)?${END}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, negative, onBattlefield, inGraveyard] = r.value.value;
    if (onBattlefield === undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'subjectSharesName',
          onBattlefield: onBattlefield.toLowerCase(),
          ...(inGraveyard === undefined ? {} : { inGraveyard: inGraveyard.toLowerCase() }),
          ...(negative === undefined ? {} : { negated: true as const }),
        },
        span: r.value.span,
        rule: 'condition.it-shares-name',
      },
      pos: r.pos,
    };
  },
});

export const SUBJECT_NAME_CONDITION_RULES = [CONDITION_IT_SHARES_NAME];
