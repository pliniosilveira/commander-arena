/**
 * Noun rule of the Multiverse Reforged deck (issue 81, Fatehold Charm): a target that is a spell on the stack or a creature on the battlefield.
 */
import { literal, map } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { NO_PARTS, toFilter } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

const ID = 'noun.target-spell-or-creature';

/**
 * `noun.target-spell-or-creature`: "target spell or creature" (CR 115.1, 601.2c, 405.1: one target, a spell on the stack or a creature on the battlefield, chosen as the spell or
 * ability is put on the stack). The engine's `objectOrSpell` slot. Not read: another order, other types ("or permanent"), a plural, a kind of spell, "target creature or spell".
 */
export const NOUN_TARGET_SPELL_OR_CREATURE = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 115.1 (Targets)', 'CR 405.1 (Stack)', 'CR 601.2c (Casting Spells)'],
  examples: ['target spell or creature'],
  rejects: [
    'target creature or spell',
    'target spell or permanent',
    'target spells or creatures',
    'target creature spell or creature',
    'target spell',
    'target spell or creatures',
    'spell or creature',
  ],
  parse: node<string, IrNoun>(
    ID,
    map(literal('target spell or creature'), (raw) => raw),
    (raw): Bare => {
      const orSpell: IrFilter = { ...toFilter('stack', NO_PARTS, 'spell'), stackKind: 'spell' };
      return {
        kind: 'noun',
        det: 'target',
        filter: toFilter('battlefield', { ...NO_PARTS, types: ['creature'] }, raw),
        orSpell,
        upTo: false,
        plural: false,
        other: false,
      };
    },
  ),
});

const PERMANENT_ID = 'noun.target-spell-or-permanent';

/**
 * `noun.target-spell-or-permanent`: "target spell or permanent" (Eight-and-a-Half-Tails, CR 115.1, 601.2c, 405.1: one target, a spell on the stack or a permanent on the battlefield, chosen
 * as the ability is put on the stack). The engine's `objectOrSpell` slot with any permanent. Not read: another order, a type ("or creature"), a plural, a kind of spell, "target permanent or spell".
 */
export const NOUN_TARGET_SPELL_OR_PERMANENT = defineRule<IrNoun>({
  id: PERMANENT_ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 115.1 (Targets)', 'CR 405.1 (Stack)', 'CR 601.2c (Casting Spells)'],
  examples: ['target spell or permanent'],
  rejects: [
    'target permanent or spell',
    'target spells or permanents',
    'target spell or permanents',
    'target creature spell or permanent',
    'target spell',
    'spell or permanent',
  ],
  parse: node<string, IrNoun>(
    PERMANENT_ID,
    map(literal('target spell or permanent'), (raw) => raw),
    (raw): Bare => {
      const orSpell: IrFilter = { ...toFilter('stack', NO_PARTS, 'spell'), stackKind: 'spell' };
      return {
        kind: 'noun',
        det: 'target',
        filter: toFilter('battlefield', NO_PARTS, raw),
        orSpell,
        upTo: false,
        plural: false,
        other: false,
      };
    },
  ),
});

const NONLAND_ID = 'noun.target-spell-or-nonland-permanent';

/**
 * `noun.target-spell-or-nonland-permanent`: "target spell or nonland permanent" (Commit, CR 115.1, 601.2c, 405.1: one target, a spell on the stack or a nonland permanent on the battlefield,
 * chosen as the spell is put on the stack). The engine's `objectOrSpell` slot with a nonland permanent. Not read: another order, "permanent" alone, a land type, a plural, a kind of spell.
 */
export const NOUN_TARGET_SPELL_OR_NONLAND_PERMANENT = defineRule<IrNoun>({
  id: NONLAND_ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 115.1 (Targets)', 'CR 405.1 (Stack)', 'CR 601.2c (Casting Spells)'],
  examples: ['target spell or nonland permanent'],
  rejects: [
    'target nonland permanent or spell',
    'target spells or nonland permanents',
    'target spell or nonland permanents',
    'target creature spell or nonland permanent',
    'target spell or land permanent',
    'target spell',
    'spell or nonland permanent',
  ],
  parse: node<string, IrNoun>(
    NONLAND_ID,
    map(literal('target spell or nonland permanent'), (raw) => raw),
    (raw): Bare => {
      const orSpell: IrFilter = { ...toFilter('stack', NO_PARTS, 'spell'), stackKind: 'spell' };
      return {
        kind: 'noun',
        det: 'target',
        filter: toFilter('battlefield', { ...NO_PARTS, notTypes: ['land'] }, raw),
        orSpell,
        upTo: false,
        plural: false,
        other: false,
      };
    },
  ),
});

const OPPONENT_ID = 'noun.target-spell-or-nonland-permanent-opponent-controls';

/**
 * `noun.target-spell-or-nonland-permanent-opponent-controls`: "target spell or nonland permanent an opponent controls" (Sink into Stupor, CR 115.1, 601.2c, 405.1, 109.4: one target, a spell
 * on the stack or a nonland permanent on the battlefield, either controlled by an opponent; a spell is controlled by the player who cast it). The engine's `objectOrSpell` slot with the
 * opponent controller on both halves. Not read: another order, "permanent" alone, a land type, a plural, "you control", "target spell or nonland permanent" without the controller.
 */
export const NOUN_TARGET_SPELL_OR_NONLAND_PERMANENT_OPPONENT = defineRule<IrNoun>({
  id: OPPONENT_ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 405.1 (Stack)',
    'CR 601.2c (Casting Spells)',
    'CR 109.4 (Objects and Players)',
  ],
  examples: ['target spell or nonland permanent an opponent controls'],
  rejects: [
    'target nonland permanent or spell an opponent controls',
    'target spells or nonland permanents an opponent controls',
    'target spell or nonland permanent you control',
    'target spell or permanent an opponent controls',
    'target spell or nonland permanent an opponent owns',
    'spell or nonland permanent an opponent controls',
  ],
  parse: node<string, IrNoun>(
    OPPONENT_ID,
    map(literal('target spell or nonland permanent an opponent controls'), (raw) => raw),
    (raw): Bare => {
      const orSpell: IrFilter = {
        ...toFilter('stack', { ...NO_PARTS, controller: 'opponent' }, 'spell an opponent controls'),
        stackKind: 'spell',
      };
      return {
        kind: 'noun',
        det: 'target',
        filter: toFilter(
          'battlefield',
          { ...NO_PARTS, notTypes: ['land'], controller: 'opponent' },
          raw,
        ),
        orSpell,
        upTo: false,
        plural: false,
        other: false,
      };
    },
  ),
});

export const SPELL_OR_CREATURE_NOUN_RULES = [
  NOUN_TARGET_SPELL_OR_CREATURE,
  NOUN_TARGET_SPELL_OR_PERMANENT,
  NOUN_TARGET_SPELL_OR_NONLAND_PERMANENT,
  NOUN_TARGET_SPELL_OR_NONLAND_PERMANENT_OPPONENT,
];
