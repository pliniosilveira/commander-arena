/**
 * Noun rule of the Blame Game deck (Rite of the Raging Storm): "creatures named Lightning Rager" (CR 201.2: a name is a characteristic, and the name of a creature is the one its card,
 * token or copy has now).
 */
import { map, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

/** A proper name: capitalised words, with the small words of a title ("of the") and commas between them ("Gollum, Obsessed Stalker"). */
const NAME = "[A-Z][\\p{L}'’-]*(?:(?:,? | (?:(?:of|the|and|to|in|a) )+)[A-Z][\\p{L}'’-]*)*";

/**
 * `noun.creatures-named`: "creatures named Lightning Rager" (CR 201.2, 611.2c): every creature on the battlefield with exactly that name, whoever controls it (the engine's filter `named`).
 * A group read as it is when the ability is looked at. Not read: "~" or a lowercase word as the name (`noun.creatures-named-self` reads the tilde), a controller before the name,
 * the singular, another card type, a creature type or a color before "creatures", "other".
 */
export const NOUN_CREATURES_NAMED = defineRule<IrNoun>({
  id: 'noun.creatures-named',
  family: 'noun',
  leading: ['creatures'],
  cites: ['CR 201.2 (Name)', 'CR 611.2c (Continuous Effects)'],
  examples: [
    'creatures named Lightning Rager',
    'Creatures named Lightning Rager',
    'creatures named Sliver Queen',
    'creatures named Rite of the Raging Storm',
  ],
  rejects: [
    'creature named Lightning Rager',
    'creatures named ~',
    'creatures named',
    'creatures named lightning rager',
    'creatures you control named Lightning Rager',
    'artifact creatures named Lightning Rager',
    'other creatures named Lightning Rager',
    'permanents named Lightning Rager',
    'creatures not named Lightning Rager',
  ],
  parse: node<{ raw: string; name: string }, IrNoun>(
    'noun.creatures-named',
    map(pattern(new RegExp(`[Cc]reatures named (${NAME})${BOUNDARY}`, 'u')), (m) => ({
      raw: m[0],
      name: m[1] ?? '',
    })),
    ({ raw, name }): Bare => ({
      kind: 'noun',
      det: 'each',
      filter: { types: ['creature'], named: name, raw },
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

export const CREATURES_NAMED_NOUN_RULES = [NOUN_CREATURES_NAMED];
