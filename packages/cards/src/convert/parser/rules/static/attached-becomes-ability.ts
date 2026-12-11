/**
 * `static.attached-becomes-with-ability`: "Enchanted permanent is a colorless land with \"{T}: Add {C}\" and loses all other card types and abilities." (Imprisoned in the Moon;
 * CR 613.1d, 613.1e, 613.1f, 205.1a, 205.3d, 605.1a): what an Aura gives the permanent it is attached to, in the order of the layers: its card types are replaced by the ones
 * named (layer 4: the subtypes of the types it lost go with them, its supertypes and the land types of a land stay), its colors are the ones named (layer 5, "colorless" is none),
 * it loses all its abilities and then has the quoted mana ability (layer 6, in that order, so the loss does not take the given ability away). Not read: a creature or kindred card
 * type (whose creature types the text would leave to guesswork), a quoted ability that is not a mana ability, "loses all other abilities" alone, a subject that is not the
 * attached permanent.
 *
 * Minimus Containment (CR 205.1a, 205.3g): "Enchanted permanent is a Treasure artifact with \"{T}, Sacrifice this artifact: Add one mana of any color,\" and it loses all other
 * abilities.": an artifact type before the card type replaces the artifact types the permanent had, and "it loses all other abilities" ends the sentence; the card types named
 * replace the others all the same (CR 205.1a: no "in addition to its other types"), so a creature is no longer one.
 */
import { ARTIFACT_TYPES } from '@commander-arena/engine';
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrNoun, IrQuotedAbility, IrStatic, IrStaticEffect } from '../../ir/types';
import { COLOR } from '../effect/becomes';
import { CARD_TYPES, typeWords } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { readQuotedAbility } from './quoted';

const ID = 'static.attached-becomes-with-ability';

/** "Treasure ": an artifact type (CR 205.3g), written before the card type artifact. */
const ARTIFACT_SUBTYPE: Parser<string> = satisfy(
  map(pattern(/([A-Z][a-z]+) (?=artifact )/u), (m) => m[1] ?? ''),
  (word) => ARTIFACT_TYPES.includes(word),
);

/** A mana ability in quotes, written without its period ("with \"{T}: Add {C}\" and loses ..."). */
const QUOTED_MANA: Parser<IrQuotedAbility> = satisfy(
  (ctx, pos) => readQuotedAbility(ctx, pos, { mana: true, unpunctuated: true }),
  (quoted) =>
    quoted.ability.kind === 'activated' &&
    quoted.ability.body.sentences.some((s) => s.clauses.some((c) => c.verb === 'addMana')),
);

/**
 * In Too Deep (CR 602.1): an activated ability in quotes that is no mana ability, written without its period ("with \"{2}, Sacrifice ~: Draw a card\" and loses all other
 * abilities."). A text that is not a cost and an effect ("Draw a card") is no activated ability, so it is not read.
 */
const QUOTED_ACTIVATED: Parser<IrQuotedAbility> = satisfy(
  (ctx, pos) => readQuotedAbility(ctx, pos, { mana: false, unpunctuated: true }),
  (quoted) => quoted.ability.kind === 'activated',
);

export const STATIC_ATTACHED_BECOMES_WITH_ABILITY = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['enchanted', 'equipped'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 205.1a (Type Line)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: [
    'Enchanted permanent is a colorless land with "{T}: Add {C}" and loses all other card types and abilities.',
    'Enchanted creature is a land with "{T}: Add {G}" and loses all other card types and abilities.',
    // Minimus Containment: an artifact type, the quote ending with its comma, "it loses all other abilities".
    'Enchanted permanent is a Treasure artifact with "{T}, Sacrifice ~: Add one mana of any color," and it loses all other abilities.',
    // In Too Deep (CR 205.3g): a Clue, whose quoted ability is no mana ability.
    'Enchanted permanent is a colorless Clue artifact with "{2}, Sacrifice ~: Draw a card" and loses all other abilities.',
  ],
  rejects: [
    'Enchanted permanent is a colorless land with "{T}: Add {C}" and loses all other card types and abilities',
    'Enchanted permanent is a colorless land with "{T}: Add {C}" and loses all other abilities.',
    'Enchanted permanent is a colorless creature with "{T}: Add {C}" and loses all other card types and abilities.',
    'Enchanted permanent is a colorless land with "Draw a card" and loses all other card types and abilities.',
    'Enchanted permanent is a colorless land and loses all other card types and abilities.',
    '~ is a colorless land with "{T}: Add {C}" and loses all other card types and abilities.',
    'Enchanted permanent is a Treasure artifact with "{T}, Sacrifice ~: Add one mana of any color," and it loses all other abilities',
    'Enchanted permanent is a Banana artifact with "{T}, Sacrifice ~: Add one mana of any color," and it loses all other abilities.',
    'Enchanted permanent is a Treasure land with "{T}, Sacrifice ~: Add one mana of any color," and it loses all other abilities.',
    'Enchanted permanent is a Treasure artifact with "{T}, Sacrifice ~: Add one mana of any color," and it loses all abilities.',
    'Enchanted permanent is a colorless Clue artifact with "{2}, Sacrifice ~: Draw a card" and loses all other abilities',
    'Enchanted permanent is a colorless Clue artifact with "Draw a card" and loses all other abilities.',
    'Enchanted permanent is a colorless Clue artifact with "{2}, Sacrifice ~: Draw a card" and loses all other card types.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.attached-permanent'] }),
      pattern(/ is an? /iu),
      optional(
        map(sequence(COLOR, literal(' ')), ([colors]) => colors),
        null,
      ),
      optional(ARTIFACT_SUBTYPE, null),
      satisfy(typeWords(CARD_TYPES, false), (types) =>
        types.every((t) => t !== 'creature' && t !== 'kindred'),
      ),
      literal(' with '),
      choice(
        map(
          sequence(
            QUOTED_MANA,
            choice(
              literal(' and loses all other card types and abilities.'),
              literal(' and it loses all other abilities.'),
            ),
          ),
          ([quote]) => quote,
        ),
        // In Too Deep: an activated ability that is no mana ability, and the plain "loses all other abilities".
        map(
          sequence(QUOTED_ACTIVATED, literal(' and loses all other abilities.')),
          ([quote]) => quote,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , colors, subtype, cardTypes, , quoted] = r.value;
    // An artifact type goes with the card type artifact only (CR 205.3g).
    if (subtype !== null && !(cardTypes.length === 1 && cardTypes[0] === 'artifact')) {
      return fail(ctx, pos);
    }
    const effects: IrStaticEffect[] = [
      { kind: 'replaceTypes', cardTypes, subtypes: subtype === null ? [] : [subtype] },
      ...(colors === null ? [] : [{ kind: 'setColors' as const, colors }]),
      { kind: 'loseAllAbilities' },
      { kind: 'grantAbility', ability: quoted },
    ];
    return {
      ok: true,
      value: { kind: 'static', subject, effects, span: { start: pos, end: r.pos }, rule: ID },
      pos: r.pos,
    };
  },
});
