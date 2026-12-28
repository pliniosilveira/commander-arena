/**
 * Effect rules of stage P31 (D-139, D-140): tapping a chosen number of one's own untapped permanents ("tap X untapped Myr you control",
 * CR 701.26a), the damage a creature deals to what it is attacking ("deals X damage to the player or planeswalker it's attacking", CR
 * 508.1b, 120.3) and reselecting what an attacker attacks ("reselect which player or permanent target attacking creature is attacking",
 * CR 508.7). Each says what the text says; what the engine can run is the lowering's business.
 */
import {
  choice,
  fail,
  literal,
  map,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { DAMAGE_AMOUNT } from './bite';
import { type Clauses, makeClause, single } from './operands';

/**
 * `effect.tap-chosen`: "tap X untapped Myr you control", "tap two untapped creatures you control", "tap an untapped artifact you control"
 * (stage P31, D-140, CR 701.26a: to tap; CR 608.2d: the player chooses which as the instruction runs; CR 302.6: summoning sickness does
 * not matter). The permanents are the player's own and untapped; "X" or "any number of" is the number the player chooses (none to all), which
 * the instructions after it read as "X".
 */
export const EFFECT_TAP_CHOSEN = defineRule<Clauses>({
  id: 'effect.tap-chosen',
  family: 'effect',
  leading: ['tap'],
  cites: [
    'CR 701.26a (Tap and Untap)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 302.6 (Summoning Sickness)',
  ],
  examples: [
    'tap X untapped Myr you control',
    'tap X untapped creatures you control',
    'tap two untapped artifacts you control',
    'tap five untapped artifacts and/or creatures you control',
    'tap an untapped artifact or creature you control',
    'tap an untapped creature you control',
    'tap any number of untapped creatures you control',
    'tap any number of untapped artifacts you control',
    'tap any number of creatures you control',
  ],
  rejects: [
    'tap X untapped Myr',
    'tap X Myr you control',
    'tap X untapped Myr an opponent controls',
    'tap X target creatures',
    'tap target creature',
    'tap one untapped creature you control',
    'tap any number of untapped creatures',
    'tap any number of creatures',
    'tap two creatures you control',
  ],
  parse: single(
    'effect.tap-chosen',
    (ctx, pos) => {
      const untapped = <T>(inner: Parser<T>): Parser<T> =>
        map(sequence(inner, literal(' untapped ')), ([value]) => value);
      const head = sequence(
        literal('tap '),
        choice<{ count: IrAmount | null; plural: boolean }>(
          untapped(
            map(spanned(pattern(/(?:X|any number of)(?= untapped )/)), ({ span }) => ({
              count: { kind: 'x', span } as IrAmount,
              plural: true,
            })),
          ),
          untapped(
            map(spanned(satisfy(quantity, (n) => n >= 2)), ({ value, span }) => ({
              count: { kind: 'number', value, span } as IrAmount,
              plural: true,
            })),
          ),
          untapped(map(pattern(/an?(?= )/i), () => ({ count: null, plural: false }))),
          // "tap any number of creatures you control" (Augusta, Dean of Order, CR 701.26a): any of the player's creatures, tapped ones too (tapping one does nothing).
          map(
            sequence(spanned(pattern(/any number of(?= (?!untapped ))/)), literal(' ')),
            ([{ span }]) => ({ count: { kind: 'x', span } as IrAmount, plural: true }),
          ),
        ),
      )(ctx, pos);
      if (!head.ok) return head;
      const { count, plural } = head.value[1];
      const phrase = spanned(
        satisfy(
          map(permanentPhrase(plural, 'all'), withoutZone),
          (filter) => filter.controller === 'you',
        ),
      )(ctx, head.pos);
      if (!phrase.ok) return phrase;
      const objects: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: phrase.value.value,
        upTo: false,
        plural,
        other: false,
        ...(count === null ? {} : { count }),
        ...(count?.kind === 'x' ? { anyNumber: true as const } : {}),
        span: phrase.value.span,
        rule: 'effect.tap-chosen',
      };
      return { ok: true, value: objects, pos: phrase.pos };
    },
    (objects) => ({ verb: 'tapChosen', args: { objects } }),
  ),
});

const UNATTACH_ID = 'effect.unattach-then-protect';

/**
 * `effect.unattach-then-protect`: "you may unattach an Equipment from a creature you control. If you do, tap that creature and it gains indestructible until end of turn" (Akiri, Fearless
 * Voyager; CR 701.3d, 608.2c, 608.2d): the Equipment is chosen as the ability resolves (or none), it stays on the battlefield, and the creature it was on is tapped and given the keyword.
 * The two sentences are kept together by the segmenter. Not read: another kind of attachment or host, a different reward.
 */
