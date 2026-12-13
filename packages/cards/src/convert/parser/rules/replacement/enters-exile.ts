/**
 * Replacement rule of the Prismari Performance deck (Living Lore): "As ~ enters, exile an instant or sorcery card from your graveyard." (CR 614.12, 607.2a, 406.3.) The permanent exiles
 * the card before it is on the battlefield and remembers it as exiled with it, which the other abilities of the same card read ("the exiled card").
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { BOUNDARY, CARD_TYPES, NO_PARTS, toFilter, typeChoice } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.as-enters-exile-from-graveyard';

/**
 * `replacement.as-enters-exile-from-graveyard`: "As ~ enters, exile an instant or sorcery card from your graveyard." (CR 614.12, 406.3, 607.2a: the controller of the permanent chooses a
 * card of their own graveyard that matches, before it enters, and it is exiled with the permanent.) The engine's `asEntersExile`. Not read: "you may" (the exile is not optional), another
 * graveyard than "your graveyard", a noun that is not a card type, "target", a number of cards, text after the sentence.
 */
export const REPLACEMENT_AS_ENTERS_EXILE_FROM_GRAVEYARD = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['as'],
  cites: ['CR 614.12 (Replacement Effects)', 'CR 607.2a (Linked Abilities)', 'CR 406.3 (Exile)'],
  examples: [
    'As ~ enters, exile an instant or sorcery card from your graveyard.',
    'As ~ enters the battlefield, exile an instant or sorcery card from your graveyard.',
    'As ~ enters, exile a creature card from your graveyard.',
    'As ~ enters, exile an artifact, creature, or enchantment card from your graveyard.',
  ],
  rejects: [
    'As ~ enters, exile an instant or sorcery card from your graveyard',
    'As ~ enters, you may exile an instant or sorcery card from your graveyard.',
    'As ~ enters, exile an instant or sorcery card from a graveyard.',
    'As ~ enters, exile an instant or sorcery card from an opponent’s graveyard.',
    'As ~ enters, exile two instant or sorcery cards from your graveyard.',
    'As ~ enters, exile an instant or sorcery card from your hand.',
    'As ~ enters, exile a Wizard card from your graveyard.',
    'As ~ enters, exile target instant or sorcery card from your graveyard.',
    'As ~ enters, exile an instant or sorcery from your graveyard.',
    'As ~ enters, exile an instant or sorcery card from your graveyard. ~ gets +1/+1.',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/as ~ enters(?: the battlefield)?, exile an? /iu)(ctx, pos);
    if (!head.ok) return head;
    const tail = sequence(
      choice(
        typeChoice(CARD_TYPES, false, 'or'),
        map(pattern(new RegExp(`(${CARD_TYPES})(?= card${BOUNDARY})`, 'iu')), (m) => [
          (m[1] ?? '').toLowerCase(),
        ]),
      ),
      literal(' card from your graveyard.'),
    )(ctx, head.pos);
    if (!tail.ok) return fail(ctx, pos);
    const [types] = tail.value;
    const span = { start: pos, end: tail.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        ...toFilter('graveyard', { ...NO_PARTS, controller: 'you' }, `${types.join(' or ')} card`),
        anyOf: types.map((t) => ({ types: [t], raw: t })),
        card: true,
      },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersExile',
      args: { what },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: tail.pos };
  },
});

export const ENTERS_EXILE_REPLACEMENT_RULES = [quietly(REPLACEMENT_AS_ENTERS_EXILE_FROM_GRAVEYARD)];
