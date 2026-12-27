/**
 * Noun rules of stage P35 (D-176): "that creature", the object an earlier sentence (or, in a spell, an earlier line) named. Stage P37 (D-180):
 * "target player or planeswalker" and "each creature that player controls".
 */
import { choice, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node, spanned } from '../registry';
import { CREATURE_TYPES } from './creature-types';
import { BOUNDARY, permanentPhrase } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

/**
 * `noun.that-object`: "that creature", "that permanent", "that land", "that artifact", "that enchantment" (CR 608.2c, 109.1): the one object
 * an earlier instruction named. Like every pronoun it says nothing about the object: the binding pass makes it the most recent singular noun
 * of that kind, a target of the line before in a spell, and a text with none is an unbound reference. "That card", "that player" and "that
 * creature's controller" are other nouns.
 */
export const NOUN_THAT_OBJECT = defineRule<IrNoun>({
  id: 'noun.that-object',
  family: 'noun',
  leading: ['that'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 109.1 (Objects)'],
  examples: [
    'that creature',
    'That creature',
    'that permanent',
    'that land',
    'that artifact',
    'that planeswalker',
    // Captain America, Team Leader (CR 205.3m): the creature the trigger is about, said by its creature type.
    'that Hero',
    'that Elf',
    // Hammer of Nazahn (CR 205.3g): the Equipment the trigger is about.
    'that Equipment',
  ],
  rejects: [
    'that',
    'that Heroes',
    'that Equipments',
    'that Banana',
    'that hero',
    'that creatures',
    'that card',
    'that creature card',
    'that player',
    "that creature's controller",
    'those creatures',
    'that spell',
    'that creature or that land',
    'that token',
    'that tokens',
    "that token's controller",
  ],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.that-object',
    choice(
      pattern(
        new RegExp(
          `that (?:creature|permanent|land|artifact|enchantment|planeswalker|Equipment)${BOUNDARY}(?!['’])`,
          'iu',
        ),
      ),
      // A creature type of CR 205.3m written with its capital: "that Hero".
      satisfy(pattern(new RegExp(`[Tt]hat ([\\p{Lu}][\\p{L}'’-]*)${BOUNDARY}(?!['’])`, 'u')), (m) =>
        CREATURE_TYPES.has(m[1] ?? ''),
      ),
    ),
    (m): Bare => ({
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: m[0] },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

/**
 * `noun.player-or-planeswalker`: "target player or planeswalker", "target opponent or planeswalker" (CR 115.1, 306.1, 120.2: damage may go to a
 * player or a planeswalker): read as a target player (the engine's `player` target, `any` or `opponent`), with the words "or planeswalker" kept in
 * the filter (`orPlaneswalker`), which the engine's target `playerOrObject` reads (stage P47, D-200: a player or a planeswalker, the planeswalker being
 * a real permanent now). Only the recipient of damage names it (`DAMAGE_RECIPIENTS`).
 */
export const NOUN_PLAYER_OR_PLANESWALKER = defineRule<IrNoun>({
  id: 'noun.player-or-planeswalker',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 115.1 (Targets)', 'CR 306.1 (Planeswalkers)', 'CR 120.2 (Damage)'],
  examples: ['target player or planeswalker', 'target opponent or planeswalker'],
  rejects: [
    'target player',
    'target creature or planeswalker',
    'target player or planeswalkers',
    'target players or planeswalker',
    'target player or planeswalker or',
    'target opponent or creature',
    'any target',
    'target player and planeswalker',
  ],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.player-or-planeswalker',
    pattern(new RegExp(`target (player|opponent) or planeswalker${BOUNDARY}`, 'iu')),
    (m): Bare => ({
      kind: 'noun',
      det: 'target',
      filter: {
        player: (m[1] ?? '').toLowerCase() === 'opponent' ? 'opponent' : 'any',
        orPlaneswalker: true,
        raw: m[0],
      },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

/**
 * `noun.opponent-or-their-creature-or-planeswalker`: "target opponent, creature an opponent controls, or planeswalker an opponent controls" (All Will Be One; CR 115.1, 120.2): one target,
 * an opponent or a creature or planeswalker of an opponent: the engine's `playerOrObject`. Only the recipient of damage names it. Not read: another list or order.
 */
export const NOUN_OPPONENT_OR_THEIR_PERMANENT = defineRule<IrNoun>({
  id: 'noun.opponent-or-their-creature-or-planeswalker',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 115.1 (Targets)', 'CR 306.1 (Planeswalkers)', 'CR 120.2 (Damage)'],
  examples: [
    'target opponent, creature an opponent controls, or planeswalker an opponent controls',
  ],
  rejects: [
    'target opponent',
    'target player, creature an opponent controls, or planeswalker an opponent controls',
    'target opponent, creature, or planeswalker',
    'target opponent, creature an opponent controls, or planeswalker',
    'target opponent, creature you control, or planeswalker you control',
  ],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.opponent-or-their-creature-or-planeswalker',
    pattern(
      new RegExp(
        `target opponent, creature an opponent controls, or planeswalker an opponent controls${BOUNDARY}`,
        'iu',
      ),
    ),
    (m): Bare => ({
      kind: 'noun',
      det: 'target',
      filter: { player: 'opponent', orTheirCreatureOrPlaneswalker: true, raw: m[0] },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

/**
 * `noun.permanent-or-opponent`: "target permanent or opponent", "up to one target permanent or opponent", "target permanent or player" (Mutated Cultist, issue 115, Skyship Plunderer, issue 171; CR 115.1, 115.4: a target may be a permanent
 * or a player): read as a target opponent with the words "permanent or" kept in the filter (`orPermanent`), which the engine's target `playerOrObject` reads with an empty object
 * filter (any permanent); "player" takes any player. Not read: a kind of permanent ("target creature or opponent"), a plural, more than one.
 */
export const NOUN_PERMANENT_OR_OPPONENT = defineRule<IrNoun>({
  id: 'noun.permanent-or-opponent',
  family: 'noun',
  leading: ['target', 'up'],
  cites: ['CR 115.1 (Targets)', 'CR 115.4 (Targets)'],
  examples: [
    'target permanent or opponent',
    'up to one target permanent or opponent',
    'target permanent or player',
  ],
  rejects: [
    'target permanent',
    'target permanent or players',
    'target creature or opponent',
    'target permanents or opponents',
    'up to two target permanents or opponents',
    'target permanent or opponent or',
    'target permanent and opponent',
  ],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.permanent-or-opponent',
    pattern(
      new RegExp(`(up to one )?target permanent or (opponent|player)(?! or)${BOUNDARY}`, 'iu'),
    ),
    (m): Bare => ({
      kind: 'noun',
      det: 'target',
      filter: {
        player: (m[2] ?? '').toLowerCase() === 'player' ? 'any' : 'opponent',
        orPermanent: true,
        raw: m[0],
      },
      upTo: m[1] !== undefined,
      plural: false,
      other: false,
    }),
  ),
});

/**
 * `noun.each-permanent-of-player`: "each creature that player controls", "each creature that player or that planeswalker's controller controls"
 * (CR 109.4, 110.1, 608.2c): every permanent of the kind that a player the text named controls, the player being "that player" (the binding pass
 * makes it the target an earlier noun of the text named: the engine's `controlledBy`). "Or that planeswalker's controller" says the same of the
 * player when the target was a planeswalker, which the player-or-planeswalker target only ever is as a player (`noun.player-or-planeswalker`).
 * Read as one noun with the kind of permanent; "each other" and a controller the words name ("an opponent controls") are other nouns.
 */
export const NOUN_EACH_PERMANENT_OF_PLAYER = defineRule<IrNoun>({
  id: 'noun.each-permanent-of-player',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 109.4 (Objects)',
    'CR 110.1 (Permanents)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'each creature that player controls',
    "each creature that player or that planeswalker's controller controls",
    'each creature that player or that planeswalker’s controller controls',
    'each artifact that player controls',
    'each nonland permanent that player controls',
  ],
  rejects: [
    'each creature',
    'each creature you control',
    'each creature that opponent controls',
    'each creature that players control',
    'each creature that player controls or',
    "each creature that planeswalker's controller controls",
    'each other creature that player controls',
    'all creatures that player controls',
    'each creature that player',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('each '),
      permanentPhrase(false, 'all'),
      spanned(
        pattern(
          new RegExp(
            ` that player(?: or that planeswalker['’]s controller)? controls${BOUNDARY}`,
            'iu',
          ),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, filter, suffix] = r.value;
    // The player is named by "that player" (the first words of the suffix, after the space).
    const start = suffix.span.start + 1;
    const player: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that player' },
      upTo: false,
      plural: false,
      other: false,
      span: { start, end: start + 'that player'.length },
      rule: 'noun.each-permanent-of-player',
    };
    // A permanent phrase that already says who controls it ("each creature you control that player controls") is not this phrase.
    if (filter.controller !== undefined)
      return { ok: false, pos, expected: ['no controller'] } as never;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        ...filter,
        controller: {
          noun: player,
          // "that player or that planeswalker's controller controls" (stage P47, D-200): the controller of a planeswalker target too.
          ...(/ or that planeswalker/i.test(suffix.value[0])
            ? { orPlaneswalkerController: true as const }
            : {}),
        },
        raw: ctx.text.slice(pos, r.pos),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.each-permanent-of-player',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const KORVOLD_NOUN_RULES = [NOUN_THAT_OBJECT];
/** Before `noun.player` and `noun.each-permanent`, whose phrases are the first words of these. */
export const KORVOLD_EARLY_NOUN_RULES = [
  NOUN_PLAYER_OR_PLANESWALKER,
  NOUN_OPPONENT_OR_THEIR_PERMANENT,
  NOUN_PERMANENT_OR_OPPONENT,
  NOUN_EACH_PERMANENT_OF_PLAYER,
];
