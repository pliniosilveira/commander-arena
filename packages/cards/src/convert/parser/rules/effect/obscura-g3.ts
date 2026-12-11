/**
 * Effect rules of group 3 of the Obscura Operation deck (Jailbreak): returning a card of an opponent's graveyard to the battlefield under its owner's control, and the card of your own
 * graveyard with equal or lesser mana value that the permanent that entered lets you return.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrZoneSpec } from '../../ir/types';
import { graveyardPhrase } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause, single } from './operands';

const IN_ID = 'effect.return-card-in-opponent-graveyard-under-their-control';

/**
 * `effect.return-card-in-opponent-graveyard-under-their-control`: "return target permanent card in an opponent's graveyard to the battlefield under their control" (Jailbreak; CR 115.1,
 * 404.1, 110.2a, 108.3): one target card in the graveyard of any opponent, put onto the battlefield under its owner's control (a card in a graveyard is its owner's, the opponent's), as
 * `effect.return` reads the same card said with "from". Not read: several cards, "up to", another zone, another control, "tapped", a counter, another instruction joined to the clause.
 */
export const EFFECT_RETURN_CARD_IN_OPPONENT_GRAVEYARD = defineRule<Clauses>({
  id: IN_ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 404.1 (Graveyard)',
    'CR 110.2a (Permanents)',
    'CR 108.3 (Owner)',
  ],
  examples: [
    "return target permanent card in an opponent's graveyard to the battlefield under their control",
    "return target creature card in an opponent's graveyard to the battlefield under their control",
  ],
  rejects: [
    "return target permanent card in an opponent's graveyard to the battlefield",
    "return target permanent card in an opponent's graveyard to the battlefield under your control",
    "return target permanent card in an opponent's graveyard to your hand",
    "return up to one target permanent card in an opponent's graveyard to the battlefield under their control",
    "return two target permanent cards in an opponent's graveyard to the battlefield under their control",
    'return target permanent card in your graveyard to the battlefield under their control',
    'return target permanent card in a graveyard to the battlefield under their control',
    "return target permanent card in an opponent's graveyard to the battlefield tapped under their control",
    "return target permanent card in an opponent's graveyard to the battlefield under their control and draw a card",
  ],
  parse: single(
    IN_ID,
    sequence(
      literal('return target '),
      spanned(graveyardPhrase(false, 'inOpponents')),
      spanned(literal(' to the battlefield under their control')),
      pattern(/(?=\.|$)/u),
    ),
    ([, phrase, to]) => {
      const objects: IrNoun = {
        kind: 'noun',
        det: 'target',
        filter: phrase.value,
        upTo: false,
        plural: false,
        other: false,
        span: { start: phrase.span.start - 'target '.length, end: phrase.span.end },
        rule: IN_ID,
      };
      const dest: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        whose: 'owner',
        span: to.span,
        rule: IN_ID,
      };
      return { verb: 'return', args: { objects, to: dest } };
    },
  ),
});

const LESSER_ID = 'effect.return-card-with-equal-or-lesser-mana-value';

/**
 * `effect.return-card-with-equal-or-lesser-mana-value`: "return up to one target permanent card with equal or lesser mana value from your graveyard to the battlefield" (Jailbreak; CR 115.1,
 * 202.3, 404.1, 110.2a): at most one target card of your own graveyard whose mana value is at most that of the permanent an instruction before it put onto the battlefield (the lowering
 * reads it only in the reflexive ability of that instruction, `IrSentence.afterEnters`). Not read: a target that is not "up to one", another graveyard, another zone, "tapped", another
 * instruction joined to the clause.
 */
