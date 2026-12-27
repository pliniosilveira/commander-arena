/**
 * Effect rule of group 5 of the Mind Flayarrrs deck (Memory Plunder): casting an instant or sorcery card of an opponent's graveyard without paying its mana cost.
 */
import { literal, optional, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY, graveyardPhrase } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { isInstantOrSorcery } from './f144';
import { type Clauses, single } from './operands';

const ID = 'effect.cast-opponent-graveyard-card-free';

/** ". If that spell would be put into their graveyard, exile it instead" (Arcane Heist; CR 614.1a, 400.3: the spell goes to its owner's graveyard, which is the opponent's): the rider of the same spell. */
const EXILE_INSTEAD = pattern(
  new RegExp(
    `\\. if that spell would be put into their graveyard, exile it instead${BOUNDARY}(?!,| and\\b| then\\b)`,
    'iu',
  ),
);

/**
 * `effect.cast-opponent-graveyard-card-free`: "(you may) cast target instant or sorcery card from an opponent's graveyard without paying its mana cost" (CR 115.1, 601.2, 608.2g,
 * 118.9, 108.3: the card is a target in the graveyard of an opponent, whichever one; the spell is cast as the effect resolves and its owner stays the card's owner). The engine's
 * `castCard` with `free`, as `effect.cast-own-graveyard-card-free` reads a card of your own graveyard, and with `exileInstead` when the sentence after it says "If that spell would be put into
 * their graveyard, exile it instead" (Arcane Heist, CR 614.1a). "You may" is the choice the effect asks for itself. Not read: a graveyard that is not an opponent's, several cards, "up to",
 * paying the mana cost, a card that is not an instant or sorcery, another rider, another instruction joined to the clause.
 */
export const EFFECT_CAST_OPPONENT_GRAVEYARD_CARD_FREE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['cast', 'you'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2 (Casting Spells)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: [
    "you may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost",
    "cast target instant or sorcery card from an opponent's graveyard without paying its mana cost",
    "you may cast target sorcery card from an opponent's graveyard without paying its mana cost",
    "you may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost. if that spell would be put into their graveyard, exile it instead",
  ],
  rejects: [
    'you may cast target instant or sorcery card from your graveyard without paying its mana cost',
    'you may cast target instant or sorcery card from a graveyard without paying its mana cost',
    "you may cast target instant or sorcery card from an opponent's graveyard",
    "you may cast up to one target instant or sorcery card from an opponent's graveyard without paying its mana cost",
    "you may cast two target instant or sorcery cards from an opponent's graveyard without paying their mana costs",
    "you may cast target creature card from an opponent's graveyard without paying its mana cost",
    "you may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost and draw a card",
    "you may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost this turn",
    "you may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost. if that spell would be put into a graveyard, exile it instead",
    "you may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost. if that spell would be put into their graveyard, exile it instead and draw a card",
    "you may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost. if that spell would be put into their graveyard, exile it",
  ],
  parse: single(
    ID,
    sequence(
      optional(spanned(literal('you may ')), null),
      literal('cast '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-graveyard-card'] }),
        (noun) =>
          noun.filter.controller === 'opponent' &&
          noun.count === undefined &&
          !noun.upTo &&
          !noun.plural &&
          isInstantOrSorcery(noun.filter),
      ),
      literal(' without paying its mana cost'),
      optional(spanned(EXILE_INSTEAD), null),
      pattern(/(?=\.|$)/u),
    ),
    ([may, , objects, , exileInstead]) => ({
      verb: 'castCard',
      args: {
        objects,
        may: flag(ID, may !== null, objects.span),
        free: flag(ID, true, objects.span),
        exileInstead: flag(ID, exileInstead !== null, objects.span),
      },
    }),
  ),
});

/** "target ... card from that player's graveyard", the noun of the rules that cast it. */
function thatPlayersGraveyardTarget(rule: string): Parser<IrNoun> {
  return (ctx, pos) => {
    const head = literal('target ')(ctx, pos);
    if (!head.ok) return head;
    const phrase = spanned(graveyardPhrase(false, 'fromTriggerPlayer'))(ctx, head.pos);
    if (!phrase.ok) return phrase;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: phrase.value.value,
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: phrase.pos },
      rule,
    };
    return { ok: true, value: noun, pos: phrase.pos };
  };
}

const THAT_ID = 'effect.cast-that-players-graveyard-card-free';

/** ". If that spell would be put into a graveyard, exile it instead" (Wrexial, the Risen Deep; CR 614.1a): the rider of the same spell, said of any graveyard. */
const EXILE_INSTEAD_ANY = pattern(
  new RegExp(
    `\\. if that spell would be put into a graveyard, exile it instead${BOUNDARY}(?!,| and\\b| then\\b)`,
    'iu',
  ),
);

/**
 * `effect.cast-that-players-graveyard-card-free`: "(you may) cast target instant or sorcery card from that player's graveyard without paying its mana cost", with the rider "If that
 * spell would be put into a graveyard, exile it instead" (Wrexial, the Risen Deep; CR 115.1, 601.2, 608.2g, 118.9, 614.1a), in an ability about a player (a combat damage trigger): the
 * card is a target in the graveyard of that player. The engine's `castCard` with `free`, as `effect.cast-opponent-graveyard-card-free` reads one of any opponent's graveyard. "You may"
 * is the choice the effect asks for itself. Not read: another graveyard, several cards, "up to", paying the mana cost, a card that is not an instant or sorcery, another rider, another
 * instruction joined to the clause.
 */
