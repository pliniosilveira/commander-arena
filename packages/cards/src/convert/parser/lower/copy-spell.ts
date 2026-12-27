/**
 * "Copy target instant or sorcery spell. You may choose new targets for the copy." and "Whenever you cast a spell
 * of the chosen type, copy that spell." (CR 707.10, 707.10c; stage P27, D-129): the engine's `copySpell`. The spell
 * is a declared target of the stack (the effect finds it as it resolves) or the spell of the cast trigger
 * (`triggerSubject`, read from last-known information when it has left the stack, CR 113.7a). "You may choose new
 * targets for the copy" is `newTargets: 'may'`, its absence `'no'`. Which spells can be copied from where is
 * `validateCard`'s refusal (a trigger that is not about a cast, a target slot the ability does not declare).
 */

import type {
  Ability,
  Amount,
  Condition,
  Effect,
  Keyword,
  ObjectFilter,
  ObjectRef,
} from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { grantedKeyword } from '../rules/keyword/vocabulary';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerCondition } from './conditions';
import { lowerCost } from './costs';
import { missingFeatures } from './features';
import { lowerFilter, objectRefOf, playerSelectorOf } from './nouns';
import { chosenStack } from './retarget-roll';
import { lowerTokenAbility } from './tokens';
import type { Lowering } from './types';

/** "Counter that spell" (CR 701.6, Planar Chaos): the spell the cast trigger is about; the validation refuses it where the trigger is not about a spell. */
export const COUNTER_THAT_SPELL: Lowering<IrClause, Effects> = {
  head: 'counterThatSpell',
  id: 'lower.counter-that-spell',
  needs: ['effect:counter', 'selector:triggerSubject'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'counter', objects: { kind: 'triggerSubject' } }],
    rule: clause.rule,
  }),
};

/** "Return that spell to its owner's hand" (CR 400.3, Krark, the Thumbless): the triggering spell leaves the stack for its owner's hand. */
export const RETURN_THAT_SPELL: Lowering<IrClause, Effects> = {
  head: 'returnThatSpell',
  id: 'lower.return-that-spell',
  needs: ['effect:moveToZone', 'selector:triggerSubject'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'moveToZone', objects: { kind: 'triggerSubject' }, to: 'hand' }],
    rule: clause.rule,
  }),
};

/**
 * "That permanent's controller may sacrifice a land of their choice. If the player does, they may copy ~ and may choose a new target for that copy." (Chain of Vapor; CR 701.21a,
 * 707.10, 707.10c, 608.2d): `playersMay` of the controller of the permanent (read from last-known information once it has left), run as that player: sacrifice a land and, when one
 * was sacrificed, the offer to copy the spell, whose copy is theirs.
 */
