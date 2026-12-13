/**
 * The amounts that count the cards a player owns across more than one zone (Crackling Drake, CR 604.3, 108.3, 400.3): "the total number of instant and sorcery cards you own in exile
 * and in your graveyard". A card outside the battlefield is its owner's object, so each zone is counted for "you" as the owner; the zones are added into one number (the engine's `sum` of
 * counts, which a characteristic-defining ability already reads, D-131).
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { BOUNDARY, CARD_TYPES, NO_PARTS, toFilter, typeChoice } from '../noun/phrases';
import { defineRule, quietly } from '../registry';

type OwnedZone = 'exile' | 'graveyard';

const ZONE_WORDS: Readonly<Record<OwnedZone, string>> = {
  exile: 'in exile',
  graveyard: 'in your graveyard',
};

/** " you own in exile and in your graveyard", in either order: the zones a count of owned cards spans, each once. */
const OWNED_ZONES = map(
  pattern(
    new RegExp(
      ` you own (in exile and in your graveyard|in your graveyard and in exile)${BOUNDARY}`,
      'iu',
    ),
  ),
  (m): readonly OwnedZone[] =>
    (m[1] ?? '').toLowerCase().startsWith('in exile')
      ? ['exile', 'graveyard']
      : ['graveyard', 'exile'],
);

/**
 * `amount.number-of-owned-in-zones`: "equal to the total number of instant and sorcery cards you own in exile and in your graveyard": the cards of one or more card types (joined by "and",
 * "or" or "and/or", or one type) that "you" own in each of two zones, added together. The head is "equal to the number of" or "equal to the total number of", the words of a characteristic-defining ability. Not read: a
 * controller other than "you own", one zone, a zone twice, a third zone, a noun that is not a card type ("Wizard cards"), a count of "cards" with no type (`amount.number-of` reads that).
 */
export const AMOUNT_NUMBER_OF_OWNED_IN_ZONES = defineRule<IrAmount>({
  id: 'amount.number-of-owned-in-zones',
  family: 'amount',
  leading: ['equal'],
  cites: [
    'CR 604.3 (Handling Static Abilities)',
    'CR 108.3 (Owner)',
    'CR 400.3 (Zones)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'equal to the total number of instant and sorcery cards you own in exile and in your graveyard',
    'equal to the number of instant and sorcery cards you own in your graveyard and in exile',
    'equal to the number of creature cards you own in exile and in your graveyard',
    'equal to the number of instant or sorcery cards you own in exile and in your graveyard',
  ],
  rejects: [
    'equal to the total number of instant and sorcery cards you own in exile',
    'equal to the total number of instant and sorcery cards you own in your graveyard',
    'equal to the total number of instant and sorcery cards you own in exile and in exile',
    'equal to the total number of instant and sorcery cards you own in exile and in your hand',
    'equal to the total number of instant and sorcery cards your opponents own in exile and in your graveyard',
    'equal to the total number of instant and sorcery cards in exile and in your graveyard',
    'equal to the total number of cards you own in exile and in your graveyard',
    'equal to the total number of instant and sorcery card you own in exile and in your graveyard',
    'equal to the total number of Wizard cards you own in exile and in your graveyard',
    'equal to the total number of instant and sorcery cards you own in exile and in your graveyard and in your hand',
    'equal to the total number of instant and sorcery cards you own in exile and in your graveyard plus 1',
  ],
  parse: (ctx, pos) => {
    const head = choice(
      literal('equal to the total number of '),
      literal('equal to the number of '),
    )(ctx, pos);
    if (!head.ok) return head;
    const kinds = sequence(
      choice(
        typeChoice(CARD_TYPES, false, 'and/or'),
        typeChoice(CARD_TYPES, false, 'and'),
        typeChoice(CARD_TYPES, false, 'or'),
        map(pattern(new RegExp(`(${CARD_TYPES})(?= cards${BOUNDARY})`, 'iu')), (m) => [
          (m[1] ?? '').toLowerCase(),
        ]),
      ),
      literal(' '),
      pattern(new RegExp(`cards${BOUNDARY}`, 'iu')),
    )(ctx, head.pos);
    if (!kinds.ok) return fail(ctx, pos);
    const zones = OWNED_ZONES(ctx, kinds.pos);
    if (!zones.ok) return fail(ctx, pos);
    const [types] = kinds.value;
    const parts = zones.value.map((zone): IrAmount => {
      const raw = `${types.join(' and ')} cards ${ZONE_WORDS[zone]}`;
      const noun: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter: {
          ...toFilter(zone, { ...NO_PARTS, controller: 'you' }, raw),
          anyOf: types.map((t) => ({ types: [t], raw: t })),
          card: true,
        },
        upTo: false,
        plural: true,
        other: false,
        span: { start: head.pos, end: zones.pos },
        rule: 'amount.number-of-owned-in-zones',
      };
      return { kind: 'countOf', of: noun, span: { start: pos, end: zones.pos } };
    });
    return {
      ok: true,
      value: { kind: 'sum', of: parts, span: { start: pos, end: zones.pos } },
      pos: zones.pos,
    };
  },
});

/** Quiet: a line this rule does not read must stop where it always did, with the diagnostics of `amount.number-of`. */
export const OWNED_IN_ZONES_AMOUNT_RULES = [quietly(AMOUNT_NUMBER_OF_OWNED_IN_ZONES)];
