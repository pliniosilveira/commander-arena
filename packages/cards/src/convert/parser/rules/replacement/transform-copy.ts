/**
 * Replacement rule of a double-faced card that becomes a copy as it transforms (Ludevic, Necrogenius // Olag, Ludevic's Hubris; CR 701.27, 712.18, 707.2, 707.9; unchecked: the CR text
 * was not at hand): "As ~ transforms into ~, it becomes a copy of a creature card exiled with it, except its name is ~, it's 4/4, and it's a legendary blue and black Zombie in addition to
 * its other colors and types. Put a number of +1/+1 counters on ~ equal to the number of creature cards exiled with it."
 */
import { fail, pattern } from '../../combinators';
import type { IrAbility, IrBasePt, IrClause, IrCounterSpec, IrTypeList } from '../../ir/types';
import { EMBLEM_ABILITY } from '../effect/planeswalker';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule } from '../registry';
import { replacement } from './shared';

const COLOR = '(?:white|blue|black|red|green)';

/**
 * `replacement.as-transforms-copy-linked`: the permanent becomes, as it transforms into the face the text is on, a copy of a card of one card type among those it exiled, with the new
 * face's name, a size, the legendary supertype and creature types and colors in addition to its own, then gets as many counters as there are such cards exiled with it. The engine's
 * `asTransforms`. Not read: another card type, another kind of exception, a card that is not "exiled with it", a different counter count, a missing or other following sentence.
 */
export const REPLACEMENT_AS_TRANSFORMS_COPY_LINKED = defineRule<IrAbility>({
  id: 'replacement.as-transforms-copy-linked',
  family: 'replacement',
  leading: ['as'],
  cites: [
    'CR 701.27 (Transform)',
    'CR 712.18 (Double-Faced Cards)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 607.2a (Linked Abilities)',
  ],
  examples: [
    "As ~ transforms into ~, it becomes a copy of a creature card exiled with it, except its name is ~, it's 4/4, and it's a legendary blue and black Zombie in addition to its other colors and types. Put a number of +1/+1 counters on ~ equal to the number of creature cards exiled with it.",
    'As ~ transforms into ~, it becomes a copy of a creature card exiled with it, except its name is ~, it’s 3/3, and it’s a legendary black Vampire in addition to its other colors and types. Put a number of +1/+1 counters on ~ equal to the number of creature cards exiled with it.',
  ],
  rejects: [
    "As ~ transforms into ~, it becomes a copy of a creature card exiled with it, except its name is ~, it's 4/4, and it's a legendary blue and black Zombie in addition to its other colors and types. Put a number of +1/+1 counters on ~ equal to the number of creature cards exiled with it",
    "As ~ transforms into ~, it becomes a copy of a creature card exiled with it, except its name is ~, it's 4/4, and it's a legendary blue and black Zombie in addition to its other colors and types.",
    "As ~ transforms into ~, it becomes a copy of a creature card exiled with it, except its name is ~, it's 4/4, and it's a legendary blue and black Zombie in addition to its other colors and types. Put a number of +1/+1 counters on ~ equal to the number of cards exiled with it.",
    "As ~ transforms into ~, it becomes a copy of a creature card exiled with it, except its name is ~, it's 4/4, and it's a blue and black Zombie in addition to its other colors and types. Put a number of +1/+1 counters on ~ equal to the number of creature cards exiled with it.",
    "As ~ transforms into ~, it becomes a copy of a creature card, except its name is ~, it's 4/4, and it's a legendary blue and black Zombie in addition to its other colors and types. Put a number of +1/+1 counters on ~ equal to the number of creature cards exiled with it.",
    "As ~ transforms into ~, it becomes a copy of a creature card exiled with it, except its name is ~, it's 4/4, and it's a legendary blue and black Goblinoid in addition to its other colors and types. Put a number of +1/+1 counters on ~ equal to the number of creature cards exiled with it.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.as-transforms-copy-linked';
    const r = pattern(
      new RegExp(
        `[Aa]s ~ transforms into ~, it becomes a copy of a creature card exiled with it, except its name is ~, it['’]s (\\d+)/(\\d+), and it['’]s a legendary (${COLOR}(?: and ${COLOR})?) ([A-Z][a-z]+) in addition to its other colors and types\\. Put a number of ([+-]\\d+/[+-]\\d+) counters on ~ equal to the number of creature cards exiled with it\\.`,
        'u',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, power, toughness, colors, subtype, counter] = r.value;
    if (
      power === undefined ||
      toughness === undefined ||
      colors === undefined ||
      subtype === undefined ||
      counter === undefined ||
      !CREATURE_TYPES.has(subtype)
    ) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const pt: IrBasePt = {
      kind: 'basePt',
      power: Number(power),
      toughness: Number(toughness),
      span,
      rule: id,
    };
    const types: IrTypeList = {
      kind: 'typeList',
      subtypes: [subtype],
      supertypes: ['legendary'],
      colors: colors.toLowerCase().split(' and '),
      additive: true,
      span,
      rule: id,
    };
    const counterSpec: IrCounterSpec = { kind: 'counterSpec', name: counter, span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'asTransformsCopy',
      args: { pt, types, counter: counterSpec },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.as-transforms-emblem`: "As ~ transforms into ~, you get an emblem with "..."" (the "Super Nova" of Sephiroth, One-Winged Angel; CR 701.27, 114.1): the engine's
 * `asTransformsEmblem`, with the one ability in the quotes. Not read: another player, two quotes, a second sentence.
 */
export const REPLACEMENT_AS_TRANSFORMS_EMBLEM = defineRule<IrAbility>({
  id: 'replacement.as-transforms-emblem',
  family: 'replacement',
  leading: ['as'],
  cites: ['CR 701.27 (Transform)', 'CR 114.1 (Emblems)', 'CR 114.2 (Emblems)'],
  examples: [
    'As ~ transforms into ~, you get an emblem with "Whenever a creature dies, target opponent loses 1 life and you gain 1 life."',
  ],
  rejects: [
    'As ~ transforms into ~, you get an emblem',
    'As ~ transforms into ~, target opponent gets an emblem with "Creatures you control get +1/+1."',
    'As ~ transforms, you get an emblem with "Creatures you control get +1/+1."',
    'When ~ transforms into ~, you get an emblem with "Creatures you control get +1/+1."',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.as-transforms-emblem';
    const lead = pattern(/[Aa]s ~ transforms into ~, you get an emblem with /u)(ctx, pos);
    if (!lead.ok) return lead;
    const quoted = EMBLEM_ABILITY(ctx, lead.pos);
    if (!quoted.ok) return quoted;
    const span = { start: pos, end: quoted.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'asTransformsEmblem',
      args: { emblem: quoted.value },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: quoted.pos };
  },
});

export const TRANSFORM_COPY_REPLACEMENT_RULES = [
  REPLACEMENT_AS_TRANSFORMS_COPY_LINKED,
  REPLACEMENT_AS_TRANSFORMS_EMBLEM,
];
