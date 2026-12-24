/**
 * "Whenever you cast an artifact creature spell, it gains sunburst." and "When you next cast an artifact spell this turn, that spell gains sunburst." (CR 702.44a, 702.44d): the spell
 * whose casting caused the trigger gains Sunburst, which the permanent it becomes reads as it enters.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, node, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/** "that spell" or "it": the spell of the cast trigger, bound by the binding pass (the lowering reads it only there). */
const THE_SPELL = node<RegExpExecArray, IrNoun>(
  'effect.spell-gains-sunburst',
  pattern(
    new RegExp(
      `(?:that spell|it)(?= gains (?:sunburst|rebound|bloodthirst [1-9]\\d*)${BOUNDARY})`,
      'iu',
    ),
  ),
  (m) => ({
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: m[0] },
    upTo: false,
    plural: false,
    other: false,
  }),
);

/**
 * `effect.spell-gains-sunburst`: "it gains sunburst", "that spell gains sunburst", "it gains bloodthirst 3", "that spell gains rebound" (CR 702.44a, 702.44d, 702.54a, 702.88a, 400.7): no duration, because the keyword matters only as the spell resolves or the permanent enters
 * (a spell and the permanent it becomes are different objects). The engine's `spellGainsKeyword` of the spell of the trigger. Not read: another keyword, a duration, another
 * subject (a creature, "this spell"), "gain" in the plural, more in the same sentence.
 */
export const EFFECT_SPELL_GAINS_SUNBURST = defineRule<Clauses>({
  id: 'effect.spell-gains-sunburst',
  family: 'effect',
  leading: ['it', 'that'],
  cites: [
    'CR 702.44a (Sunburst)',
    'CR 702.44d (Sunburst)',
    'CR 702.54a (Bloodthirst)',
    'CR 702.88a (Rebound)',
    'CR 400.7 (General)',
    'CR 601.2i (Casting Spells)',
  ],
  examples: [
    'it gains sunburst',
    'that spell gains sunburst',
    'It gains sunburst',
    'it gains bloodthirst 3',
    'that spell gains bloodthirst 2',
    'that spell gains rebound',
  ],
  rejects: [
    'it gains sunburst until end of turn',
    'that spell gains rebound until end of turn',
    'that creature gains rebound',
    'it gains flying',
    'that spell gains flying',
    'that spells gain sunburst',
    'they gain sunburst',
    'that creature gains sunburst',
    'it gain sunburst',
    'it gains sunburst and haste',
    'it gains bloodthirst',
    'it gains bloodthirst x',
    'it gains bloodthirst 3 until end of turn',
    'it gains bloodthirst 0',
    'it gains',
    'item gains sunburst',
  ],
  parse: (ctx, pos) => {
    const spell = THE_SPELL(ctx, pos);
    if (!spell.ok) return spell;
    const after = pattern(
      / gains (sunburst|rebound|bloodthirst [1-9]\d*)(?![\p{L}\p{N}])(?=\.|$)/iu,
    )(ctx, spell.pos);
    if (!after.ok) return after;
    const name = (after.value[1] ?? '').toLowerCase();
    return {
      ok: true,
      value: [
        makeClause(
          'effect.spell-gains-sunburst',
          'spellGainsKeyword',
          {
            spell: spell.value,
            keyword: {
              kind: 'keywordName',
              name,
              span: { start: spell.pos, end: after.pos },
              rule: 'effect.spell-gains-sunburst',
            },
          },
          { start: pos, end: after.pos },
        ),
      ],
      pos: after.pos,
    };
  },
});

/** "that spell", the spell of a cast trigger, before " gains" and a keyword other than sunburst and bloodthirst (those are `effect.spell-gains-sunburst`'s). */
const THAT_SPELL = node<RegExpExecArray, IrNoun>(
  'effect.spell-gains-keywords',
  pattern(/that spell(?= gains (?!sunburst|rebound|bloodthirst))/iu),
  (m) => ({
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: m[0] },
    upTo: false,
    plural: false,
    other: false,
  }),
);

/**
 * `effect.spell-gains-keywords`: "that spell gains deathtouch and lifelink" (CR 613.1f, 702.2, 702.15, 400.7): no duration, because the spell is the same object only while it is on the stack
 * (CR 400.7), so the keywords matter only as it resolves. The engine's `grantKeyword` of the spell of the trigger, once for each keyword. Not read: "it" (a permanent too), a duration, another
 * subject, "gain" in the plural, a quoted ability, more in the same sentence.
 */
export const EFFECT_SPELL_GAINS_KEYWORDS = defineRule<Clauses>({
  id: 'effect.spell-gains-keywords',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 613.1f (Layers)',
    'CR 702.2 (Deathtouch)',
    'CR 702.15 (Lifelink)',
    'CR 400.7 (General)',
  ],
  examples: [
    'that spell gains deathtouch and lifelink',
    'That spell gains flying',
    'that spell gains first strike, trample, and haste',
  ],
  rejects: [
    'that spell gains deathtouch until end of turn',
    'that spells gain deathtouch',
    'that spell gain deathtouch',
    'that spell gains sunburst',
    'that spell gains',
    'that creature gains deathtouch',
    'it gains deathtouch',
    'that spell gains deathtouch. Draw a card',
  ],
  parse: (ctx, pos) => {
    const spell = THAT_SPELL(ctx, pos);
    if (!spell.ok) return spell;
    const gained = spanned(KEYWORD_WORDS)(ctx, spell.pos + ' gains '.length);
    if (!gained.ok) return gained;
    // The sentence ends here: a duration or more words are another rule's.
    const end = pattern(/(?=\.|$)/u)(ctx, gained.pos);
    if (!end.ok) return end;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.spell-gains-keywords',
          'spellGainsKeywords',
          {
            spell: spell.value,
            keywords: {
              kind: 'keywordList',
              names: gained.value.value,
              span: gained.value.span,
              rule: 'effect.spell-gains-keywords',
            },
          },
          { start: pos, end: gained.pos },
        ),
      ],
      pos: gained.pos,
    };
  },
});

// Read quietly: a line these rules do not read keeps the diagnostic of `effect.gain-keyword`.
export const SPELL_GAINS_EFFECT_RULES = [
  EFFECT_SPELL_GAINS_SUNBURST,
  EFFECT_SPELL_GAINS_KEYWORDS,
].map(quietly);
