/**
 * Noun rule: the players who control a permanent of a kind.
 */
import { fail, literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, node } from '../registry';
import { BOUNDARY, permanentPhrase, withoutZone } from './phrases';

/**
 * `noun.each-player-who-controls`: "each player who controls a creature with power 4 or greater" (Shatter the Sky; CR 102.1, 109.4, 101.4): the players still in the game with at least
 * one battlefield permanent of the kind, each read as the controller in turn, in the order of CR 101.4. The kind is the one `noun.a-permanent` reads after "a" or "an" (a count of two or more
 * and "another" are not read: the engine's `PlayerSelector` `eachPlayerControlling` asks for one). Not read: another group ("each opponent who controls", "target player who controls"),
 * a kind that names a controller of its own ("a creature you control"). The kind may end in "named ~" (Bonder's Ornament; CR 201.2: a name is a characteristic): the permanents have the
 * name of the card the text is on, read as `namedSelf` and given the card's own name where the lowering knows it is the whole name.
 */
export const NOUN_EACH_PLAYER_WHO_CONTROLS = defineRule<IrNoun>({
  id: 'noun.each-player-who-controls',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 102.1 (Players)',
    'CR 109.4 (Objects and Players)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    'each player who controls a creature with power 4 or greater',
    'Each player who controls a creature with power 4 or greater',
    'each player who controls a legendary creature',
    'each player who controls a permanent named ~',
    'Each player who controls a creature named ~',
  ],
  rejects: [
    'each player who controls',
    'each player who controls a permanent named',
    'each player who controls a permanent named Bob',
    'each player who controls a permanent named ~s',
    'each player who controls permanents named ~',
    'each player who controls two permanents named ~',
    'each player who controls another permanent named ~',
    'each player who controls a permanent you control named ~',
    'each player who controls two creatures',
    'each player who controls another creature',
    'each opponent who controls a creature',
    'target player who controls a creature',
    'each player who controls a creature you control',
    'each players who controls a creature',
    'each player who control a creature',
  ],
  parse: node<IrNoun, IrNoun>(
    'noun.each-player-who-controls',
    map(
      sequence(
        literal('each player who controls '),
        satisfy(
          family<IrNoun>('noun', { only: ['noun.a-permanent'] }),
          (of) => !of.other && of.count === undefined && of.filter.controller === undefined,
        ),
        optional(
          map(pattern(new RegExp(` named ~${BOUNDARY}`, 'iu')), (m) => m[0]),
          undefined,
        ),
      ),
      ([, of, named]) =>
        named === undefined
          ? of
          : {
              ...of,
              filter: { ...of.filter, namedSelf: true as const, raw: `${of.filter.raw}${named}` },
            },
    ),
    (of) => ({
      kind: 'noun',
      det: 'eachPlayerControlling',
      filter: { raw: 'each player who controls' },
      upTo: false,
      plural: true,
      other: false,
      of,
    }),
  ),
});

/**
 * `noun.each-player-with-fewer-than-most`: "each player who controls fewer lands than the player who controls the most lands" (Scholarship Sponsor; CR 102.1, 109.4, 101.4): the players
 * still in the game with fewer permanents of the kind than the one with the most. The kind is a plural phrase of permanents that names no controller, said twice alike. Not read: "more", a
 * different kind in the second half, "each opponent who", a kind with a controller of its own.
 */
export const NOUN_EACH_PLAYER_WITH_FEWER_THAN_MOST = defineRule<IrNoun>({
  id: 'noun.each-player-with-fewer-than-most',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 102.1 (Players)',
    'CR 109.4 (Objects and Players)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    'each player who controls fewer lands than the player who controls the most lands',
    'Each player who controls fewer creatures than the player who controls the most creatures',
  ],
  rejects: [
    'each player who controls fewer lands than the player who controls the most',
    'each player who controls more lands than the player who controls the most lands',
    'each player who controls fewer lands than the player who controls the most creatures',
    'each opponent who controls fewer lands than the player who controls the most lands',
    'each player who controls fewer lands you control than the player who controls the most lands',
  ],
  parse: node<IrNoun, IrNoun>(
    'noun.each-player-with-fewer-than-most',
    (ctx, pos) => {
      const head = sequence(
        literal('each player who controls fewer '),
        permanentPhrase(true, 'all'),
        literal(' than the player who controls the most '),
        permanentPhrase(true, 'all'),
        pattern(new RegExp(`(?:)${BOUNDARY}`, 'u')),
      )(ctx, pos);
      if (!head.ok) return head;
      const [, first, , second] = head.value;
      const a = withoutZone(first);
      const b = withoutZone(second);
      if (a.controller !== undefined || b.controller !== undefined) return fail(ctx, pos);
      if (JSON.stringify({ ...a, raw: '' }) !== JSON.stringify({ ...b, raw: '' })) {
        return fail(ctx, pos);
      }
      const of: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter: a,
        upTo: false,
        plural: true,
        other: false,
        span: { start: pos, end: head.pos },
        rule: 'noun.each-player-with-fewer-than-most',
      };
      return { ok: true, value: of, pos: head.pos };
    },
    (of) => ({
      kind: 'noun',
      det: 'eachPlayerWithFewerThanMost',
      filter: { raw: 'each player who controls fewer' },
      upTo: false,
      plural: true,
      other: false,
      of,
    }),
  ),
});

/**
 * `noun.each-player-with-most`: "each player who controls the most lands" (Tectonic Hellion; CR 102.1, 109.4, 101.4): the players still in the game with as many permanents of the kind
 * as the one with the most, a tie included (all equal: everyone). The kind is a plural phrase of permanents that names no controller. Only lands and creatures have a count the engine
 * compares (its `PlayerStat`). Not read: "the player who controls the most" (one player), "or is tied", "each opponent who", "fewer", a kind with a controller of its own.
 */
export const NOUN_EACH_PLAYER_WITH_MOST = defineRule<IrNoun>({
  id: 'noun.each-player-with-most',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 102.1 (Players)',
    'CR 109.4 (Objects and Players)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    'each player who controls the most lands',
    'Each player who controls the most creatures',
  ],
  rejects: [
    'the player who controls the most lands',
    'each player who controls the most lands or is tied',
    'each player who controls the most',
    'each player who controls the most land',
    'each player who controls the most lands you control',
    'each opponent who controls the most lands',
    'each player who controls fewer lands than the player who controls the most lands',
    'each player who controls the least lands',
  ],
  parse: node<IrNoun, IrNoun>(
    'noun.each-player-with-most',
    (ctx, pos) => {
      const head = sequence(
        literal('each player who controls the most '),
        permanentPhrase(true, 'all'),
        pattern(new RegExp(`(?:)${BOUNDARY}`, 'u')),
      )(ctx, pos);
      if (!head.ok) return head;
      const kind = withoutZone(head.value[1]);
      if (kind.controller !== undefined) return fail(ctx, pos);
      const of: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter: kind,
        upTo: false,
        plural: true,
        other: false,
        span: { start: pos, end: head.pos },
        rule: 'noun.each-player-with-most',
      };
      return { ok: true, value: of, pos: head.pos };
    },
    (of) => ({
      kind: 'noun',
      det: 'eachPlayerWithMost',
      filter: { raw: 'each player who controls the most' },
      upTo: false,
      plural: true,
      other: false,
      of,
    }),
  ),
});

export const PLAYERS_WHO_CONTROL_NOUN_RULES = [
  NOUN_EACH_PLAYER_WHO_CONTROLS,
  NOUN_EACH_PLAYER_WITH_FEWER_THAN_MOST,
  NOUN_EACH_PLAYER_WITH_MOST,
];
