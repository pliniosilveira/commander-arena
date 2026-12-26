/**
 * Effect rule of the Multiverse Reforged deck (issue 81, Venser, Fervent Forger): copying a spell an opponent controls twice.
 */
import { literal, pattern, quiet, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { BOUNDARY, spellPhrase } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { makeNoun } from '../trigger/subjects';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copy-spell-twice';

/**
 * `effect.copy-spell-twice`: "copy target instant or sorcery spell an opponent controls twice. You may choose new targets for the copies." (CR 707.10, 707.10c: two copies of a spell
 * the caster does not control, each a spell its copier controls, and the copier may choose new targets for each). The engine's `copySpell` with a `count` of two and `newTargets`
 * `may`; the permission to choose new targets for the copies is part of the instruction. Echo Mage: "copy target instant or sorcery spell twice" names any spell. Not read: another number of copies, a spell you control, "the copy", no permission.
 */
export const EFFECT_COPY_SPELL_TWICE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['copy'],
  cites: [
    'CR 707.10 (Copying Objects)',
    'CR 707.10c (Copying Objects)',
    'CR 601.2c (Casting Spells)',
  ],
  examples: [
    'copy target instant or sorcery spell an opponent controls twice. you may choose new targets for the copies',
    'copy target spell an opponent controls twice. you may choose new targets for the copies',
    'copy target instant or sorcery spell twice. you may choose new targets for the copies',
  ],
  rejects: [
    'copy target instant or sorcery spell an opponent controls twice',
    'copy target instant or sorcery spell an opponent controls. you may choose new targets for the copy',
    'copy target instant or sorcery spell an opponent controls three times. you may choose new targets for the copies',
    'copy target instant or sorcery spell you control twice. you may choose new targets for the copies',
    'copy target instant or sorcery spell an opponent controls twice. you may choose new targets for the copy',
    'copy target instant or sorcery spell an opponent controls twice and draw a card',
    'copy target creature an opponent controls twice. you may choose new targets for the copies',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('copy target '),
      spanned(spellPhrase()),
      pattern(new RegExp(`( an opponent controls)? twice${BOUNDARY}`, 'iu')),
      quiet(
        pattern(
          /\. you may choose new targets for the copies(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const filter = r.value[1];
    const span = { start: pos, end: r.pos };
    const spell: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: r.value[2][1] ? { ...filter.value, controller: 'opponent' } : filter.value,
      upTo: false,
      plural: false,
      other: false,
      span: filter.span,
      rule: ID,
    };
    const count: IrAmount = { kind: 'number', value: 2, span };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'copySpell',
          { spell, newTargets: { kind: 'flag', value: true, span, rule: ID }, count },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.copy-spell-per-earlier-spell`: "copy it for each other instant and sorcery spell you've cast before it this turn. You may choose new targets for the copies." (Thousand-Year
 * Storm; CR 707.10, 707.10c, 601.2i). The engine's `copySpell` of the spell of the cast trigger, with a count of the controller's instant and sorcery spells cast before it this
 * turn. Not read: another card type, every player's spells, "after it", no permission to choose new targets.
 */
export const EFFECT_COPY_SPELL_PER_EARLIER_SPELL = defineRule<Clauses>({
  id: 'effect.copy-spell-per-earlier-spell',
  family: 'effect',
  leading: ['copy'],
  cites: [
    'CR 707.10 (Copying Objects)',
    'CR 707.10c (Copying Objects)',
    'CR 601.2i (Casting Spells)',
  ],
  examples: [
    "copy it for each other instant and sorcery spell you've cast before it this turn. you may choose new targets for the copies",
  ],
  rejects: [
    "copy it for each other instant and sorcery spell you've cast before it this turn",
    "copy it for each instant and sorcery spell you've cast this turn. you may choose new targets for the copies",
    "copy it for each other spell you've cast before it this turn. you may choose new targets for the copies",
    'copy it for each other instant and sorcery spell cast before it this turn. you may choose new targets for the copies',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.copy-spell-per-earlier-spell';
    const r = sequence(
      pattern(
        /copy it for each other instant and sorcery spell you(?:'|’)ve cast before it this turn/iu,
      ),
      quiet(
        pattern(
          /\. you may choose new targets for the copies(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const spell = makeNoun(id, span, 'triggerSubject', { raw: 'it' });
    const flag = { kind: 'flag', value: true, span, rule: id } as const;
    return {
      ok: true,
      value: [makeClause(id, 'copySpell', { spell, newTargets: flag, castBefore: flag }, span)],
      pos: r.pos,
    };
  },
});

// Read quietly: a copy line this rule does not read keeps the diagnostic of `effect.copy-spell`.
export const COPY_SPELL_TWICE_EFFECT_RULES = [
  EFFECT_COPY_SPELL_TWICE,
  EFFECT_COPY_SPELL_PER_EARLIER_SPELL,
].map(quietly);
