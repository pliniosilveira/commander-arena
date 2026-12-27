/**
 * Static abilities that stop a player for what they did this turn or for the phase of the turn (Angelic Arbiter, Basandra, Battle Seraph), "your opponents can't search libraries"
 * (Stranglehold), and "~ has protection from the chosen color" (Voice of All).
 */
import { pattern } from '../../combinators';
import type { IrStatic, IrStaticEffect } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

type Subject = 'you' | 'each' | 'self';

/** A rule that reads exactly `words` (a whole line with its period) as one statement of `effect` about `subject`. */
const line = (
  id: string,
  leading: string,
  words: RegExp,
  subject: Subject,
  effect: IrStaticEffect,
  meta: {
    readonly cites: readonly string[];
    readonly examples: readonly string[];
    readonly rejects: readonly string[];
  },
) =>
  defineRule<IrStatic>({
    id,
    family: 'static',
    leading: [leading],
    cites: [...meta.cites],
    examples: [...meta.examples],
    rejects: [...meta.rejects],
    parse: (ctx, pos) => {
      const r = pattern(words)(ctx, pos);
      if (!r.ok) return r;
      const noun = subjectNoun(
        subject,
        subject === 'self' ? '~' : 'you',
        { start: pos, end: r.pos },
        id,
      );
      return { ok: true, value: staticOf(id, noun, [effect], pos, r.pos), pos: r.pos };
    },
  });

/**
 * `static.opponents-who-cast-cant-attack`: "Each opponent who cast a spell this turn can't attack with creatures." (Angelic Arbiter; CR 101.2, 508.1c): the engine's
 * `opponentsCantAttack`. Not read: another player, time or action, no period.
 */
