/**
 * Effect rules of group 10 of the Undead Unleashed deck: "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control."
 * (Ghouls' Night Out; CR 608.2d, 404.1, 110.2a, 400.7). The lowering is in `lower/undead-unleashed-f.ts`; what the cards become afterwards ("They're black Zombies ... and they gain
 * decayed") is `effect.becomes-colored-in-addition`.
 */
import { fail, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.return-one-card-from-each-graveyard';

const CARD_TYPES = 'creature or planeswalker|creature|artifact|enchantment|land|planeswalker';

/**
 * `effect.return-one-card-from-each-graveyard`: "for each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control". The
 * controller chooses one card of the type from each graveyard (a graveyard with none gives none), and the cards chosen enter together under the controller's control. The engine's
 * `moveToZone` of a `choose` with `eachGraveyard`. Not read: "you may", a number, "target", another type word than one card type, "your graveyard", "tapped", "attached", another
 * controller, "that player's" put back, a trailing word.
 */
export const EFFECT_RETURN_ONE_CARD_FROM_EACH_GRAVEYARD = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
    'CR 110.2a (Permanents)',
    'CR 400.7 (General)',
  ],
  examples: [
    "for each player, choose a creature card in that player's graveyard. put those cards onto the battlefield under your control",
    "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control",
    "For each player, choose an artifact card in that player's graveyard. Put those cards onto the battlefield under your control",
    "For each player, choose a creature or planeswalker card in that player's graveyard. Put those cards onto the battlefield under your control",
    'For each player, choose a creature card in that player’s graveyard. Put those cards onto the battlefield under your control',
  ],
  rejects: [
    "For each player, you may choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control",
    "For each player, choose up to one creature card in that player's graveyard. Put those cards onto the battlefield under your control",
    "For each player, choose two creature cards in that player's graveyard. Put those cards onto the battlefield under your control",
    "For each opponent, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control",
    'For each player, choose a creature card in your graveyard. Put those cards onto the battlefield under your control',
    "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield tapped under your control",
    "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under their control",
    "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield",
    "For each player, choose a creature card in that player's graveyard. Put those cards into your hand",
    "For each player, choose a nonland card in that player's graveyard. Put those cards onto the battlefield under your control",
    "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control and draw a card",
    "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control, then draw a card",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `for each player, choose an? (${CARD_TYPES}) card in that player['’]s graveyard\\. put those cards onto the battlefield under your control${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const type = r.value.value[1]?.toLowerCase();
    if (type === undefined) return fail(ctx, pos);
    // Breach the Multiverse: "a creature or planeswalker card" is one card of either type (a union, not both at once).
    const filter: IrNoun['filter'] =
      type === 'creature or planeswalker'
        ? {
            zone: 'graveyard',
            controller: 'you',
            card: true,
            raw: '',
            anyOf: [
              { types: ['creature'], raw: '' },
              { types: ['planeswalker'], raw: '' },
            ],
          }
        : { types: [type], zone: 'graveyard', controller: 'you', card: true, raw: '' };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      upTo: false,
      plural: false,
      other: false,
      filter,
      span,
      rule: RULE,
    };
    return {
      ok: true,
      value: [makeClause(RULE, 'returnOneFromEachGraveyard', { objects: noun }, span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line this rule does not read must stop where it always did. */
export const UNDEAD_UNLEASHED_F_EFFECT_RULES = [
  quietly(EFFECT_RETURN_ONE_CARD_FROM_EACH_GRAVEYARD),
];