export const EFFECT_RETURN_CARD_WITH_EQUAL_OR_LESSER_MANA_VALUE = defineRule<Clauses>({
  id: LESSER_ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 202.3 (Mana Value)',
    'CR 404.1 (Graveyard)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    'return up to one target permanent card with equal or lesser mana value from your graveyard to the battlefield',
    'return up to one target creature card with equal or lesser mana value from your graveyard to the battlefield',
  ],
  rejects: [
    'return target permanent card with equal or lesser mana value from your graveyard to the battlefield',
    "return up to one target permanent card with equal or lesser mana value from an opponent's graveyard to the battlefield",
    'return up to one target permanent card with equal or lesser mana value from your graveyard to your hand',
    'return up to one target permanent card with equal or lesser mana value from your graveyard to the battlefield tapped',
    'return up to one target permanent card from your graveyard to the battlefield',
    'return up to two target permanent cards with equal or lesser mana value from your graveyard to the battlefield',
    'return up to one target permanent card with equal or lesser mana value from your graveyard to the battlefield and draw a card',
  ],
  parse: single(
    LESSER_ID,
    sequence(
      literal('return '),
      spanned(literal('up to one')),
      literal(' target '),
      satisfy(
        spanned(graveyardPhrase(false, 'from', undefined, false, false, false, false, true)),
        (phrase) => phrase.value.controller === 'you' && phrase.value.manaValueAtMostMoved === true,
      ),
      spanned(literal(' to the battlefield')),
      pattern(/(?=\.|$)/u),
    ),
    ([, one, , phrase, to]) => {
      const objects: IrNoun = {
        kind: 'noun',
        det: 'target',
        filter: phrase.value,
        count: { kind: 'number', value: 1, span: one.span },
        upTo: true,
        plural: false,
        other: false,
        span: { start: one.span.start, end: phrase.span.end },
        rule: LESSER_ID,
      };
      const dest: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        span: to.span,
        rule: LESSER_ID,
      };
      return { verb: 'return', args: { objects, to: dest } };
    },
  ),
});

const CAST_LINKED_AIS = 'effect.cast-artifact-instant-or-sorcery-from-linked';

/**
 * `effect.cast-artifact-instant-or-sorcery-from-linked`: "you may cast an artifact, instant, or sorcery spell from among cards exiled with ~ without paying its mana cost" (Skyway Robber;
 * CR 608.2g, 118.9, 607.2a): the engine's `castFree` of the cards the permanent exiled (`linkedExile`), of which only an artifact, an instant or a sorcery is offered. The controller may
 * decline. Not read: another list of types, another source, "this turn", paying a cost, several spells, another instruction joined to the clause.
 */
export const EFFECT_CAST_ARTIFACT_INSTANT_OR_SORCERY_FROM_LINKED = defineRule<Clauses>({
  id: CAST_LINKED_AIS,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 607.2a (Linked Abilities)',
  ],
  examples: [
    'you may cast an artifact, instant, or sorcery spell from among cards exiled with ~ without paying its mana cost',
    'cast an artifact, instant, or sorcery spell from among cards exiled with ~ without paying its mana cost',
  ],
  rejects: [
    'you may cast an artifact, instant, or sorcery spell from among cards exiled with it without paying its mana cost',
    'you may cast an artifact, instant, or sorcery spell from among them without paying its mana cost',
    'you may cast an artifact, instant, or sorcery spell from among cards exiled with ~',
    'you may cast an artifact, instant, or sorcery spell from among cards exiled with ~ without paying their mana costs',
    'you may cast an instant or sorcery spell from among cards exiled with ~ without paying its mana cost',
    'you may cast an artifact, instant, or sorcery spell from among cards exiled with ~ this turn without paying its mana cost',
    'you may cast an artifact, instant, or sorcery spell from among cards exiled with ~ without paying its mana cost and draw a card',
    'you may cast any number of artifact, instant, or sorcery spells from among cards exiled with ~ without paying their mana costs',
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /(you may )?cast an artifact, instant, or sorcery spell from among cards exiled with ~ without paying its mana cost(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const span = { start: pos, end: head.pos };
    return {
      ok: true,
      value: [
        makeClause(
          CAST_LINKED_AIS,
          'castLinkedArtifactInstantOrSorcery',
          { may: flag(CAST_LINKED_AIS, head.value[0] !== undefined && head.value[0] !== '', span) },
          span,
        ),
      ],
      pos: head.pos,
    };
  },
});

export const OBSCURA_G3_EFFECT_RULES = [
  EFFECT_RETURN_CARD_IN_OPPONENT_GRAVEYARD,
  EFFECT_RETURN_CARD_WITH_EQUAL_OR_LESSER_MANA_VALUE,
  EFFECT_CAST_ARTIFACT_INSTANT_OR_SORCERY_FROM_LINKED,
].map(quietly);
