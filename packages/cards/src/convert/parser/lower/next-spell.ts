/**
 * "The next instant or sorcery spell you cast this turn costs {X} less to cast" and "... has storm" (issue 121, CR 601.2f, 702.40a, 702.85a): the engine's `nextSpellModifier`. The spell
 * types are the card types the clause names; a reduction is an amount read as the effect resolves; the keyword is storm or cascade.
 */
import type { CardType, Effect, ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/** The permanents "affinity for <plural>" counts (CR 702.41a). */
const AFFINITY_TYPES: Readonly<Record<string, CardType>> = {
  artifacts: 'artifact',
  creatures: 'creature',
  enchantments: 'enchantment',
  lands: 'land',
};

const NEXT_SPELL_MODIFIER: Lowering<IrClause, Effects> = {
  head: 'nextSpellModifier',
  id: 'lower.next-spell-modifier',
  needs: ['effect:nextSpellModifier'],
  lower(clause, ctx) {
    // Yidris, Maelstrom Wielder (CR 702.85a, 702.85c): "as you cast spells from your hand this turn, they gain cascade": every spell from the hand, to the end of the turn.
    if (clause.rule === 'effect.spells-from-hand-gain-cascade') {
      const blocked = missingFeatures(['ability:nextSpellEvery']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      return {
        ok: true,
        value: [
          {
            kind: 'nextSpellModifier',
            spells: { castFromHand: true },
            grants: 'cascade',
            every: true,
          },
        ],
        rule: clause.rule,
      };
    }
    // Progenitor's Icon (CR 601.3b, 607.2d): "The next spell of the chosen type ... can be cast as though it had flash": the creature type the source chose.
    if (arg(clause, 'chosenType')?.kind === 'flag' && arg(clause, 'flash')?.kind === 'flag') {
      const blocked = missingFeatures(['selector:chosenType']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      return {
        ok: true,
        value: [{ kind: 'nextSpellModifier', spells: { chosenType: true }, flash: true }],
        rule: clause.rule,
      };
    }
    // Mistrise Village (CR 101.2, 701.6a): "The next spell you cast this turn can't be countered": any spell, once.
    if (arg(clause, 'uncounterable')?.kind === 'flag') {
      const blocked = missingFeatures(['ability:nextSpellUncounterable']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      return {
        ok: true,
        value: [{ kind: 'nextSpellModifier', spells: {}, uncounterable: true }],
        rule: clause.rule,
      };
    }
    // Ride the Avalanche (CR 601.3b): "The next spell you cast this turn can be cast as though it had flash": any spell of the controller.
    if (arg(clause, 'flash')?.kind === 'flag' && arg(clause, 'chosenType') === undefined) {
      return {
        ok: true,
        value: [{ kind: 'nextSpellModifier', spells: {}, flash: true }],
        rule: clause.rule,
      };
    }
    const types = arg(clause, 'spells');
    // World War Hulk (CR 118.9): "The next red or green creature spell you cast this turn can be cast without paying its mana cost": the spell is a noun, read as any filter of a spell.
    if (arg(clause, 'free')?.kind === 'flag') {
      if (types?.kind !== 'noun')
        return { ok: false, needs: [], at: clause.span, rule: clause.rule };
      const blocked = missingFeatures(['ability:nextSpellFree']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      const lowered = lowerFilter(types);
      if (!lowered.ok) return lowered;
      const { zone, stackKind, ...spells } = lowered.value;
      void zone;
      void stackKind;
      return {
        ok: true,
        value: [{ kind: 'nextSpellModifier', spells, free: true }],
        rule: clause.rule,
      };
    }
    // Võx, Child of the Collective (CR 702.125a): "the next artifact creature spell and the next Spacecraft spell you cast this turn have undaunted": the spell is a noun, read as
    // any filter of a spell (no zone and no kind of object on the stack: the effect describes a spell being cast).
    if (types?.kind === 'noun') {
      const keyword = arg(clause, 'keyword');
      if (
        keyword?.kind !== 'keywordName' ||
        (keyword.name !== 'undaunted' &&
          keyword.name !== 'cascade' &&
          keyword.name !== 'convoke' &&
          keyword.name !== 'improvise' &&
          keyword.name !== 'storm')
      ) {
        return { ok: false, needs: [], at: clause.span, rule: clause.rule };
      }
      const lowered = lowerFilter(types);
      if (!lowered.ok) return lowered;
      const { zone, stackKind, ...spells } = lowered.value;
      void zone;
      void stackKind;
      return {
        ok: true,
        value: [{ kind: 'nextSpellModifier', spells, grants: keyword.name }],
        rule: clause.rule,
      };
    }
    // Mutated Cultist (issue 115): "the next spell you cast this turn": no type list, any spell (an empty filter).
    if (types !== undefined && (types.kind !== 'typeList' || types.cardTypes === undefined)) {
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    }
    const cardTypes = (
      types?.kind === 'typeList' ? (types.cardTypes ?? []) : []
    ) as readonly CardType[];
    // Panoptic Projektor (CR 708.4): "the next face-down creature spell": the spell is cast face down, which the filter reads (`facing`).
    const faceDown = arg(clause, 'faceDown')?.kind === 'flag';
    if (faceDown) {
      const blocked = missingFeatures(['selector:faceDown']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    }
    if (types === undefined && faceDown)
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    const spells: ObjectFilter =
      types === undefined
        ? {}
        : cardTypes.length === 1
          ? { types: [...cardTypes], ...(faceDown ? { facing: 'down' as const } : {}) }
          : { anyOf: cardTypes.map((t) => ({ types: [t] })) };
    const keyword = arg(clause, 'keyword');
    let effect: Extract<Effect, { kind: 'nextSpellModifier' }>;
    if (keyword?.kind === 'keywordName' && keyword.name.startsWith('affinity for ')) {
      // Saheeli, the Gifted (CR 702.41a): "has affinity for artifacts": {1} less for each permanent of that type the controller has as the cost is determined.
      const blocked = missingFeatures(['ability:nextSpellAffinity']);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      const counted = AFFINITY_TYPES[keyword.name.slice('affinity for '.length)];
      if (counted === undefined)
        return { ok: false, needs: [], at: clause.span, rule: clause.rule };
      effect = { kind: 'nextSpellModifier', spells, affinity: { types: [counted] } };
    } else if (keyword?.kind === 'keywordName') {
      if (
        keyword.name !== 'storm' &&
        keyword.name !== 'cascade' &&
        keyword.name !== 'convoke' &&
        keyword.name !== 'improvise'
      ) {
        return { ok: false, needs: [], at: clause.span, rule: clause.rule };
      }
      effect = { kind: 'nextSpellModifier', spells, grants: keyword.name };
    } else {
      const less = amountArg(clause, 'amount', ctx);
      if (!less.ok) return less;
      effect = { kind: 'nextSpellModifier', spells, lessGeneric: less.value };
    }
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "Rather than pay the mana cost of the next spell you cast this turn, you may pay life equal to that spell's mana value" (CR 118.9, 601.2b): the engine's `nextSpellPayLife`. */
const NEXT_SPELL_PAY_LIFE: Lowering<IrClause, Effects> = {
  head: 'nextSpellPayLife',
  id: 'lower.next-spell-pay-life',
  needs: ['effect:nextSpellPayLife'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'nextSpellPayLife' }], rule: clause.rule };
  },
};

/** "That creature enters with two additional +1/+1 counters on it" (Yuna, Grand Summoner, CR 614.1c, 122.6): the engine's `spellEntersWithCounters`, read only in a delayed cast trigger. */
const SPELL_ENTERS_WITH_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'spellEntersWithCounters',
  id: 'lower.spell-enters-with-counters',
  needs: ['effect:spellEntersWithCounters'],
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    if (counter?.kind !== 'counterSpec' || counter.name !== '+1/+1') {
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    }
    // Communal Brewing (CR 107.3c, 608.2h): "X additional +1/+1 counters on it, where X is ...": the amount the sentence defines.
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [{ kind: 'spellEntersWithCounters', counter: counter.name, count: count.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "Until the end of defending player's next turn, that player gets two rad counters whenever they cast a spell" (Nuka-Nuke Launcher, CR 603.7, 603.7c, 500.1, 514.2, 122.1i): the engine's
 * `delayedCast` with `castBy` `defendingPlayer`, whose body is `gainRad` of the player who cast.
 */
const DEFENDER_RAD_WHENEVER_THEY_CAST: Lowering<IrClause, Effects> = {
  head: 'defenderRadWheneverTheyCast',
  id: 'lower.defender-rad-whenever-they-cast',
  needs: ['effect:delayedCast', 'effect:gainRad', 'selector:triggerPlayer'],
  lower(clause, ctx) {
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    if (typeof amount.value !== 'number') {
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedCast',
          filter: { stackKind: 'spell' },
          effect: { kind: 'gainRad', player: { kind: 'triggerPlayer' }, amount: amount.value },
          repeat: true,
          castBy: 'defendingPlayer',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const NEXT_SPELL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  NEXT_SPELL_MODIFIER,
  NEXT_SPELL_PAY_LIFE,
  SPELL_ENTERS_WITH_COUNTERS,
  DEFENDER_RAD_WHENEVER_THEY_CAST,
];
