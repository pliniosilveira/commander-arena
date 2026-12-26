/**
 * The static line of Psychic Paper: "Equipped creature has ward {1}, it can't be blocked, and its name and creature type are the last chosen name and creature type." (CR 702.21a,
 * 509.1b, 612.8, 613.1d, 607.2d). What the creature has before the comma is read by the statement parts of `static.attached`; the rest is the two effects the words add: the
 * restriction `cantBeBlocked` and the chosen name and type (the engine's `nameAndTypeAsChosen`).
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule } from '../registry';
import { unit } from './grants';

const ID = 'static.attached-chosen-name-and-type';

const TAIL = pattern(
  /, it can't be blocked, and its name and creature type are the last chosen name and creature type\./iu,
);

/**
 * `static.attached-chosen-name-and-type`. Not read: another host, another order or a part left out, a choice that is not "the last chosen", no period, text after it.
 */
export const STATIC_ATTACHED_CHOSEN_NAME_AND_TYPE = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['equipped'],
  cites: [
    'CR 613.1c (Interaction of Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 607.2d (Linked Abilities)',
  ],
  examples: [
    "Equipped creature has ward {1}, it can't be blocked, and its name and creature type are the last chosen name and creature type.",
  ],
  rejects: [
    "Equipped creature has ward {1}, it can't be blocked, and its name and creature type are the last chosen name and creature type",
    "Equipped creature has ward {1}, it can't be blocked, and its name is the last chosen name.",
    "Equipped creature has ward {1}, it can't attack, and its name and creature type are the last chosen name and creature type.",
    'Equipped creature has ward {1} and its name and creature type are the last chosen name and creature type.',
    "Creatures you control have ward {1}, they can't be blocked, and their names and creature types are the last chosen name and creature type.",
    "Equipped creature has ward {1}, it can't be blocked, and its name and creature type are the chosen name and creature type.",
  ],
  parse: (ctx, pos) => {
    const first = unit(['noun.attached-permanent'], 'attached')(ctx, pos);
    if (!first.ok) return first;
    const tail = TAIL(ctx, first.pos);
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: first.value.noun,
        effects: [
          ...first.value.effects,
          { kind: 'restriction', restriction: 'cantBeBlocked' },
          { kind: 'chosenNameAndType' },
        ],
        span: { start: pos, end: tail.pos },
        rule: ID,
      },
      pos: tail.pos,
    };
  },
});

export const CHOSEN_NAME_AND_TYPE_STATIC_RULES = [STATIC_ATTACHED_CHOSEN_NAME_AND_TYPE];
