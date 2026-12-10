/**
 * Noun rule of Echoing Return (CR 201.2, 400.3, 608.2c): `noun.target-card-and-same-name`.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import {
  BOUNDARY,
  CARD_TYPES,
  NO_PARTS,
  PERMANENT_TYPES,
  permanentPhrase,
  toFilter,
  typeWords,
} from './phrases';

const ID = 'noun.target-card-and-same-name';

/**
 * `noun.target-card-and-same-name`: "target creature card and all other cards with the same name as that card from your graveyard" (CR 201.2: the name of a card; CR 608.2c: the
 * effect works out which cards have it as it resolves). The target is one card of your graveyard (a noun of its own, numbered with the other targets of the text: the binding pass
 * walks the `sameNameAsNoun` of the filter); the objects are every card of your graveyard with its name, itself included (the engine's `sameNameAs` of that target, read where an
 * effect's `each` selector is read). Not read: another graveyard than yours, a count, "up to", a target that is not a card of one card type, "the same name as" something else
 * than "that card", "other cards" with no "all", "a card".
 */
export const NOUN_TARGET_CARD_AND_SAME_NAME = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 201.2 (Name)',
    'CR 115.1 (Targets)',
    'CR 400.3 (General)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'target creature card and all other cards with the same name as that card from your graveyard',
    'target artifact card and all other cards with the same name as that card from your graveyard',
  ],
  rejects: [
    'target creature card and all other cards with the same name as that card from a graveyard',
    'target creature card and all other cards with the same name as that card',
    'target creature card and all cards with the same name as that card from your graveyard',
    'target creature card and all other cards with the same name as that creature from your graveyard',
    'target creature card and all other cards with the same name as target creature card from your graveyard',
    'two target creature cards and all other cards with the same name as that card from your graveyard',
    'target card and all other cards with the same name as that card from your graveyard',
    'target creature and all other cards with the same name as that card from your graveyard',
    'target creature card and other cards with the same name as that card from your graveyard',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('target '),
      typeWords(CARD_TYPES, false),
      pattern(
        / card and all other cards with the same name as that card from your graveyard(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, types] = r.value;
    if (types.length === 0) return fail(ctx, pos);
    const raw = ctx.text.slice(pos, r.pos);
    const targetFilter: IrFilter = {
      ...toFilter('graveyard', { ...NO_PARTS, types, controller: 'you' }, raw),
      card: true,
    };
    const target: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: targetFilter,
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    const everyCard: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        ...toFilter('graveyard', { ...NO_PARTS, controller: 'you' }, raw),
        card: true,
        sameNameAsNoun: target,
      },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return { ok: true, value: everyCard, pos: r.pos };
  },
});

const TOKENS_ID = 'noun.target-permanent-and-same-name-tokens';

/**
 * `noun.target-permanent-and-same-name-tokens`: "target nonland permanent an opponent controls and all tokens that player controls with the same name as that permanent" (CR 201.2: the
 * name; CR 111.1: a token; CR 608.2c: the effect works out which tokens have the name as it resolves). The target is a permanent of a noun of its own (numbered with the other
 * targets of the text); the objects are that permanent and every token its controller controls that has its name (the engine's `each` with `sameNameAs`, `controlledBy` the controller of
 * that target and `plus` the target). The target must be said to be controlled by an opponent. Not read: "that player" for a player target, a count, "up to", "another", a target
 * that is not a battlefield permanent, "all other tokens", "that creature" for the name, tokens of a player the target does not name.
 */
export const NOUN_TARGET_PERMANENT_AND_SAME_NAME_TOKENS = defineRule<IrNoun>({
  id: TOKENS_ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 201.2 (Name)',
    'CR 111.1 (Tokens)',
    'CR 115.1 (Targets)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'target nonland permanent an opponent controls and all tokens that player controls with the same name as that permanent',
    'target creature an opponent controls and all tokens that player controls with the same name as that creature',
  ],
  rejects: [
    'target nonland permanent an opponent controls and all tokens that player controls',
    'target nonland permanent an opponent controls and all other tokens that player controls with the same name as that permanent',
    'target nonland permanent an opponent controls and all tokens you control with the same name as that permanent',
    'target nonland permanent you control and all tokens that player controls with the same name as that permanent',
    'target nonland permanent and all tokens that player controls with the same name as that permanent',
    'target nonland permanent an opponent controls and all tokens that player controls with the same name as target permanent',
    'two target nonland permanents an opponent controls and all tokens that player controls with the same name as that permanent',
    'target nonland permanent an opponent controls and tokens that player controls with the same name as that permanent',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('target '),
      permanentPhrase(false),
      pattern(
        / and all tokens that player controls with the same name as that (?:permanent|creature|artifact|enchantment)(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, targetFilter, tail] = r.value;
    // Only a target an opponent controls: "that player" is its controller, and the spell is not about the caster's own permanents.
    if (targetFilter.controller !== 'opponent') return fail(ctx, pos);
    const noun = (tail[0] ?? '').toLowerCase().split(' as that ')[1] ?? '';
    if (noun !== 'permanent' && !(targetFilter.types ?? []).includes(noun)) return fail(ctx, pos);
    const raw = ctx.text.slice(pos, r.pos);
    const target: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: targetFilter,
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: TOKENS_ID,
    };
    const set: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        ...toFilter('battlefield', { ...NO_PARTS, token: true }, raw),
        sameNameAsNoun: target,
        withNamedTarget: true,
        controllerOfNamed: true,
      },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: TOKENS_ID,
    };
    return { ok: true, value: set, pos: r.pos };
  },
});

