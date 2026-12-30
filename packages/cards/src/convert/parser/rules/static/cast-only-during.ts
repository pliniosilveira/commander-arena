/**
 * "Cast this spell only during the declare blockers step on an opponent's turn." (Illusionist's Gambit; CR 101.2, 601.3, 506.8c): a restriction on when the card may be cast, read as it is
 * cast by any means. The normalizer turns "this spell" into `~`.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';
import { STATIC_CONDITION } from './conditional';

const ID = 'static.cast-only-during-step';

/** The combat steps the rule reads, by their names in the rules (CR 508, 509). */
const STEPS = {
  'declare attackers': 'declareAttackers',
  'declare blockers': 'declareBlockers',
} as const;

/**
 * `static.cast-only-during-step`: "Cast ~ only during the declare blockers step on an opponent's turn." (Illusionist's Gambit; CR 101.2, 601.3, 506.8c): the card can't be cast unless the
 * game is in that step (of any combat phase of the turn, CR 506.8c) and, with "on an opponent's turn", the active player is an opponent of the player who would cast it. The engine's
 * `cantCastThis` with the negation of that condition (`duringStep`, `not yourTurn`). Not read: another step or a phase ("during your upkeep"), "before"
 * or "after" a point of combat (CR 506.8) except Berserker's Frenzy's whole phrase "before combat or during combat before blockers are declared" (every step ahead of the declare blockers
 * step, the engine's `beforeBlockers`) and Master Warcraft's "before attackers are declared" (every step ahead of the first declare attackers step of the turn, the engine's `beforeAttackers`, CR 508.1),
 * a second restriction. "On your turn" (Savage Beating) is also only while it is your turn. "During combat" (Take the Bait) is any step of the combat phase (CR 506.1).
 */
export const STATIC_CAST_ONLY_DURING_STEP = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['cast'],
  cites: [
    'CR 101.2 (Golden Rules)',
    'CR 601.3 (Casting Spells)',
    'CR 506.8c (Combat Phase)',
    'CR 509.1 (Declare Blockers Step)',
  ],
  examples: [
    "Cast ~ only during the declare blockers step on an opponent's turn.",
    'Cast ~ only during the declare blockers step on an opponent’s turn.',
    "Cast ~ only during combat on an opponent's turn.",
    'Cast ~ only during combat.',
    'Cast ~ only during the declare attackers step.',
    // Savage Beating (CR 601.3): any step of the caster's own combat.
    'Cast ~ only during combat on your turn.',
    'Cast ~ only during the declare blockers step on your turn.',
    // Heavy Fog (CR 508.1, 508.6): and a creature was declared attacking the caster.
    "Cast ~ only during the declare attackers step and only if you've been attacked this step.",
    'Cast ~ only during the declare attackers step and only if you’ve been attacked this step.',
    'cast ~ only during the declare blockers step.',
    // Berserker's Frenzy (CR 500.1, 506.1, 509.1): every step before blockers are declared.
    'Cast ~ only before combat or during combat before blockers are declared.',
    // Master Warcraft (CR 508.1): every step before the first declare attackers step of the turn.
    'Cast ~ only before attackers are declared.',
    // Panic (CR 506.1, 509.1): the beginning of combat and declare attackers steps.
    'Cast ~ only during combat before blockers are declared.',
    // Twice Upon a Time.
    'Cast ~ only if you control two or more Doctors.',
  ],
  rejects: [
    "Cast ~ only during the declare blockers step on an opponent's turn",
    "Cast ~ only during an opponent's turn.",
    'Cast ~ only during the combat damage step.',
    'Cast ~ only before blockers are declared.',
    'Cast ~ only before attackers are declared',
    'Cast ~ only before attackers are declared on your turn.',
    "Cast ~ only before attackers are declared on an opponent's turn.",
    "Cast ~ only before attackers are declared and only if you've been attacked this step.",
    'Cast ~ only before combat.',
    'Cast ~ only during combat before blockers are declared',
    "Cast ~ only during combat before blockers are declared on an opponent's turn.",
    "Cast ~ only during combat before blockers are declared and only if you've been attacked this step.",
    'Cast ~ only if you control two or more Doctors',
    'Cast ~ only if you control two or more Doctors and only during your turn.',
    'Cast creature spells only if you control two or more Doctors.',
    "Cast ~ only during the declare blockers step and only if you've been attacked this step.",
    "Cast ~ only during combat and only if you've been attacked this step.",
    "Cast ~ only during the declare attackers step and only if you've been attacked this turn.",
    "Cast ~ only during the declare attackers step and only if you've been attacked.",
    'Cast ~ only before combat or during combat before blockers are declared on your turn.',
    "Cast ~ only before combat or during combat before blockers are declared on an opponent's turn.",
    "Cast ~ only during the declare blockers step on an opponent's turn and only if you control a creature.",
    "Cast creature spells only during the declare blockers step on an opponent's turn.",
  ],
  parse: (ctx, pos) => {
    // Twice Upon a Time (CR 601.3): "Cast ~ only if you control two or more Doctors.", a condition of the game read as it is cast.
    const onlyIf = sequence(
      pattern(/cast /iu),
      spanned(literal('~')),
      literal(' only if '),
      STATIC_CONDITION,
      literal('.'),
    )(ctx, pos);
    if (onlyIf.ok) {
      const [, self, , condition] = onlyIf.value;
      return {
        ok: true,
        value: staticOf(
          ID,
          subjectNoun('self', '~', self.span, ID),
          [{ kind: 'cantCastThis', onlyIf: condition }],
          pos,
          onlyIf.pos,
        ),
        pos: onlyIf.pos,
      };
    }
    const r = sequence(
      pattern(/cast /iu),
      spanned(literal('~')),
      pattern(
        / only (?:during (?:the (declare attackers|declare blockers) step|(combat))( on an opponent['’]s turn| on your turn)?|(before combat or during combat before blockers are declared)|(before attackers are declared)|(during combat before blockers are declared))( and only if you['’]ve been attacked this step)?\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, self, words] = r.value;
    // Take the Bait: "only during combat" is any step of the combat phase (CR 506.1).
    const named = (words[1] ?? '').toLowerCase() as keyof typeof STEPS;
    // Berserker's Frenzy: "before combat or during combat before blockers are declared" is every step ahead of the declare blockers step.
    // Master Warcraft: "before attackers are declared" is every step ahead of the first declare attackers step of the turn (CR 508.1).
    // Panic: "during combat before blockers are declared" is the beginning of combat step and the declare attackers step (CR 506.1, 509.1).
    const step =
      words[6] !== undefined
        ? 'combatBeforeBlockers'
        : words[5] !== undefined
          ? 'beforeAttackers'
          : words[4] !== undefined
            ? 'beforeBlockers'
            : words[2] === undefined
              ? STEPS[named]
              : 'combat';
    if (step === undefined) return fail(ctx, pos);
    // Heavy Fog: the extra clause belongs to the declare attackers step alone (the attackers are declared in it).
    const attacked = words[7] !== undefined;
    if (attacked && step !== 'declareAttackers') return fail(ctx, pos);
    return {
      ok: true,
      value: staticOf(
        ID,
        subjectNoun('self', '~', self.span, ID),
        [
          {
            kind: 'cantCastThis',
            onlyDuring: {
              step,
              ...(words[3] === undefined
                ? {}
                : /your/iu.test(words[3])
                  ? { yourTurn: true as const }
                  : { opponentsTurn: true as const }),
              ...(attacked ? { attacked: true as const } : {}),
            },
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const CAST_ONLY_DURING_STATIC_RULES = [STATIC_CAST_ONLY_DURING_STEP];