export const EFFECT_UNATTACH_THEN_PROTECT = defineRule<Clauses>({
  id: UNATTACH_ID,
  family: 'effect',
  leading: ['you'],
  cites: ['CR 701.3d (Attach)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'you may unattach an Equipment from a creature you control. If you do, tap that creature and it gains indestructible until end of turn',
  ],
  rejects: [
    'you may unattach an Equipment from a creature you control',
    'unattach an Equipment from a creature you control. If you do, tap that creature and it gains indestructible until end of turn',
    'you may unattach an Aura from a creature you control. If you do, tap that creature and it gains indestructible until end of turn',
    'you may unattach an Equipment from a creature you control. If you do, tap that creature and it gains hexproof until end of turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may unattach an equipment from a creature you control\. if you do, tap that creature and it gains indestructible until end of turn(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(UNATTACH_ID, 'unattachThenProtect', {}, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.untap-chosen`: "untap up to three lands" (stage P63, D-216, CR 701.26a: to untap; CR 608.2d: the player chooses which as the instruction
 * runs, none up to the count). Not a target, so any tapped permanent of the kind qualifies, whoever controls it ("you control" narrows it).
 */
export const EFFECT_UNTAP_CHOSEN = defineRule<Clauses>({
  id: 'effect.untap-chosen',
  family: 'effect',
  leading: ['untap'],
  cites: ['CR 701.26a (Tap and Untap)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'untap up to three lands',
    'untap up to two lands you control',
    'untap up to 2 artifacts',
    'untap up to X lands',
  ],
  rejects: [
    'untap up to X',
    'untap up to three target lands',
    'untap three lands',
    'untap up to one lands',
    'untap up to three tapped lands',
    'untap all lands you control',
    'untap target land',
  ],
  parse: single(
    'effect.untap-chosen',
    (ctx, pos) => {
      // "Untap up to X lands, where X is ..." (CR 107.3c, 701.26a): X is what the sentence defines it as; the lowering reads it.
      const head = sequence(
        literal('untap up to '),
        choice(
          map(
            satisfy(quantity, (n) => n >= 2),
            (n): number | 'x' => n,
          ),
          map(literal('X'), (): number | 'x' => 'x'),
        ),
        literal(' '),
      )(ctx, pos);
      if (!head.ok) return head;
      const count = head.value[1];
      const phrase = spanned(map(permanentPhrase(true, 'all'), withoutZone))(ctx, head.pos);
      if (!phrase.ok) return phrase;
      if (phrase.value.value.anyOf !== undefined || phrase.value.value.tapped !== undefined) {
        return fail(ctx, pos);
      }
      const objects: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: phrase.value.value,
        upTo: true,
        plural: true,
        other: false,
        count:
          count === 'x'
            ? { kind: 'x', span: { start: pos, end: head.pos } }
            : { kind: 'number', value: count, span: { start: pos, end: head.pos } },
        span: phrase.value.span,
        rule: 'effect.untap-chosen',
      };
      return { ok: true, value: objects, pos: phrase.pos };
    },
    (objects) => ({ verb: 'untapChosen', args: { objects } }),
  ),
});

/**
 * `effect.untap-those`: "untap those creatures" (stage P64, D-217, CR 701.26a, 611.2c): the creatures the instruction before it gave something ("creatures you
 * control get +1/+1 until end of turn. Untap those creatures."). The group is the one that instruction named as it resolved; the lowering reads it from that
 * instruction and refuses the sentence after any other.
 */
export const EFFECT_UNTAP_THOSE = defineRule<Clauses>({
  id: 'effect.untap-those',
  family: 'effect',
  leading: ['untap'],
  cites: ['CR 701.26a (Tap and Untap)', 'CR 611.2c (Continuous Effects)'],
  examples: ['untap those creatures', 'untap them'],
  rejects: [
    'untap those',
    'untap those lands',
    'untap them all',
    'untap those creature',
    'untap those creatures you control',
  ],
  parse: single(
    'effect.untap-those',
    pattern(/untap (?:those creatures|them)(?![\p{L}\p{N}])/iu),
    () => ({
      verb: 'untapThose',
      args: {},
    }),
  ),
});

/**
 * `effect.tap-those`: "tap those creatures" (Thundermaw Hellkite, CR 701.26a, 608.2c): the creatures the instruction before it dealt damage to ("~ deals 1 damage to each creature with flying
 * your opponents control. Tap those creatures."). The group is the one that instruction named as it resolved; the lowering reads it from that instruction and refuses the sentence after any
 * other. Not read: "tap those", another noun, a rider ("and put a stun counter on each of them" is `effect.tap-and-stun-those-creatures`).
 */
export const EFFECT_TAP_THOSE = defineRule<Clauses>({
  id: 'effect.tap-those',
  family: 'effect',
  leading: ['tap'],
  cites: ['CR 701.26a (Tap and Untap)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['tap those creatures'],
  rejects: [
    'tap those',
    'tap those lands',
    'tap those creature',
    'tap those creatures and put a stun counter on each of them',
    'tap those creatures you control',
    'tap them',
  ],
  parse: single(
    'effect.tap-those',
    pattern(/tap those creatures(?!\s+and\b)(?![\p{L}\p{N}])/iu),
    () => ({ verb: 'tapThose', args: {} }),
  ),
});

/**
 * `effect.deals-damage-and`: "deals X damage to the player or planeswalker it's attacking" or "deals X damage to each opponent" with no subject of its own, as the second
 * instruction of "~ gets +X/+0 until end of turn and deals X damage to ..." (stage P31, D-140, CR 120.3): the subject of the instruction
 * before it deals the damage. The lowering reads it only after an instruction about `~` in the same sentence.
 */
export const EFFECT_DEALS_DAMAGE_AND = defineRule<Clauses>({
  id: 'effect.deals-damage-and',
  family: 'effect',
  leading: ['deals'],
  cites: ['CR 120.3 (Damage)', 'CR 508.1b (Declare Attackers Step)'],
  examples: [
    "deals X damage to the player or planeswalker it's attacking",
    "deals 2 damage to the player or planeswalker it's attacking",
    'deals 1 damage to each opponent',
  ],
  rejects: [
    'deals X damage',
    "deal X damage to the player or planeswalker it's attacking",
    'deals 1 damage to each player',
    'deals 1 damage to target opponent',
    'deals 1 damage to each opponent and each creature they control',
  ],
  parse: single(
    'effect.deals-damage-and',
    sequence(
      literal('deals '),
      DAMAGE_AMOUNT,
      literal(' to '),
      choice<IrNoun>(
        family<IrNoun>('noun', { only: ['noun.attacked-by-it'] }),
        // "~ gets +1/+1 until end of turn and deals 1 damage to each opponent" (Gandalf, Goblins' Bane; CR 120.3, 102.2): every opponent, at any number of seats.
        satisfy(
          family<IrNoun>('noun', { only: ['noun.player'] }),
          (noun) => noun.det === 'eachOpponent' && noun.count === undefined,
        ),
      ),
    ),
    ([, amount, , to]) => ({
      verb: 'dealDamage',
      args: {
        amount,
        to,
        elliptical: {
          kind: 'flag',
          value: true,
          span: to.span,
          rule: 'effect.deals-damage-and',
        },
      },
    }),
  ),
});

/**
 * `effect.reselect-attack`: "reselect which player or permanent target attacking creature is attacking" (stage P31, D-140, CR 508.7: an
 * effect may let a player choose again what an attacking creature attacks, among the players, planeswalkers and battles it could have
 * attacked). The creature is a target.
 */
export const EFFECT_RESELECT_ATTACK = defineRule<Clauses>({
  id: 'effect.reselect-attack',
  family: 'effect',
  leading: ['reselect'],
  cites: ['CR 508.7 (Declare Attackers Step)', 'CR 508.7c (Declare Attackers Step)'],
  examples: ['reselect which player or permanent target attacking creature is attacking'],
  rejects: [
    'reselect which player target attacking creature is attacking',
    'reselect which player or permanent target creature is attacking',
    'reselect which player or permanent each attacking creature is attacking',
  ],
  parse: single(
    'effect.reselect-attack',
    sequence(
      literal('reselect which player or permanent '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (noun) => noun.filter.attacking === true && !noun.plural && !noun.upTo,
      ),
      literal(' is attacking'),
    ),
    ([, objects]) => ({ verb: 'reselectAttack', args: { objects } }),
  ),
});

/**
 * `effect.reselect-attack-player`: "reselect which player ~ is attacking" (Capricopian; CR 508.7, 508.7c: an effect may let a player choose again what an attacking creature attacks, here among
 * the players it could have attacked, never a planeswalker or a battle). The creature is the permanent with the ability. Not read: "player or permanent", another creature, "target
 * attacking creature".
 */
export const EFFECT_RESELECT_ATTACK_PLAYER = defineRule<Clauses>({
  id: 'effect.reselect-attack-player',
  family: 'effect',
  leading: ['reselect'],
  cites: ['CR 508.7 (Declare Attackers Step)', 'CR 508.7c (Declare Attackers Step)'],
  examples: ['reselect which player ~ is attacking'],
  rejects: [
    'reselect which player or permanent ~ is attacking',
    'reselect which player target attacking creature is attacking',
    'reselect which player it is attacking',
    'reselect which player ~ is blocking',
  ],
  parse: single(
    'effect.reselect-attack-player',
    sequence(
      literal('reselect which player '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' is attacking'),
    ),
    ([, objects]) => ({ verb: 'reselectAttackPlayer', args: { objects } }),
  ),
});

export const ARTIFACT_EFFECT_RULES = [
  EFFECT_UNATTACH_THEN_PROTECT,
  EFFECT_TAP_CHOSEN,
  EFFECT_UNTAP_CHOSEN,
  EFFECT_UNTAP_THOSE,
  EFFECT_TAP_THOSE,
  EFFECT_DEALS_DAMAGE_AND,
  EFFECT_RESELECT_ATTACK,
  EFFECT_RESELECT_ATTACK_PLAYER,
];