export const STATIC_OPPONENTS_WHO_CAST_CANT_ATTACK = line(
  'static.opponents-who-cast-cant-attack',
  'each',
  /each opponent who cast a spell this turn can['’]t attack with creatures\./iu,
  'you',
  { kind: 'opponentsCantAttack', who: 'castSpellThisTurn' },
  {
    cites: ['CR 101.2 (The Magic Golden Rules)', 'CR 508.1 (Declare Attackers Step)'],
    examples: ["Each opponent who cast a spell this turn can't attack with creatures."],
    rejects: [
      "Each opponent who cast a spell this turn can't attack with creatures",
      "Each player who cast a spell this turn can't attack with creatures.",
      "Each opponent who cast a creature spell this turn can't attack with creatures.",
      "Each opponent who cast a spell last turn can't attack with creatures.",
      "Each opponent who cast a spell this turn can't attack you with creatures.",
      "Each opponent who cast a spell this turn can't block with creatures.",
    ],
  },
);

/**
 * `static.opponents-who-attacked-cant-cast`: "Each opponent who attacked with a creature this turn can't cast spells." (Angelic Arbiter; CR 101.2, 508.1, 601.2): the engine's
 * `opponentsCantCastSpells` of every spell with `casters: 'attackedThisTurn'`. Not read: another player, time or kind of spell, no period.
 */
export const STATIC_OPPONENTS_WHO_ATTACKED_CANT_CAST = line(
  'static.opponents-who-attacked-cant-cast',
  'each',
  /each opponent who attacked with a creature this turn can['’]t cast spells\./iu,
  'you',
  { kind: 'opponentsCantCastSpells', spells: { raw: 'spells' }, casters: 'attackedThisTurn' },
  {
    cites: [
      'CR 101.2 (The Magic Golden Rules)',
      'CR 508.1 (Declare Attackers Step)',
      'CR 601.2 (Casting Spells)',
    ],
    examples: ["Each opponent who attacked with a creature this turn can't cast spells."],
    rejects: [
      "Each opponent who attacked with a creature this turn can't cast spells",
      "Each player who attacked with a creature this turn can't cast spells.",
      "Each opponent who attacked with a creature this turn can't cast creature spells.",
      "Each opponent who attacked you with a creature this turn can't cast spells.",
      "Each opponent who attacked with a creature last turn can't cast spells.",
      "Each opponent who attacked with two or more creatures this turn can't cast spells.",
    ],
  },
);

/**
 * `static.players-cant-cast-during-combat`: "Players can't cast spells during combat." (Basandra, Battle Seraph; CR 101.2, 500.1, 506.1, 604.1): the engine's
 * `playersCantCastSpells` of every spell with `during: 'combat'`. Not read: another subject or time, a kind of spell, "or activate abilities", no period.
 */
export const STATIC_PLAYERS_CANT_CAST_DURING_COMBAT = line(
  'static.players-cant-cast-during-combat',
  'players',
  /players can['’]t cast spells during combat\./iu,
  'each',
  { kind: 'playersCantCastSpells', during: 'combat' },
  {
    cites: [
      'CR 101.2 (The Magic Golden Rules)',
      'CR 500.1 (Beginning of Turn)',
      'CR 506.1 (Combat Phase)',
      'CR 604.1 (Handling Static Abilities)',
    ],
    examples: ["Players can't cast spells during combat."],
    rejects: [
      "Players can't cast spells during combat",
      "Players can't cast creature spells during combat.",
      "Players can't cast spells during combat or activate abilities.",
      "Players can't cast spells during their turns.",
      "Players can't activate abilities during combat.",
      "Your opponents can't cast spells during combat.",
    ],
  },
);

/**
 * `static.opponents-cant-search`: "Your opponents can't search libraries." (Stranglehold; CR 101.2, 701.23, 604.1): the engine's `cantSearchLibraries` with `opponents`. Not read:
 * another player, a payment to ignore it, a duration, no period.
 */
export const STATIC_OPPONENTS_CANT_SEARCH = line(
  'static.opponents-cant-search',
  'your',
  /your opponents can['’]t search libraries\./iu,
  'you',
  { kind: 'cantSearchLibraries', opponents: true },
  {
    cites: ['CR 101.2 (The Magic Golden Rules)', 'CR 701.23 (Search)'],
    examples: ["Your opponents can't search libraries."],
    rejects: [
      "Your opponents can't search libraries",
      "Your opponents can't search their libraries.",
      "Your opponents can't search libraries until end of turn.",
      "Your opponents can't search libraries or draw cards.",
      "Each opponent can't search libraries.",
      "You can't search libraries.",
    ],
  },
);

/**
 * `static.opponents-cant-cause-own-search`: "Spells and abilities your opponents control can't cause their controller to search their library." (Ashiok, Dream Render; CR 101.2,
 * 701.23): the engine's `cantSearchLibraries` with `opponents` and `ownEffects`. A search of an opponent's own library by an effect that opponent controls finds nothing; a
 * search someone else's effect has them make is not stopped. Not read: every player, another zone, a payment, a duration.
 */
export const STATIC_OPPONENTS_CANT_CAUSE_OWN_SEARCH = line(
  'static.opponents-cant-cause-own-search',
  'spells',
  /spells and abilities your opponents control can['’]t cause their controller to search their library\./iu,
  'you',
  { kind: 'cantSearchLibraries', opponents: true, ownEffects: true },
  {
    cites: ['CR 101.2 (The Magic Golden Rules)', 'CR 701.23 (Search)'],
    examples: [
      "Spells and abilities your opponents control can't cause their controller to search their library.",
    ],
    rejects: [
      "Spells and abilities your opponents control can't cause their controller to search their library",
      "Spells and abilities can't cause their controller to search their library.",
      "Spells and abilities your opponents control can't cause you to search your library.",
      "Spells and abilities your opponents control can't cause their controller to draw cards.",
      "Spells your opponents control can't cause their controller to search their library.",
    ],
  },
);

/**
 * `static.self-protection-chosen-color`: "~ has protection from the chosen color." (Voice of All; CR 702.16a, 607.2d): the color is the one the permanent chose as it entered
 * ("As ~ enters, choose a color", its own replacement). Not read: another subject, a protection from a quality other than the chosen color, a duration or a condition.
 */
export const STATIC_SELF_PROTECTION_CHOSEN_COLOR = line(
  'static.self-protection-chosen-color',
  '~',
  /~ has protection from the chosen color\./iu,
  'self',
  { kind: 'grantProtection', chosenColor: true },
  {
    cites: ['CR 702.16a (Protection)', 'CR 607.2d (Linked Abilities)'],
    examples: ['~ has protection from the chosen color.'],
    rejects: [
      '~ has protection from the chosen color',
      '~ has protection from the chosen colors.',
      '~ has protection from red.',
      '~ has protection from the chosen color until end of turn.',
      'It has protection from the chosen color.',
    ],
  },
);

/**
 * `static.self-protection-chosen-player`: "~ has protection from the chosen player." (True-Name Nemesis; CR 702.16k, 607.2d): the player is the one the permanent chose as it entered
 * ("As ~ enters, choose a player", its own replacement). Not read: another subject, an opponent, a duration or a condition.
 */
export const STATIC_SELF_PROTECTION_CHOSEN_PLAYER = line(
  'static.self-protection-chosen-player',
  '~',
  /~ has protection from the chosen player\./iu,
  'self',
  { kind: 'grantProtection', chosenPlayer: true },
  {
    cites: ['CR 702.16k (Protection)', 'CR 607.2d (Linked Abilities)'],
    examples: ['~ has protection from the chosen player.'],
    rejects: [
      '~ has protection from the chosen player',
      '~ has protection from the chosen players.',
      '~ has protection from your opponents.',
      '~ has protection from the chosen player until end of turn.',
      'It has protection from the chosen player.',
    ],
  },
);

export const TURN_HISTORY_LOCK_STATIC_RULES = [
  STATIC_OPPONENTS_WHO_CAST_CANT_ATTACK,
  STATIC_OPPONENTS_WHO_ATTACKED_CANT_CAST,
  STATIC_PLAYERS_CANT_CAST_DURING_COMBAT,
  STATIC_OPPONENTS_CANT_SEARCH,
  STATIC_OPPONENTS_CANT_CAUSE_OWN_SEARCH,
  STATIC_SELF_PROTECTION_CHOSEN_COLOR,
  STATIC_SELF_PROTECTION_CHOSEN_PLAYER,
].map(quietly);