const NAMESAKES_ID = 'noun.target-permanent-and-same-name-others';

/**
 * `noun.target-permanent-and-same-name-others`: "target creature and all other creatures with the same name as that creature" (Sever the Bloodline; CR 201.2: the name, and 201.2a: an
 * object with no name has the same name as nothing, so a face-down target brings no one with it; CR 608.2c: the effect works out which permanents have the name as it resolves). The
 * target is a permanent of one card type (or "permanent") of a noun of its own, numbered with the other targets of the text; the objects are that permanent and every other permanent
 * of that type on the battlefield, whoever controls it, that has its name (the engine's `each` with `sameNameAs` and `plus` the target). Not read: a target with a restriction
 * ("an opponent controls", "nonland"), a count, "up to", "all" without "other", another type for the others than the target's, "the same name as" something else than "that" and the
 * type word, a graveyard.
 */
export const NOUN_TARGET_PERMANENT_AND_SAME_NAME_OTHERS = defineRule<IrNoun>({
  id: NAMESAKES_ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 201.2 (Name)', 'CR 115.1 (Targets)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'target creature and all other creatures with the same name as that creature',
    'target artifact and all other artifacts with the same name as that artifact',
    'target permanent and all other permanents with the same name as that permanent',
  ],
  rejects: [
    'target creature and all other creatures',
    'target creature and all creatures with the same name as that creature',
    'target creature and other creatures with the same name as that creature',
    'target creature and all other artifacts with the same name as that creature',
    'target creature and all other creatures with the same name as that artifact',
    'target creature and all other creatures with the same name as target creature',
    'target creature an opponent controls and all other creatures with the same name as that creature',
    'target nonland permanent and all other permanents with the same name as that permanent',
    'two target creatures and all other creatures with the same name as that creature',
    'target creature card and all other creature cards with the same name as that card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('target '),
      pattern(
        new RegExp(
          `(${PERMANENT_TYPES}|permanent) and all other (\\1)s with the same name as that (\\1)${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value[1][1] ?? '').toLowerCase();
    if (word === '') return fail(ctx, pos);
    const raw = ctx.text.slice(pos, r.pos);
    const types = word === 'permanent' ? [] : [word];
    const target: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: toFilter('battlefield', { ...NO_PARTS, types }, raw),
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: NAMESAKES_ID,
    };
    const set: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        ...toFilter('battlefield', { ...NO_PARTS, types }, raw),
        sameNameAsNoun: target,
        withNamedTarget: true,
      },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: NAMESAKES_ID,
    };
    return { ok: true, value: set, pos: r.pos };
  },
});

const CONTROLLER_NAMESAKES_ID = 'noun.target-permanent-and-same-name-others-of-controller';

/**
 * `noun.target-permanent-and-same-name-others-of-controller`: "target creature and all other creatures its controller controls with the same name as that creature" (Declaration in Stone;
 * CR 201.2: the name, and 201.2a: an object with no name has the same name as nothing; CR 608.2c: the effect works out which permanents have the name as it resolves). The target is a
 * permanent of one card type (or "permanent") of a noun of its own, numbered with the other targets of the text; the objects are that permanent and every other permanent of that type
 * its controller controls that has its name (the engine's `each` with `sameNameAs`, `controlledBy` the controller of the target and `plus` the target). Not read: a target with a restriction,
 * a count, "up to", "all" without "other", another type for the others than the target's, "that player" or "you" for the controller, "the same name as" something else than "that" and
 * the type word.
 */
export const NOUN_TARGET_PERMANENT_AND_SAME_NAME_OTHERS_OF_CONTROLLER = defineRule<IrNoun>({
  id: CONTROLLER_NAMESAKES_ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 201.2 (Name)', 'CR 115.1 (Targets)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'target creature and all other creatures its controller controls with the same name as that creature',
    'target artifact and all other artifacts its controller controls with the same name as that artifact',
  ],
  rejects: [
    'target creature and all other creatures its controller controls',
    'target creature and all creatures its controller controls with the same name as that creature',
    'target creature and other creatures its controller controls with the same name as that creature',
    'target creature and all other artifacts its controller controls with the same name as that creature',
    'target creature and all other creatures its controller controls with the same name as target creature',
    'target creature and all other creatures that player controls with the same name as that creature',
    'target creature and all other creatures you control with the same name as that creature',
    'target creature an opponent controls and all other creatures its controller controls with the same name as that creature',
    'two target creatures and all other creatures its controller controls with the same name as that creature',
    'target creature and all other creatures with the same name as that creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('target '),
      pattern(
        new RegExp(
          `(${PERMANENT_TYPES}|permanent) and all other (\\1)s its controller controls with the same name as that (\\1)${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value[1][1] ?? '').toLowerCase();
    if (word === '') return fail(ctx, pos);
    const raw = ctx.text.slice(pos, r.pos);
    const types = word === 'permanent' ? [] : [word];
    const target: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: toFilter('battlefield', { ...NO_PARTS, types }, raw),
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: CONTROLLER_NAMESAKES_ID,
    };
    const set: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        ...toFilter('battlefield', { ...NO_PARTS, types }, raw),
        sameNameAsNoun: target,
        withNamedTarget: true,
        controllerOfNamed: true,
      },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: CONTROLLER_NAMESAKES_ID,
    };
    return { ok: true, value: set, pos: r.pos };
  },
});

