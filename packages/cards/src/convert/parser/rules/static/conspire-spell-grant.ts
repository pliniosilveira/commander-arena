/**
 * Static rule of the Arcane Maelstrom deck (Wort, the Raidmother): "Each red or green instant or sorcery spell you cast has conspire." (CR 702.78a, 601.2a, 613.1f, 604.2).
 */
import { fail, pattern } from '../../combinators';
import type { IrFilter, IrNoun, IrStatic } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'static.each-spell-you-cast-has-conspire';
const COLOR = '(?:white|blue|black|red|green)';
const KIND = '(?:instant|sorcery|creature|artifact|enchantment|planeswalker)';

/**
 * The spell a list of colors and a list of card types name, each list joined with "or" ("red or green instant or sorcery"): a spell of one of the colors and of one of the types. One
 * color and one type are plain fields of the filter; more than one of either is a choice of every pair, one member for each (the engine's filter has a single `anyOf`).
 */
function spellFilter(colors: readonly string[], types: readonly string[], raw: string): IrFilter {
  if (colors.length <= 1 && types.length <= 1) {
    return {
      ...(colors.length === 0 ? {} : { colors: [...colors] }),
      ...(types.length === 0 ? {} : { types: [...types] }),
      raw,
    };
  }
  const color = colors.length === 0 ? [undefined] : colors;
  const kind = types.length === 0 ? [undefined] : types;
  const anyOf = color.flatMap((c) =>
    kind.map(
      (t): IrFilter => ({
        ...(c === undefined ? {} : { colors: [c] }),
        ...(t === undefined ? {} : { types: [t] }),
        raw: [c, t].filter((w) => w !== undefined).join(' '),
      }),
    ),
  );
  return { anyOf, raw };
}

/** The words of a list joined with "or", or none; false when a word comes twice ("red or red"). */
function wordsOf(list: string | undefined): readonly string[] | false {
  if (list === undefined) return [];
  const words = list.split(' or ');
  return new Set(words).size === words.length ? words : false;
}

/**
 * `static.each-spell-you-cast-has-conspire`: a static ability of a permanent that gives conspire (CR 702.78a) to the spells its controller casts that the subject names: one or more
 * colors and one or more card types, each list joined with "or" ("Each red or green instant or sorcery spell you cast has conspire."). The engine's `grantKeywordToSpells` with
 * `conspire`. Not read: spells of other players, another keyword, two keywords, a cost or a number after the keyword, a quality of the spell other than its colors and card types,
 * "and" lists, no color and no card type, no period.
 */
export const STATIC_EACH_SPELL_YOU_CAST_HAS_CONSPIRE = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 702.78a (Conspire)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Each red or green instant or sorcery spell you cast has conspire.',
    'Each red sorcery spell you cast has conspire.',
    'Each instant or sorcery spell you cast has conspire.',
    'Each blue spell you cast has conspire.',
    'Each white or blue creature spell you cast has conspire.',
    'Each noncreature spell you cast from exile has conspire.',
  ],
  rejects: [
    'Each red or green instant or sorcery spell you cast has conspire',
    'Each red or green instant or sorcery spell your opponents cast has conspire.',
    'Each red or green instant or sorcery spell has conspire.',
    'Each red or green instant or sorcery spell you cast has conspire and flying.',
    'Each red or green instant or sorcery spell you cast has conspire 2.',
    'Each red or green instant or sorcery spell you cast has conspire {1}.',
    'Each red or green instant or sorcery spell you cast has convoke.',
    'Each red and green instant or sorcery spell you cast has conspire.',
    'Each red or red instant spell you cast has conspire.',
    'Each spell you cast has conspire.',
    'Each red or green instant or sorcery spells you cast have conspire.',
    'Each red or green instant or sorcery spell you cast gains conspire until end of turn.',
    'Each red or green instant or sorcery card in your hand has conspire.',
  ],
  parse: (ctx, pos) => {
    // Rassilon, the War President: "Each noncreature spell you cast from exile has conspire." (CR 601.2a: cast from exile).
    const exiled = pattern(/[Ee]ach noncreature spell you cast from exile has conspire\./u)(
      ctx,
      pos,
    );
    if (exiled.ok) {
      const end = pos + 'Each noncreature spell'.length;
      return {
        ok: true,
        value: {
          kind: 'static',
          subject: {
            kind: 'noun',
            det: 'each',
            filter: {
              notTypes: ['creature'],
              controller: 'you',
              castFromExile: true,
              raw: 'noncreature',
            },
            upTo: false,
            plural: false,
            other: false,
            span: { start: pos, end },
            rule: ID,
          },
          effects: [{ kind: 'spellKeyword', keyword: 'conspire' }],
          span: { start: pos, end: exiled.pos },
          rule: ID,
        },
        pos: exiled.pos,
      };
    }
    const r = pattern(
      new RegExp(
        `[Ee]ach (?:(${COLOR}(?: or ${COLOR})*) )?(?:(${KIND}(?: or ${KIND})*) )?spell you cast has conspire\\.`,
        'u',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const colors = wordsOf(r.value[1]);
    const types = wordsOf(r.value[2]);
    if (colors === false || types === false || colors.length + types.length === 0) {
      return fail(ctx, pos);
    }
    const head = ctx.text.slice(
      pos + 'Each '.length,
      r.pos - ' spell you cast has conspire.'.length,
    );
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...spellFilter(colors, types, head), controller: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 'Each '.length + head.length + ' spell'.length },
      rule: ID,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellKeyword', keyword: 'conspire' }],
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const CONSPIRE_SPELL_GRANT_STATIC_RULES = [STATIC_EACH_SPELL_YOU_CAST_HAS_CONSPIRE];
