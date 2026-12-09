/**
 * Static rules of the Legends' Legacy deck (issue 165, group 2): what an Equipment gives the permanent it is attached to, then more while that permanent is legendary or of a color
 * (Tenza, Godo's Maul).
 */
import { choice, fail, map, pattern, sequence } from '../../combinators';
import type { IrCondition, IrNoun, IrStatic, IrStaticEffect } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family } from '../registry';

const QUALITIES = 'white|blue|black|red|green|legendary';

type More = { readonly quality: string; readonly effects: readonly IrStaticEffect[] };

/** "gets an additional +2/+2" or "has trample and haste": the things the host gets while the condition holds. */
const ADDITIONAL = choice<readonly IrStaticEffect[]>(
  map(
    pattern(/gets an additional ([+-]\d+)\/([+-]\d+)(?![\p{L}\p{N}/])/u),
    (m): readonly IrStaticEffect[] => [
      { kind: 'pt', power: Number(m[1]) + 0, toughness: Number(m[2]) + 0 },
    ],
  ),
  map(sequence(pattern(/has /u), KEYWORD_WORDS), ([, words]): readonly IrStaticEffect[] =>
    words.map((keyword): IrStaticEffect => ({ kind: 'grantKeyword', keyword })),
  ),
);

/** " As long as it's red, it has trample.": a sentence of the statement that gives the host more while it is legendary or of a color. */
const MORE = (ctx: Parameters<typeof ADDITIONAL>[0], pos: number) => {
  const head = pattern(new RegExp(` As long as it['’]s (${QUALITIES}), it `, 'iu'))(ctx, pos);
  if (!head.ok) return head;
  const what = ADDITIONAL(ctx, head.pos);
  if (!what.ok) return what;
  const end = pattern(/\./u)(ctx, what.pos);
  if (!end.ok) return end;
  const quality = (head.value[1] ?? '').toLowerCase();
  return {
    ok: true as const,
    value: { quality, effects: what.value } satisfies More,
    pos: end.pos,
  };
};

/**
 * `static.attached-then-conditional-more`: "Equipped creature gets +1/+1. As long as it's legendary, it gets an additional +2/+2. As long as it's red, it has trample." (CR 611.3a,
 * 613.4c, 613.1f, 205.4a, 105.2: the attached permanent gets what the first sentence says, and more while it is legendary or of a color; the engine's `objectMatches` of the permanent the
 * source is attached to, read after layers 1, 4 and 5, so each part is a static ability with its own condition, the IR's `effectConditions`). A plain `static.attached` sentence, then one or
 * two sentences about "it". Not read: a condition in the first sentence, "it" with no "additional" for a change of power and toughness, an effect other than that or keywords, a quality
 * other than legendary or one color, "enchanted" or "equipped" in the later sentences, a sentence with no period.
 */
export const STATIC_ATTACHED_THEN_CONDITIONAL_MORE = defineRule<IrStatic>({
  id: 'static.attached-then-conditional-more',
  family: 'static',
  leading: ['enchanted', 'equipped'],
  cites: [
    'CR 611.3a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 205.4a (Supertypes)',
    'CR 105.2 (Colors)',
  ],
  examples: [
    "Equipped creature gets +1/+1. As long as it's legendary, it gets an additional +2/+2. As long as it's red, it has trample.",
    "Equipped creature gets +1/+1. As long as it's legendary, it gets an additional +2/+2.",
    "Enchanted creature gets +1/+1. As long as it's green, it has vigilance and lifelink.",
  ],
  rejects: [
    "Equipped creature gets +1/+1. As long as it's legendary, it gets an additional +2/+2",
    "Equipped creature gets +1/+1. As long as it's legendary, it gets +2/+2.",
    "Equipped creature gets +1/+1. As long as it's purple, it has trample.",
    "Equipped creature gets +1/+1. As long as it's red or legendary, it has trample.",
    'Equipped creature gets +1/+1. As long as equipped creature is red, it has trample.',
    "Equipped creature gets +1/+1. As long as it's red, it can't be blocked.",
    "Equipped creature gets +1/+1. If it's red, it has trample.",
    "As long as it's red, equipped creature gets +1/+1. As long as it's legendary, it gets an additional +2/+2.",
    "Equipped creature gets +1/+1 as long as it's red. As long as it's legendary, it gets an additional +2/+2.",
  ],
  parse: (ctx, pos) => {
    const first = family<IrStatic>('static', { only: ['static.attached'] })(ctx, pos);
    if (!first.ok) return first;
    const base = first.value;
    const via = base.subject.det;
    if (
      (via !== 'equipped' && via !== 'enchanted') ||
      base.condition !== undefined ||
      base.also !== undefined ||
      base.effectConditions !== undefined ||
      base.functionsIn !== undefined ||
      base.effects.length === 0
    ) {
      return fail(ctx, pos);
    }
    const more: More[] = [];
    let end = first.pos;
    for (;;) {
      const next = MORE(ctx, end);
      if (!next.ok) break;
      more.push(next.value);
      end = next.pos;
    }
    if (more.length === 0) return fail(ctx, pos);
    const subject: IrNoun = base.subject;
    const conditionOf = (quality: string): IrCondition => ({
      kind: 'condition',
      test: {
        kind: 'attachedTo',
        filter:
          quality === 'legendary'
            ? { types: ['creature'], supertypes: ['legendary'], raw: `it's ${quality}` }
            : { types: ['creature'], colors: [quality], raw: `it's ${quality}` },
        via,
      },
      span: { start: pos, end },
      rule: 'static.attached-then-conditional-more',
    });
    return {
      ok: true,
      value: {
        ...base,
        subject,
        effects: [...base.effects, ...more.flatMap((m) => m.effects)],
        effectConditions: [
          ...base.effects.map(() => null),
          ...more.flatMap((m) => m.effects.map(() => conditionOf(m.quality))),
        ],
        span: { start: pos, end },
        rule: 'static.attached-then-conditional-more',
      },
      pos: end,
    };
  },
});

export const LEGENDS_LEGACY_STATIC_RULES = [STATIC_ATTACHED_THEN_CONDITIONAL_MORE];
