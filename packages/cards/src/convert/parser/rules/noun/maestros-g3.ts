/**
 * Noun rules of group 3 of the Maestros Massacre deck (issue 173): "target card named ~ from your graveyard" (Rekindling Phoenix's token: CR 201.2, 115.1, 404.1).
 */
import { map, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY, NO_PARTS, toFilter } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

/**
 * `noun.target-card-named-self`: "target card named ~ from your graveyard" (CR 201.2: a card's name is a characteristic; CR 115.1, 404.1). One card of the controller's graveyard whose
 * name is the one of the card the text is on (the tilde, which normalization writes). The lowering gives it the card's whole name and refuses a text where the tilde may stand for a
 * shorter name. Not read: another name, another zone, "up to", a plural, a card type before "card".
 */
export const NOUN_TARGET_CARD_NAMED_SELF = defineRule<IrNoun>({
  id: 'noun.target-card-named-self',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 201.2 (Name)', 'CR 115.1 (Targets)', 'CR 404.1 (Graveyard)'],
  examples: ['target card named ~ from your graveyard'],
  rejects: [
    'target card named ~ from a graveyard',
    'target card named ~ from an opponent’s graveyard',
    'target card named ~',
    'target card named Bob from your graveyard',
    'target creature card named ~ from your graveyard',
    'target cards named ~ from your graveyard',
    'up to one target card named ~ from your graveyard',
    'target card named ~s from your graveyard',
  ],
  parse: node<string, IrNoun>(
    'noun.target-card-named-self',
    map(
      pattern(new RegExp(`target card named ~ from your graveyard${BOUNDARY}`, 'iu')),
      (m) => m[0],
    ),
    (raw): Bare => ({
      kind: 'noun',
      det: 'target',
      filter: {
        ...toFilter('graveyard', { ...NO_PARTS, controller: 'you' }, raw),
        namedSelf: true,
      },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

export const MAESTROS_G3_NOUN_RULES = [NOUN_TARGET_CARD_NAMED_SELF];
