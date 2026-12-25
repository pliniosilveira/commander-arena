/** Noun rule of the Heavenly Inferno precon (Archangel of Strife): "creatures controlled by players who chose war" (CR 607.2d: the answers to the source's "each player chooses"). */
import { map, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

/**
 * `noun.creatures-of-players-who-chose`: "creatures controlled by players who chose peace": every creature whose controller chose that name (the engine's filter `controllerChose`).
 * The name is one lowercase word; the card must offer it. Not read: another card type, "other", "who didn't choose".
 */
export const NOUN_CREATURES_OF_PLAYERS_WHO_CHOSE = defineRule<IrNoun>({
  id: 'noun.creatures-of-players-who-chose',
  family: 'noun',
  leading: ['creatures'],
  cites: ['CR 607.2d (Linked Abilities)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'creatures controlled by players who chose war',
    'Creatures controlled by players who chose peace',
  ],
  rejects: [
    'creature controlled by players who chose war',
    'creatures controlled by player who chose war',
    'creatures controlled by players who chose',
    "creatures controlled by players who didn't choose war",
    'other creatures controlled by players who chose war',
    'artifacts controlled by players who chose war',
  ],
  parse: node<{ raw: string; name: string }, IrNoun>(
    'noun.creatures-of-players-who-chose',
    map(
      pattern(new RegExp(`[Cc]reatures controlled by players who chose ([a-z]+)${BOUNDARY}`, 'u')),
      (m) => ({ raw: m[0], name: m[1] ?? '' }),
    ),
    ({ raw, name }): Bare => ({
      kind: 'noun',
      det: 'each',
      filter: { types: ['creature'], controllerChose: name, raw },
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

export const HEAVENLY_B_NOUN_RULES = [NOUN_CREATURES_OF_PLAYERS_WHO_CHOSE];