export const EFFECT_CAST_THAT_PLAYERS_GRAVEYARD_CARD_FREE = defineRule<Clauses>({
  id: THAT_ID,
  family: 'effect',
  leading: ['cast', 'you'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2 (Casting Spells)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 614.1a (Replacement Effects)',
  ],
  examples: [
    "you may cast target instant or sorcery card from that player's graveyard without paying its mana cost",
    "cast target instant or sorcery card from that player's graveyard without paying its mana cost",
    "you may cast target sorcery card from that player's graveyard without paying its mana cost",
    "you may cast target instant or sorcery card from that player's graveyard without paying its mana cost. if that spell would be put into a graveyard, exile it instead",
  ],
  rejects: [
    'you may cast target instant or sorcery card from your graveyard without paying its mana cost',
    "you may cast target instant or sorcery card from an opponent's graveyard without paying its mana cost",
    "you may cast target instant or sorcery card from that player's graveyard",
    "you may cast up to one target instant or sorcery card from that player's graveyard without paying its mana cost",
    "you may cast two target instant or sorcery cards from that player's graveyard without paying their mana costs",
    "you may cast target creature card from that player's graveyard without paying its mana cost",
    "you may cast target instant or sorcery card from that player's graveyard without paying its mana cost and draw a card",
    "you may cast target instant or sorcery card from that player's graveyard without paying its mana cost this turn",
    "you may cast target instant or sorcery card from that player's graveyard without paying its mana cost. if that spell would be put into their graveyard, exile it instead",
    "you may cast target instant or sorcery card from that player's graveyard without paying its mana cost. if that spell would be put into a graveyard, exile it instead and draw a card",
    "you may cast target instant or sorcery card from that player's graveyard without paying its mana cost. if that spell would be put into a graveyard, exile it",
  ],
  parse: single(
    THAT_ID,
    sequence(
      optional(spanned(literal('you may ')), null),
      literal('cast '),
      satisfy(
        thatPlayersGraveyardTarget(THAT_ID),
        (noun) => isInstantOrSorcery(noun.filter),
      ),
      literal(' without paying its mana cost'),
      optional(spanned(EXILE_INSTEAD_ANY), null),
      pattern(/(?=\.|$)/u),
    ),
    ([may, , objects, , exileInstead]) => ({
      verb: 'castCard',
      args: {
        objects,
        may: flag(THAT_ID, may !== null, objects.span),
        free: flag(THAT_ID, true, objects.span),
        exileInstead: flag(THAT_ID, exileInstead !== null, objects.span),
      },
    }),
  ),
});

const PAID_ID = 'effect.cast-that-players-graveyard-card';

/**
 * `effect.cast-that-players-graveyard-card`: "you may cast target nonland permanent card from that player's graveyard, and mana of any type can be spent to cast that spell"
 * (Tinybones, the Pickpocket; CR 115.1, 601.2, 608.2g, 609.4b): the card is a target in the graveyard of the player the ability is about, and is cast as the ability resolves,
 * paying its mana cost. The engine's `castCard`, with `anyManaType` when the words say so. Not read: a card that could be a land, another graveyard, several cards, "up to",
 * "without paying its mana cost" (`effect.cast-that-players-graveyard-card-free`), another rider.
 */
export const EFFECT_CAST_THAT_PLAYERS_GRAVEYARD_CARD = defineRule<Clauses>({
  id: PAID_ID,
  family: 'effect',
  leading: ['cast', 'you'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2 (Casting Spells)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 609.4b (Effects)',
  ],
  examples: [
    "you may cast target nonland permanent card from that player's graveyard, and mana of any type can be spent to cast that spell",
    "you may cast target creature card from that player's graveyard",
  ],
  rejects: [
    "you may cast target permanent card from that player's graveyard",
    "you may cast target card from that player's graveyard",
    "you may cast target land card from that player's graveyard",
    "you may cast target creature card from your graveyard",
    "you may cast up to one target creature card from that player's graveyard",
    "you may cast target creature card from that player's graveyard without paying its mana cost",
    "you may cast target creature card from that player's graveyard this turn",
    "you may cast target creature card from that player's graveyard, and mana of any type can be spent to cast that spell and draw a card",
  ],
  parse: single(
    PAID_ID,
    sequence(
      optional(spanned(literal('you may ')), null),
      literal('cast '),
      satisfy(
        thatPlayersGraveyardTarget(PAID_ID),
        // A land card is never cast (CR 305.9): the words must leave lands out.
        (noun) => castableOnly(noun.filter),
      ),
      optional(spanned(literal(', and mana of any type can be spent to cast that spell')), null),
      pattern(/(?=\.|$)/u),
    ),
    ([may, , objects, anyType]) => ({
      verb: 'castCard',
      args: {
        objects,
        may: flag(PAID_ID, may !== null, objects.span),
        anyManaType: flag(PAID_ID, anyType !== null, objects.span),
        exileInstead: flag(PAID_ID, false, objects.span),
      },
    }),
  ),
});

/** Whether every card the filter names is a card that can be cast: "nonland ...", or card types none of which is land. */
function castableOnly(filter: IrNoun['filter']): boolean {
  if (filter.notTypes?.includes('land') === true) return true;
  const types = filter.anyOf?.flatMap((m) => m.types ?? [null]) ?? filter.types;
  return types !== undefined && types.every((t) => t !== null && t !== 'land');
}

export const OPPONENT_GRAVEYARD_CAST_EFFECT_RULES = [
  EFFECT_CAST_OPPONENT_GRAVEYARD_CARD_FREE,
  EFFECT_CAST_THAT_PLAYERS_GRAVEYARD_CARD_FREE,
  EFFECT_CAST_THAT_PLAYERS_GRAVEYARD_CARD,
].map(quietly);
