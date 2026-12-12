/**
 * Static rule of Call for Unity (Food and Fellowship deck): "Creatures you control get +1/+1 for each unity counter on ~." (CR 122.1, 613.4c, 611.3a), and of Gavel of the Righteous
 * (Counter Intelligence deck): "Equipped creature gets +1/+1 for each counter on ~." (every kind of counter).
 */
import { choice, fail, map, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';
import { staticOf } from './angels-words';
import { areTypes, HAS_WHAT } from './grants';

const SINGULAR_SUBJECTS = ['noun.self', 'noun.attached-permanent'];
const PLURAL_SUBJECTS = [
  'noun.plain-permanents',
  'noun.other-permanents',
  'noun.other-subtype-permanents',
];

/**
 * `static.pt-counters-on-source`: "Creatures you control get +1/+1 for each unity counter on ~." (CR 122.1: the counters of one kind a permanent has; CR 613.4c, 611.3a: the bonus is
 * worked out each time the characteristics are, so it follows the counters). The step is +1 or +0 for each of power and toughness (not both 0), the counters are those of the
 * permanent with the ability, and the kind is a word ("unity") or "+1/+1", or none ("for each counter on ~": every kind added together). Not read: another step, a minus, counters on another permanent ("on target creature", "on it"), a
 * duration, a keyword besides, a subject other than the permanent itself or a group of creatures or permanents.
 */
export const STATIC_PT_COUNTERS_ON_SOURCE = defineRule<IrStatic>({
  id: 'static.pt-counters-on-source',
  family: 'static',
  leading: [],
  cites: [
    'CR 122.1 (Counters)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 611.3a (Continuous Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Creatures you control get +1/+1 for each unity counter on ~.',
    'Other creatures you control get +1/+0 for each quest counter on ~.',
    '~ gets +0/+1 for each charge counter on ~.',
    // Reaper's Scythe: what an Equipment gives, worked out from its own counters (CR 301.5a, 613.4c), and a type added (CR 205.1b).
    'Equipped creature gets +1/+1 for each soul counter on ~ and is an Assassin in addition to its other types.',
    // Mace of the Valiant: a keyword the Equipment gives besides.
    'Equipped creature gets +1/+1 for each charge counter on ~ and has vigilance.',
    'Creatures you control get +1/+1 for each unity counter on ~ and have flying.',
    'Enchanted creature gets +1/+1 for each unity counter on ~.',
    // Gavel of the Righteous: every counter on the Equipment, whatever its kind.
    'Equipped creature gets +1/+1 for each counter on ~.',
    '~ gets +0/+1 for each counter on ~.',
    // Kyler, Sigardian Emissary: the other creatures of a type, every kind of counter on the source.
    'Other Humans you control get +1/+1 for each counter on ~.',
  ],
  rejects: [
    'Creatures you control get +1/+1 for each unity counter on ~',
    'Creatures you control get +2/+2 for each unity counter on ~.',
    'Creatures you control get +0/+0 for each unity counter on ~.',
    'Creatures you control get -1/-1 for each unity counter on ~.',
    'Creatures you control get +1/+1 for each unity counter on it.',
    'Creatures you control get +1/+1 for each unity counter on target creature.',
    'Creatures you control get +1/+1 for each unity counters on ~.',
    'Creatures you control get +1/+1 for each counter on ~ until end of turn.',
    'Creatures you control get +1/+1 for each counter on it.',
    'Creatures you control get +1/+1 for each counters on ~.',
    'Creatures you control get +1/+1 for each creature counter on ~.',
    'Creatures you control get +1/+1 for each unity counter on ~ until end of turn.',
    'Equipped creature gets +1/+1 for each soul counter on ~ and have flying.',
    'Creatures you control get +1/+1 for each unity counter on ~ and has flying.',
  ],
  parse: (ctx, pos) => {
    const verb = (only: readonly string[], gets: string) =>
      sequence(quiet(family<IrNoun>('noun', { only })), pattern(new RegExp(` ${gets} `, 'u')));
    const subject = choice(verb(SINGULAR_SUBJECTS, 'gets'), verb(PLURAL_SUBJECTS, 'get'))(ctx, pos);
    if (!subject.ok) return subject;
    // Mace of the Valiant: "... and has vigilance", what the subject has besides (CR 613.1f), with the verb of the subject.
    const singular = subject.value[1][0].trim() === 'gets';
    const andHas = map(
      sequence(
        pattern(singular ? /(?: and |, and |, )has /iu : /(?: and |, and |, )have /iu),
        HAS_WHAT,
      ),
      ([, what]) => what,
    );
    const r = sequence(
      pattern(/\+([01])\/\+([01])(?![\p{L}\p{N}/])/u),
      pattern(/ for each (?:([+-]\d+\/[+-]\d+|[a-z]+) )?counter on ~(?![\p{L}\p{N}])/u),
      optional(
        choice(
          map(
            sequence(pattern(/(?: and |, and |, )/iu), quiet(areTypes(false))),
            ([, what]) => what,
          ),
          andHas,
        ),
        null,
      ),
      pattern(/\./u),
    )(ctx, subject.pos);
    if (!r.ok) return r;
    const [step, counted, tail] = r.value;
    const power = Number(step[1]);
    const toughness = Number(step[2]);
    const counter = counted[1];
    if (
      (power === 0 && toughness === 0) ||
      (counter !== undefined && /^(?:creatures?|cards?|permanents?|lands?)$/u.test(counter))
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: staticOf(
        'static.pt-counters-on-source',
        subject.value[0],
        [
          {
            kind: 'ptCountersOnSource',
            power: power === 1,
            toughness: toughness === 1,
            ...(counter === undefined ? {} : { counter }),
          },
          ...(tail ?? []),
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const PT_COUNTERS_ON_SOURCE_STATIC_RULES = [STATIC_PT_COUNTERS_ON_SOURCE];
