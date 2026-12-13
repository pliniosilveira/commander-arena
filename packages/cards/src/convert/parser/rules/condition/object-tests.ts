/**
 * Conditions about the object a trigger or an earlier instruction names (Mutant Menace deck): "that creature has a +1/+1 counter on it" (Marcus, Mutant Mayor) and "its power was different
 * from its base power" (Jason Bright, Glowing Prophet). Both are read as the `objectMatches` condition against a filter; the binding pass names the object.
 */
import { pattern } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.object-has-counter`: "that creature has a +1/+1 counter on it" (Marcus, Mutant Mayor; CR 122.1, 608.2c, 603.10a): the object the text names (the
 * creature a trigger is about, or an object an earlier instruction named, as it is or as it last was) has a counter, of the kind named or of any kind. Read as the `objectMatches`
 * condition against a filter with `hasCounter`. Not read: a number of counters ("two or more"), "no counters", the plural, a possessive, "it" (`condition.this-has-counter`), a permanent that is not "that creature".
 */
export const CONDITION_OBJECT_HAS_COUNTER = defineRule<IrCondition>({
  id: 'condition.object-has-counter',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'that creature has a +1/+1 counter on it',
    'that permanent has a stun counter on it',
    'That creature has a -1/-1 counter on it',
  ],
  rejects: [
    'it has a +1/+1 counter on it',
    'that creature has a counter',
    'that creature has two +1/+1 counters on it',
    'that creature has no counters on it',
    'that creatures have a +1/+1 counter on it',
    'the creature you control has a +1/+1 counter on it',
    'it has a +1/+1 counter on ~',
    'that creature has a +1/+1 counter on it and flying',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /(that (?:creature|permanent)) has an? (?:([+-]\d+\/[+-]\d+|[a-z]+) )?counter on it(?=[,.]|$)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const kind = r.value[2];
    // "a counter" has no kind; a lone word before "counter" is its kind ("a stun counter"), never "a creature counter".
    const counter: true | string = kind === undefined ? true : kind.toLowerCase();
    const lead = (r.value[1] ?? '').toLowerCase();
    const id = 'condition.object-has-counter';
    const noun: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: lead },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + lead.length },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'objectMatches',
          who: noun,
          filter: { hasCounter: counter, raw: ctx.text.slice(pos, r.pos) },
        },
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.its-power-differs-from-base`: "its power was different from its base power", "its power is different from its base power" (Jason Bright, Glowing Prophet; CR 208.4b,
 * 603.4, 603.10a, 113.7a): the power of the object the trigger is about, as it is or as it last was once it has left the battlefield, is not its base power, the power before counters and
 * the effects that only modify it. Read as the `objectMatches` condition against a filter with `powerDiffersFromBase`. Not read: another stat, "greater", "equal", a power that is not
 * its own ("that creature's power"), words after it.
 */
export const CONDITION_ITS_POWER_DIFFERS_FROM_BASE = defineRule<IrCondition>({
  id: 'condition.its-power-differs-from-base',
  family: 'condition',
  leading: ['its'],
  cites: [
    'CR 208.4b (Power/Toughness)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 113.7a (Abilities)',
  ],
  examples: [
    'its power was different from its base power',
    'its power is different from its base power',
    'Its power was different from its base power',
  ],
  rejects: [
    'its toughness was different from its base toughness',
    'its power was greater than its base power',
    'its power was different from its power',
    'its power was different from base power',
    'its power was different from its base power and',
    "that creature's power was different from its base power",
    'its power was not its base power',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /its power (?:was|is) different from its base power(?![\p{L}\p{N}])(?=[,.]|$)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'condition.its-power-differs-from-base';
    const noun: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 3 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'objectMatches',
          who: noun,
          filter: { powerDiffersFromBase: true, raw: ctx.text.slice(pos, r.pos) },
        },
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.its-modified`: "it's modified", "it is modified", "~ is modified" (Ian the Reckless; CR 700.9, 603.4, 113.7a): the permanent the ability is on has a counter, is equipped or is
 * enchanted by an Aura its controller controls. Read as the `objectMatches` condition against a filter with `modified`; the binding pass names the object, and the lowering reads it from the
 * permanent itself as it is, or as it last was once it has left the battlefield. Not read: a negative, another subject ("that creature is modified"), the plural, words after it.
 */
export const CONDITION_ITS_MODIFIED = defineRule<IrCondition>({
  id: 'condition.its-modified',
  family: 'condition',
  leading: ['~', 'it', 'it’s', "it's"],
  cites: ['CR 700.9 (General)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: ["it's modified", 'it’s modified', 'it is modified', '~ is modified'],
  rejects: [
    "it's not modified",
    "it's modified and tapped",
    'that creature is modified',
    "it's a modified creature",
    "they're modified",
    'it is unmodified',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/(~|it)(?: is|['’]s) modified(?![\p{L}\p{N}])(?=[,.]|$)/iu)(ctx, pos);
    if (!r.ok) return r;
    const id = 'condition.its-modified';
    const lead = (r.value[1] ?? '').toLowerCase();
    const noun: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: lead === '~' ? 'it' : lead },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + lead.length },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'objectMatches',
          who: noun,
          filter: { modified: true, raw: ctx.text.slice(pos, r.pos) },
        },
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.it-is-color`: "it's blue", "it's a red card"-less form (Pyroblast, CR 105.2, 608.2c): the object the instruction names (the target) has the color. Read as the `objectMatches`
 * condition against a filter with `colors`. Not read: several colors, "not", "colorless", "multicolored", an article, a noun after the color, "that".
 */
export const CONDITION_IT_IS_COLOR = defineRule<IrCondition>({
  id: 'condition.it-is-color',
  family: 'condition',
  leading: ['it’s', "it's", 'it'],
  cites: ['CR 105.2 (Colors)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ["it's blue", 'it’s red', 'it is black'],
  rejects: [
    "it's blue and red",
    "it's not blue",
    "it's a blue spell",
    "it's blue spell",
    "it's colorless",
    "that's blue",
    "it's bluer",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/it(?:['’]s| is) (white|blue|black|red|green)(?![\p{L}\p{N}])(?=[,.]|$)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const id = 'condition.it-is-color';
    const noun: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 2 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'objectMatches',
          who: noun,
          filter: { colors: [(r.value[1] ?? '').toLowerCase()], raw: ctx.text.slice(pos, r.pos) },
        },
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const OBJECT_TEST_CONDITION_RULES = [
  CONDITION_OBJECT_HAS_COUNTER,
  CONDITION_ITS_POWER_DIFFERS_FROM_BASE,
  CONDITION_ITS_MODIFIED,
  CONDITION_IT_IS_COLOR,
];
