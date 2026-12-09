/**
 * Static ability rule of Bell Borca, Spectral Sergeant: "Note the mana value of each card as it's put into exile." (CR 202.3, 400.7, 604.1), the engine's `notesExiledManaValue`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { staticOf } from './angels-words';

/**
 * `static.notes-exiled-mana-value`: "Note the mana value of each card as it's put into exile." (CR 202.3, 400.7: the mana value of the card in exile is kept, for the permanent with the
 * ability and for the turn, `greatestNoted` reads it). Said of the permanent itself, so the subject is only the line's own words, the permanent. Not read: "that is put into exile", another
 * noun than "card", "a card", "each permanent", another zone, a condition or a duration, more words after it.
 */
export const STATIC_NOTES_EXILED_MANA_VALUE = defineRule<IrStatic>({
  id: 'static.notes-exiled-mana-value',
  family: 'static',
  leading: ['note'],
  cites: ['CR 202.3 (Mana Value)', 'CR 400.7 (General)', 'CR 604.1 (Handling Static Abilities)'],
  examples: ["Note the mana value of each card as it's put into exile."],
  rejects: [
    "Note the mana value of each card as it's put into exile",
    "Note the mana value of each card as it's put into your graveyard.",
    "Note the mana value of each permanent as it's put into exile.",
    "Note the mana value of a card as it's put into exile.",
    "Note the mana value of each card as it's put into exile until end of turn.",
    "Note the mana value of each card as it's put into exile and draw a card.",
    "Note the power of each card as it's put into exile.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/note the mana value of each card as it['’]s put into exile/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    // The permanent with the ability is the subject, though the line names none: `~`, as the line of `static.defines-pt` does.
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 1 },
      rule: 'static.notes-exiled-mana-value',
    };
    return {
      ok: true,
      value: staticOf(
        'static.notes-exiled-mana-value',
        subject,
        [{ kind: 'notesExiledManaValue' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const NOTES_EXILE_STATIC_RULES = [STATIC_NOTES_EXILED_MANA_VALUE].map(quietly);
