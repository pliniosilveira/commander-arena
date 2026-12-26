/**
 * Replacement rules of the Masters of Evil deck (issues 1282-1290), group "masters".
 */
import { pattern } from '../../combinators';
import type {
  IrAbility,
  IrClause,
  IrFlag,
  IrKeywordList,
  IrNoun,
  IrTypeList,
} from '../../ir/types';
import { defineRule } from '../registry';
import { replacement } from './shared';

const HOST_ID = 'replacement.enchanted-deals-double-combat';

/**
 * `replacement.enchanted-deals-double-combat`: "If enchanted creature would deal combat damage to a permanent or player, it deals double that damage instead." (The Sound of Drums;
 * CR 614.1a, 120.2a, 303.4): the engine's `damageDouble` of the combat damage of the creature the Aura is attached to. Not read: another creature, noncombat damage, another
 * recipient or another factor.
 */
export const REPLACEMENT_ENCHANTED_DEALS_DOUBLE = defineRule<IrAbility>({
  id: HOST_ID,
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 120.2a (Damage)', 'CR 303.4 (Auras)'],
  examples: [
    'If enchanted creature would deal combat damage to a permanent or player, it deals double that damage instead.',
  ],
  rejects: [
    'If enchanted creature would deal damage to a permanent or player, it deals double that damage instead.',
    'If enchanted creature would deal combat damage to a player, it deals double that damage instead.',
    'If enchanted creature would deal combat damage to a permanent or player, it deals triple that damage instead.',
    'If equipped creature would deal combat damage to a permanent or player, it deals double that damage instead.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /if enchanted creature would deal combat damage to a permanent or player, it deals double that damage instead\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const sources: IrNoun = {
      kind: 'noun',
      det: 'enchanted',
      filter: { raw: 'enchanted creature', types: ['creature'] },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: HOST_ID,
    };
    const flag: IrFlag = { kind: 'flag', value: true, span, rule: HOST_ID };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageDouble',
      args: { sources, enchantedHost: flag },
      optional: false,
      span,
      rule: HOST_ID,
    };
    return { ok: true, value: replacement(HOST_ID, span, event), pos: r.pos };
  },
});

const AUTON_ID = 'replacement.enters-as-copy-artifact-myriad';

/**
 * `replacement.enters-as-copy-artifact-myriad`: "You may have ~ enter as a copy of any creature on the battlefield, except it isn't legendary, is an artifact in addition to its other
 * types, and has myriad." (Auton Soldier; CR 614.12, 707.2, 707.9a, 707.9b, 205.4a, 702.116a): the engine's `entersAsCopy` with `notLegendary`, the card type artifact added and the
 * keyword myriad gained, all part of the copiable values. Not read: another quality, a kind of permanent other than a creature, a controller, a duration.
 */
export const REPLACEMENT_ENTERS_AS_COPY_ARTIFACT_MYRIAD = defineRule<IrAbility>({
  id: AUTON_ID,
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.4a (Supertypes)',
    'CR 702.116a (Myriad)',
  ],
  examples: [
    "You may have ~ enter as a copy of any creature on the battlefield, except it isn't legendary, is an artifact in addition to its other types, and has myriad.",
  ],
  rejects: [
    "You may have ~ enter as a copy of any creature on the battlefield, except it isn't legendary and has myriad.",
    "You may have ~ enter as a copy of any creature you control, except it isn't legendary, is an artifact in addition to its other types, and has myriad.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it isn't legendary, is an artifact in addition to its other types, and has haste.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may have ~ enter as a copy of any creature on the battlefield, except it isn['’]t legendary, is an artifact in addition to its other types, and has myriad\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { raw: 'creature', types: ['creature'] },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: AUTON_ID,
    };
    const flag = (value: boolean): IrFlag => ({ kind: 'flag', value, span, rule: AUTON_ID });
    const addTypes: IrTypeList = {
      kind: 'typeList',
      subtypes: [],
      cardTypes: ['artifact'],
      additive: true,
      span,
      rule: AUTON_ID,
    };
    const gains: IrKeywordList = {
      kind: 'keywordList',
      names: ['myriad'],
      span,
      rule: AUTON_ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: { what, duration: flag(false), notLegendary: flag(true), addTypes, gains },
      optional: true,
      span,
      rule: AUTON_ID,
    };
    return { ok: true, value: replacement(AUTON_ID, span, event), pos: r.pos };
  },
});

const EXILED_ID = 'replacement.enters-as-copy-of-exiled-takeover';

/**
 * `replacement.enters-as-copy-of-exiled-takeover`: "You may have ~ enter as a copy of a creature card in exile with a takeover counter on it." (The Master, Formed Anew; CR 614.12,
 * 707.2, 406.1, 122.1): the engine's `entersAsCopy` with `fromExile` and `hasCounter`, any owner's card. Not read: another counter, a controller, a duration, an exception.
 */
export const REPLACEMENT_ENTERS_AS_COPY_OF_EXILED = defineRule<IrAbility>({
  id: EXILED_ID,
  family: 'replacement',
  leading: ['you'],
  cites: ['CR 614.12 (Replacement Effects)', 'CR 707.2 (Copying Objects)', 'CR 406.1 (Exile)'],
  examples: [
    'You may have ~ enter as a copy of a creature card in exile with a takeover counter on it.',
  ],
  rejects: [
    'You may have ~ enter as a copy of a creature card in exile.',
    'You may have ~ enter as a copy of a creature card in exile with a void counter on it.',
    'You may have ~ enter as a copy of a creature card in a graveyard with a takeover counter on it.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may have ~ enter as a copy of a creature card in exile with a takeover counter on it\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { raw: 'creature', types: ['creature'], zone: 'exile', hasCounter: 'takeover' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: EXILED_ID,
    };
    const flag = (value: boolean): IrFlag => ({ kind: 'flag', value, span, rule: EXILED_ID });
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: { what, duration: flag(false), fromExile: flag(true) },
      optional: true,
      span,
      rule: EXILED_ID,
    };
    return { ok: true, value: replacement(EXILED_ID, span, event), pos: r.pos };
  },
});

export const TEN_MASTERS_REPLACEMENT_RULES = [
  REPLACEMENT_ENCHANTED_DEALS_DOUBLE,
  REPLACEMENT_ENTERS_AS_COPY_ARTIFACT_MYRIAD,
  REPLACEMENT_ENTERS_AS_COPY_OF_EXILED,
];