const PERMANENTS_ID = 'noun.target-permanent-and-same-name-permanents';

/**
 * `noun.target-permanent-and-same-name-permanents`: "target nonland permanent and all other permanents with the same name as that permanent" (CR 201.2: the name, and a face-down permanent
 * has none, CR 708.2a; CR 608.2c: the effect works out which permanents have the name as it resolves). The target is a permanent of a noun of its own (numbered with the other targets of
 * the text); the objects are that permanent and every permanent, whoever controls it, that has its name (the engine's `each` with `sameNameAs` and `plus` the target). Not read: a count, "up
 * to", "another", a target that is not a battlefield permanent, "all permanents" with no "other", a name taken from anything but "that permanent".
 */
export const NOUN_TARGET_PERMANENT_AND_SAME_NAME_PERMANENTS = defineRule<IrNoun>({
  id: PERMANENTS_ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 201.2 (Name)',
    'CR 115.1 (Targets)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 708.2a (Face-Down Spells and Permanents)',
  ],
  examples: [
    'target nonland permanent and all other permanents with the same name as that permanent',
  ],
  rejects: [
    'target nonland permanent and all permanents with the same name as that permanent',
    'target nonland permanent and all other permanents with the same name',
    'target nonland permanent and all other permanents with the same name as target permanent',
    'target nonland permanent and all other tokens with the same name as that permanent',
    'two target nonland permanents and all other permanents with the same name as that permanent',
    'target nonland permanent and other permanents with the same name as that permanent',
    'target nonland permanent an opponent controls and all other permanents with the same name as that permanent',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('target '),
      permanentPhrase(false),
      pattern(/ and all other permanents with the same name as that permanent(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, targetFilter] = r.value;
    // The permanents with the name are everyone's: a target limited to one player's would read as a limit on the set.
    if (targetFilter.controller !== undefined) return fail(ctx, pos);
    // "target permanent and all other permanents ..." with no restriction is the rule above's.
    if (/^target permanent and /iu.test(ctx.text.slice(pos))) return fail(ctx, pos);
    const raw = ctx.text.slice(pos, r.pos);
    const target: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: targetFilter,
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: PERMANENTS_ID,
    };
    const set: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        ...toFilter('battlefield', NO_PARTS, raw),
        sameNameAsNoun: target,
        withNamedTarget: true,
      },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: PERMANENTS_ID,
    };
    return { ok: true, value: set, pos: r.pos };
  },
});

export const SAME_NAME_NOUN_RULES = [NOUN_TARGET_CARD_AND_SAME_NAME];

/** Read before `noun.target-permanent`, whose phrase would stop at "an opponent controls". */
export const SAME_NAME_TOKENS_NOUN_RULES = [
  NOUN_TARGET_PERMANENT_AND_SAME_NAME_TOKENS,
  NOUN_TARGET_PERMANENT_AND_SAME_NAME_OTHERS,
  NOUN_TARGET_PERMANENT_AND_SAME_NAME_OTHERS_OF_CONTROLLER,
  NOUN_TARGET_PERMANENT_AND_SAME_NAME_PERMANENTS,
];
