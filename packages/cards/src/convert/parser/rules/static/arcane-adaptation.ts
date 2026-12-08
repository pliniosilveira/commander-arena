/**
 * Static rule of the Everyone's Invited deck (issue 142, group 1): "Creatures you control are the chosen type in addition to their other types. The same is true for creature
 * spells you control and creature cards you own that aren't on the battlefield." (Arcane Adaptation, CR 205.3m, 613.1d, 607.2d, 604.3).
 */
import { fail, pattern, quiet } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';

const ID = 'static.creatures-are-the-chosen-type';

/**
 * `static.creatures-are-the-chosen-type`: the creatures the controller controls, the creature spells they control and the creature cards they own outside the battlefield are
 * the creature type the permanent chose as it entered, in addition to their other types, in layer 4 (CR 613.1d; as Changeling works in every zone, CR 702.73a). The two sentences
 * are one statement: the second is read only after the first, in the words the card prints. The engine's `giveChosenCreatureType` with `alsoCardsAndSpells`. Not read: the first
 * sentence alone (the engine has no effect for the battlefield only), another group than the creatures you control, another second sentence, no "in addition to", "every creature
 * type" in place of the chosen one.
 */
export const STATIC_CREATURES_ARE_THE_CHOSEN_TYPE = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['creatures'],
  cites: [
    'CR 205.3m (Subtypes)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 607.2d (Linked Abilities)',
    'CR 604.3 (Handling Static Abilities)',
    'CR 702.73a (Changeling)',
  ],
  examples: [
    "Creatures you control are the chosen type in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
  ],
  rejects: [
    'Creatures you control are the chosen type in addition to their other types.',
    "Creatures you control are the chosen type in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield",
    'Creatures you control are the chosen type in addition to their other types. The same is true for creature spells you control.',
    "Creatures you control are the chosen type in addition to their other types. The same is true for creature spells you cast and creature cards you own that aren't on the battlefield.",
    "Creatures you control are the chosen type. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Creatures you control are every creature type in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Creatures are the chosen type in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Creatures your opponents control are the chosen type in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    "Zombies you control are the chosen type in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.",
    'Creatures you control are the chosen type in addition to their other types. The same is true for creature spells you control and creature cards you own that are on the battlefield.',
  ],
  parse: (ctx, pos) => {
    const subject = quiet(family<IrNoun>('noun', { only: ['noun.plain-permanents'] }))(ctx, pos);
    if (!subject.ok) return subject;
    // Only the creatures you control, with no other quality: the group is read from the object before this effect.
    const { filter } = subject.value;
    if (
      subject.value.other ||
      filter.types?.length !== 1 ||
      filter.types[0] !== 'creature' ||
      filter.controller !== 'you' ||
      (filter.zone !== undefined && filter.zone !== 'battlefield') ||
      Object.keys(filter).some(
        (k) => k !== 'types' && k !== 'controller' && k !== 'zone' && k !== 'raw',
      )
    ) {
      return fail(ctx, pos);
    }
    const tail = pattern(
      / are the chosen type in addition to their other types\. the same is true for creature spells you control and creature cards you own that aren['’]t on the battlefield\./iu,
    )(ctx, subject.pos);
    if (!tail.ok) return tail;
    const { zone, ...unzoned } = filter;
    void zone;
    const span = { start: pos, end: tail.pos };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: { ...subject.value, det: 'each', filter: unzoned, span, rule: ID },
        effects: [{ kind: 'chosenTypeGroups' }],
        span,
        rule: ID,
      },
      pos: tail.pos,
    };
  },
});

export const ARCANE_ADAPTATION_STATIC_RULES = [STATIC_CREATURES_ARE_THE_CHOSEN_TYPE];