export const SACRIFICE_LAND_TO_COPY: Lowering<IrClause, Effects> = {
  head: 'sacrificeLandToCopy',
  id: 'lower.sacrifice-land-to-copy',
  needs: ['effect:playersMay', 'effect:sacrifice', 'effect:copySpell', 'selector:copyChooser'],
  lower(clause, ctx) {
    const noun = arg(clause, 'controller');
    if (noun?.kind !== 'noun') return failure(clause);
    const players = playerSelectorOf(noun, ctx);
    if (!players.ok) return players;
    // Only the controller of what the sentence before returned: a target.
    if (players.value.kind !== 'controllerOf' || players.value.of.kind !== 'target') {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'playersMay',
          players: players.value,
          runsAs: 'chooser',
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'sacrifice', objects: { kind: 'choose', filter: { types: ['land'] } } },
              {
                kind: 'conditional',
                condition: { kind: 'didPrevious' },
                effect: {
                  kind: 'playersMay',
                  players: { kind: 'you' },
                  runsAs: 'chooser',
                  effect: {
                    kind: 'copySpell',
                    spell: { kind: 'thisSpell' },
                    newTargets: 'may',
                    copier: 'chooser',
                  },
                },
              },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "That player or that permanent's controller may pay {R}{R}. If the player does, they may copy ~ and may choose a new target for that copy." (Chain Lightning; CR 118.3, 608.2c,
 * 707.10, 707.10c): `mayPay` by the player the target of the sentence before is, or by the controller of the permanent it is; run as that player, the offer to copy the spell.
 */
export const PAY_TO_COPY: Lowering<IrClause, Effects> = {
  head: 'payToCopy',
  id: 'lower.pay-to-copy',
  needs: ['effect:mayPay', 'effect:playersMay', 'effect:copySpell', 'selector:copyChooser'],
  lower(clause, ctx) {
    const cost = arg(clause, 'cost');
    // The one target of the sentence before, "any target".
    const [spec, ...others] = ctx.targets;
    if (cost?.kind !== 'costList' || spec === undefined || others.length > 0) {
      return failure(clause);
    }
    if (spec.what.kind !== 'anyTarget') return failure(clause);
    const [mana] = cost.costs;
    if (mana === undefined) return failure(clause);
    const lowered = lowerCost(mana);
    if (!lowered.ok) return lowered;
    return {
      ok: true,
      value: [
        {
          kind: 'mayPay',
          cost: [lowered.value],
          by: {
            kind: 'all',
            of: [
              { kind: 'target', id: spec.id },
              { kind: 'controllerOf', of: { kind: 'target', id: spec.id } },
            ],
          },
          runsAs: 'payer',
          effect: {
            kind: 'playersMay',
            players: { kind: 'you' },
            runsAs: 'chooser',
            effect: {
              kind: 'copySpell',
              spell: { kind: 'thisSpell' },
              newTargets: 'may',
              copier: 'chooser',
            },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const COPY_SPELL: Lowering<IrClause, Effects> = {
  head: 'copySpell',
  id: 'lower.copySpell',
  needs: ['effect:copySpell', 'effect:moveToZone'],
  lower(clause, ctx) {
    const noun = arg(clause, 'spell');
    const flag = arg(clause, 'newTargets');
    if (noun?.kind !== 'noun' || flag?.kind !== 'flag') return failure(clause);
    let spell: ObjectRef;
    // Wyll's Reversal: after "choose target spell or ability ...", "copy it" is that target.
    const chosen = /^it$/iu.test(noun.filter.raw.trim()) ? chosenStack(ctx) : undefined;
    // "copy it" is the spell of a cast trigger only; anywhere else "it" is a card or a permanent, which is no spell to copy (CR 707.10).
    if (/^it$/iu.test(noun.filter.raw.trim()) && noun.det !== 'triggerSubject' && !chosen) {
      return failure(clause);
    }
    // "copy that spell or ability" (Unbound Flourishing, CR 707.10): the trigger is about the activation of an ability as well, whose copy the engine makes as it does a spell's.
    if (/^that spell or ability$/iu.test(noun.filter.raw.trim()) && !ctx.activateTrigger) {
      return failure(clause);
    }
    if (chosen !== undefined) {
      spell = { kind: 'target', id: chosen.id };
    } else if (noun.det === 'triggerSubject') {
      const missing = missingFeatures(['selector:triggerSubject']);
      if (missing.length > 0) return failure(clause, missing);
      spell = { kind: 'triggerSubject' };
    } else {
      // "it" is only the spell of a cast trigger (`triggerSubject`): bound to anything else (a card an earlier instruction named) it is not a spell to copy.
      if (/^it$/iu.test(noun.filter.raw ?? '')) return failure(clause);
      const ref = objectRefOf(noun, ctx);
      if (!ref.ok) return ref;
      if (ref.value.kind !== 'target') return failure(clause);
      spell = ref.value;
    }
    // "copy it for each time you've cast your commander from the command zone this game" (D-337, CR 707.10, 903.8): the number of copies.
    let count: Amount | undefined;
    if (arg(clause, 'count') !== undefined) {
      const lowered = amountArg(clause, 'count', ctx);
      if (!lowered.ok) return lowered;
      count = lowered.value;
    }
    // "copy it for each other instant and sorcery spell you've cast before it this turn" (Thousand-Year Storm, CR 601.2i).
    if (arg(clause, 'castBefore') !== undefined) {
      if (spell.kind !== 'triggerSubject') return failure(clause);
      const missing = missingFeatures(['amount:spellsCastThisTurn']);
      if (missing.length > 0) return failure(clause, missing);
      count = { kind: 'spellsCastThisTurn', ofTypes: ['instant', 'sorcery'], beforeSubject: true };
    }
    // "copy that spell for each other creature you control that the spell could target. Each copy targets a different one of those creatures." (D-438, CR 707.10e): a copy
    // for each creature the filter names, each aimed at one of them; "that player copies" is the copy of the player the trigger is about.
    let forEach: ObjectFilter | undefined;
    let copier: 'triggerPlayer' | undefined;
    const each = arg(clause, 'each');
    if (each !== undefined) {
      if (each.kind !== 'noun' || spell.kind !== 'triggerSubject' || count !== undefined) {
        return failure(clause);
      }
      const missing = missingFeatures(['selector:copyForEach']);
      if (missing.length > 0) return failure(clause, missing);
      const filter = lowerFilter(each);
      if (!filter.ok) return filter;
      forEach = filter.value;
      const by = arg(clause, 'copier');
      if (by?.kind === 'flag' && by.value) copier = 'triggerPlayer';
    }
    // "The copy targets that token." (Frontline Heroism, CR 707.10e): one copy of the spell of the trigger, aimed at what the instruction before made.
    let newTarget: Extract<ObjectRef, { kind: 'moved' }> | undefined;
    if (arg(clause, 'newTarget') !== undefined) {
      if (
        spell.kind !== 'triggerSubject' ||
        count !== undefined ||
        forEach !== undefined ||
        flag.value
      ) {
        return failure(clause);
      }
      const missing = missingFeatures([
        'effect:copySpell',
        'selector:copyNewTarget',
        'selector:moved',
      ]);
      if (missing.length > 0) return failure(clause, missing);
      newTarget = { kind: 'moved' };
    }
    // "If it's a permanent spell, the copy gains haste and \"At the beginning of the end step, sacrifice this permanent.\"" (Nalfeshnee, CR 707.10f, 613.1f): what the token has.
    let permanentGains: readonly Ability[] | undefined;
    const quoted = arg(clause, 'quoted');
    if (quoted !== undefined) {
      if (
        quoted.kind !== 'quoted' ||
        (spell.kind !== 'triggerSubject' && spell.kind !== 'target') ||
        count !== undefined
      ) {
        return failure(clause);
      }
      if (forEach !== undefined || newTarget !== undefined) return failure(clause);
      const missing = missingFeatures(['effect:copySpell', 'ability:copySpellPermanentGains']);
      if (missing.length > 0) return failure(clause, missing);
      const ability = lowerTokenAbility(quoted, ['permanent'], [], ctx);
      if (!ability.ok) return ability;
      permanentGains = [{ kind: 'keyword', keyword: { kind: 'haste' } }, ability.value];
    }
    // "..., except the copy is a 1/1 Spirit in addition to its other types" (Donal, Herald of Wings, CR 707.9b, 707.10f): the exceptions of the one copy of the spell of the trigger.
    let except: Extract<Effect, { kind: 'copySpell' }>['except'];
    if (arg(clause, 'exceptSpirit') !== undefined) {
      if (spell.kind !== 'triggerSubject' || count !== undefined || forEach !== undefined) {
        return failure(clause);
      }
      const missing = missingFeatures(['effect:copySpell', 'ability:copySpellExcept']);
      if (missing.length > 0) return failure(clause, missing);
      except = { setPt: { power: 1, toughness: 1 }, addSubtypes: ['Spirit'] };
    }
    // The Sixth Doctor (CR 707.9b, 205.4a): "except the copy isn't legendary", of the one copy of the spell of the trigger.
    if (arg(clause, 'exceptNotLegendary') !== undefined) {
      if (spell.kind !== 'triggerSubject' || count !== undefined || forEach !== undefined) {
        return failure(clause);
      }
      const missing = missingFeatures(['effect:copySpell', 'ability:copySpellExcept']);
      if (missing.length > 0) return failure(clause, missing);
      except = { notLegendary: true };
    }
    // "If you do, those spells gain wither." (Spinerock Tyrant, CR 707.10, 613.1f): the keywords the spell of the trigger and its copy have.
    let bothGain: readonly Keyword[] | undefined;
    const gained = arg(clause, 'bothGain');
    if (gained !== undefined) {
      if (
        gained.kind !== 'keywordList' ||
        spell.kind !== 'triggerSubject' ||
        count !== undefined ||
        forEach !== undefined ||
        newTarget !== undefined ||
        permanentGains !== undefined
      ) {
        return failure(clause);
      }
      const missing = missingFeatures(['effect:copySpell', 'ability:copySpellBothGain']);
      if (missing.length > 0) return failure(clause, missing);
      const keywords: Keyword[] = [];
      for (const name of gained.names) {
        const keyword = grantedKeyword(name);
        if (keyword === undefined || Object.keys(keyword).length !== 1) return failure(clause);
        keywords.push(keyword);
      }
      bothGain = keywords;
    }
    // "If this spell was cast from a graveyard, copy that spell twice instead." (Increasing Vengeance, CR 601.2a, 608.2c, 707.10): two copies of the target when the spell with this text
    // was cast from a graveyard (a copy of it was not cast, so it makes one), one otherwise; each may have new targets. "If you've completed a dungeon, copy that spell twice instead."
    // (Tomb of Horrors Adventurer, CR 608.2c, 707.10): the same with a condition of the game, tested as the effect resolves, of a target or of the spell of the cast trigger.
    const fromGraveyard = arg(clause, 'twiceIfFromGraveyard');
    const twiceIf = arg(clause, 'twiceIf');
    if (fromGraveyard !== undefined || twiceIf !== undefined) {
      if (
        (fromGraveyard !== undefined && spell.kind !== 'target') ||
        count !== undefined ||
        forEach !== undefined ||
        newTarget !== undefined ||
        permanentGains !== undefined ||
        except !== undefined ||
        bothGain !== undefined ||
        arg(clause, 'returnIt') !== undefined ||
        arg(clause, 'ifTargets') !== undefined
      ) {
        return failure(clause);
      }
      let condition: Condition;
      if (twiceIf !== undefined) {
        if (twiceIf.kind !== 'flag' || twiceIf.condition === undefined) return failure(clause);
        const missing = missingFeatures(['effect:conditional']);
        if (missing.length > 0) return failure(clause, missing);
        const lowered = lowerCondition(twiceIf.condition, false, ctx);
        if (!lowered.ok) return lowered;
        condition = lowered.value;
      } else {
        const missing = missingFeatures(['effect:conditional', 'condition:castFromZone']);
        if (missing.length > 0) return failure(clause, missing);
        condition = { kind: 'castFromZone', zone: 'graveyard' };
      }
      const newTargets = flag.value ? 'may' : 'no';
      return {
        ok: true,
        value: [
          {
            kind: 'conditional',
            condition,
            effect: { kind: 'copySpell', spell, newTargets, count: 2 },
            else: { kind: 'copySpell', spell, newTargets },
          },
        ],
        rule: clause.rule,
      };
    }
    // "..., then return it to its owner's hand" (Narset's Reversal, CR 400.3): after the copy the target spell leaves the stack for its owner's hand.
    const returnIt = arg(clause, 'returnIt');
    if (returnIt !== undefined && (spell.kind !== 'target' || count !== undefined)) {
      return failure(clause);
    }
    // "... if it targets a permanent or player" and "If you don't copy a spell this way, draw a card" (Shiko and Narset, Unified, CR 115.1, 608.2c): the copy is made for a spell
    // with a permanent or a player as a target; otherwise the controller draws. The copy is always made when the condition holds, so "if you don't copy" is "otherwise".
    const ifTargets = arg(clause, 'ifTargets');
    if (ifTargets !== undefined) {
      if (spell.kind !== 'triggerSubject' || returnIt !== undefined || count !== undefined) {
        return failure(clause);
      }
      if (forEach !== undefined) return failure(clause);
      const missing = missingFeatures([
        'effect:conditional',
        'condition:objectMatches',
        'selector:targetsObject',
        'selector:targetsPlayer',
        'effect:draw',
      ]);
      if (missing.length > 0) return failure(clause, missing);
      const copy: Effect = {
        kind: 'copySpell',
        spell,
        newTargets: flag.value ? 'may' : 'no',
        ...(copier === undefined ? {} : { copier }),
      };
      const draws = arg(clause, 'elseDraw') !== undefined;
      return {
        ok: true,
        value: [
          {
            kind: 'conditional',
            condition: {
              kind: 'objectMatches',
              of: spell,
              filter: {
                anyOf: [{ targetsObject: { zone: 'battlefield' } }, { targetsPlayer: true }],
              },
            },
            effect: copy,
            ...(draws ? { else: { kind: 'draw', player: { kind: 'you' }, count: 1 } } : {}),
          },
        ],
        rule: clause.rule,
      };
    }
    return {
      ok: true,
      value: [
        {
          kind: 'copySpell',
          spell,
          newTargets: flag.value ? 'may' : 'no',
          ...(count === undefined ? {} : { count }),
          ...(forEach === undefined ? {} : { forEach }),
          ...(copier === undefined ? {} : { copier }),
          ...(newTarget === undefined ? {} : { newTarget }),
          ...(permanentGains === undefined ? {} : { permanentGains }),
          ...(except === undefined ? {} : { except }),
          ...(bothGain === undefined ? {} : { bothGain }),
        },
        ...(returnIt === undefined
          ? []
          : [{ kind: 'moveToZone' as const, objects: spell, to: 'hand' as const }]),
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Exile that card instead of putting it into your graveyard as it resolves. If you do, return it to your hand at the beginning of the next end step." (Feather group 3, D-439,
 * CR 614.1a, 603.7): the engine's `exileOnResolve` of the spell whose casting caused the trigger (`triggerSubject`); the return is part of it.
 */
export const EXILE_ON_RESOLVE: Lowering<IrClause, Effects> = {
  head: 'exileOnResolve',
  id: 'lower.exileOnResolve',
  needs: ['effect:exileOnResolve', 'selector:triggerSubject'],
  lower(clause) {
    const noun = arg(clause, 'spell');
    if (noun?.kind !== 'noun' || noun.det !== 'triggerSubject') return failure(clause);
    // Rod of Absorption (CR 607.2a): the card is exiled with the permanent, for its linked ability, and not returned.
    const linked = arg(clause, 'linked');
    return {
      ok: true,
      value: [
        {
          kind: 'exileOnResolve',
          spell: { kind: 'triggerSubject' },
          ...(linked?.kind === 'flag' && linked.value ? { linked: true as const } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};
