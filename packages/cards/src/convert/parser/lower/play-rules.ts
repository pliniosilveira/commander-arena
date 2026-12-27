/**
 * The four static abilities that change what a player may do in a turn (stage P24, D-125; ENGINE_VERSION 24):
 * "You may play an additional land on each of your turns." (CR 305.2), "You may look at the top card of your
 * library any time." (CR 401.5), "Creatures can't attack you unless their controller pays {2} for each creature
 * they control that's attacking you." (CR 508.1d, 508.1h) and "You may choose not to untap ~ during your untap
 * step." (CR 502.3). Each is one engine `static` ability, declared by its own `static:` feature; the attack tax
 * also names `cost:mana` (the engine pays it with the planner of every other payment, so a hybrid or Phyrexian
 * symbol is lowered too).
 */
import type { Ability, Amount } from '@commander-arena/engine';
import type { IrStaticEffect } from '../ir/types';
import { lowerAmount } from './amounts';
import { lowerCost } from './costs';
import { type FeatureRef, missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerContext, LowerResult } from './types';

type At = { readonly span: { start: number; end: number }; readonly rule: string };

/** The kinds of effect this file lowers. */
export type PlayRuleEffect = Extract<
  IrStaticEffect,
  {
    kind:
      | 'additionalLandDrops'
      | 'lookAtTopOfLibrary'
      | 'revealTopOfLibrary'
      | 'drawFromBottom'
      | 'playLandsFromTopOfLibrary'
      | 'playLandsFromGraveyard'
      | 'playFromExiledByYou'
      | 'graveyardPlayEachType'
      | 'playFromTopOnce'
      | 'activateAsThoughHaste'
      | 'loyaltyActivationLimit'
      | 'boastActivationLimit'
      | 'attackTax'
      | 'optionalUntap'
      | 'revealFirstDraw'
      | 'crewSaddleBonus'
      | 'blockTax'
      | 'untapInOthersStep';
  }
>;

export function isPlayRule(effect: IrStaticEffect): effect is PlayRuleEffect {
  return (
    effect.kind === 'additionalLandDrops' ||
    effect.kind === 'lookAtTopOfLibrary' ||
    effect.kind === 'revealTopOfLibrary' ||
    effect.kind === 'drawFromBottom' ||
    effect.kind === 'playLandsFromTopOfLibrary' ||
    effect.kind === 'playLandsFromGraveyard' ||
    effect.kind === 'playFromExiledByYou' ||
    effect.kind === 'graveyardPlayEachType' ||
    effect.kind === 'playFromTopOnce' ||
    effect.kind === 'activateAsThoughHaste' ||
    effect.kind === 'loyaltyActivationLimit' ||
    effect.kind === 'boastActivationLimit' ||
    effect.kind === 'attackTax' ||
    effect.kind === 'blockTax' ||
    effect.kind === 'optionalUntap' ||
    effect.kind === 'revealFirstDraw' ||
    effect.kind === 'crewSaddleBonus' ||
    effect.kind === 'untapInOthersStep'
  );
}

/** What the effect needs from the engine, whether or not it can be lowered. */
export function playRuleNeeds(effect: PlayRuleEffect): FeatureRef[] {
  switch (effect.kind) {
    case 'additionalLandDrops':
      return ['static:additionalLandDrops'];
    case 'lookAtTopOfLibrary':
      return ['static:lookAtTopOfLibrary'];
    case 'revealTopOfLibrary':
      return ['static:revealTopOfLibrary'];
    case 'drawFromBottom':
      return ['static:drawFromBottom'];
    case 'playLandsFromTopOfLibrary':
      return effect.alsoLook === true && effect.alsoCast === true
        ? [
            'static:lookAtTopOfLibrary',
            'static:playLandsFromTopOfLibrary',
            'static:castFromTopOfLibrary',
          ]
        : effect.alsoLook === true
          ? ['static:lookAtTopOfLibrary', 'static:playLandsFromTopOfLibrary']
          : effect.alsoCast === true
            ? ['static:playLandsFromTopOfLibrary', 'static:castFromTopOfLibrary']
            : effect.alsoCastForLife === true
              ? [
                  'static:playLandsFromTopOfLibrary',
                  'static:castOnceEachTurn',
                  'castAlternative:lifeForMana',
                ]
              : ['static:playLandsFromTopOfLibrary'];
    case 'playLandsFromGraveyard':
      return effect.alsoCastPermanents === true
        ? ['static:playLandsFromGraveyard', 'static:playFromGraveyardOnceEachTurn']
        : ['static:playLandsFromGraveyard'];
    case 'playFromExiledByYou':
      return effect.owned === true
        ? ['static:playFromExiledByYou', 'ability:playFromExiledOwned']
        : effect.notOwned === true
          ? ['static:playFromExiledByYou', 'ability:playFromExiledNotOwned', 'condition:yourTurn']
          : ['static:playFromExiledByYou'];
    case 'graveyardPlayEachType':
      return ['static:playFromGraveyardEachType'];
    case 'playFromTopOnce':
      return ['static:playFromLibraryTopOnceEachTurn'];
    case 'activateAsThoughHaste':
      return ['static:activateAsThoughHaste'];
    case 'loyaltyActivationLimit':
      return ['static:loyaltyActivationLimit'];
    case 'boastActivationLimit':
      return ['static:boastActivationLimit'];
    case 'attackTax':
      return ['static:attackTax', 'cost:mana'];
    // Stage P33 (D-150): "Creatures can't block unless their controller pays {1} for each of those creatures."
    case 'blockTax':
      return ['static:blockTax', 'cost:mana'];
    case 'optionalUntap':
      return ['static:optionalUntap'];
    case 'revealFirstDraw':
      return ['static:revealFirstDraw'];
    case 'crewSaddleBonus':
      return ['static:crewSaddleBonus'];
    case 'untapInOthersStep':
      return [
        'static:untapInOthersUntapStep',
        ...(effect.colors !== undefined && effect.colors.length > 1
          ? (['selector:anyOf'] as const)
          : []),
      ];
  }
}

/** The ability, or the failure naming what the engine lacks. A statement of one effect, no condition. */
export function lowerPlayRule(
  at: At,
  effect: PlayRuleEffect,
  ctx?: LowerContext,
): LowerResult<readonly Ability[]> {
  const needs: FeatureRef[] = ['ability:static', ...playRuleNeeds(effect)];
  const missing = missingFeatures(needs);
  if (missing.length > 0) return { ok: false, needs: missing, at: at.span, rule: at.rule };
  const ok = (value: Ability): LowerResult<readonly Ability[]> => ({
    ok: true,
    value: [value],
    rule: at.rule,
  });
  switch (effect.kind) {
    case 'additionalLandDrops':
      return ok({
        kind: 'static',
        static: {
          kind: 'additionalLandDrops',
          count: effect.count,
          ...(effect.eachPlayer === true ? { eachPlayer: true as const } : {}),
        },
      });
    case 'lookAtTopOfLibrary':
      return ok({ kind: 'static', static: { kind: 'lookAtTopOfLibrary' } });
    // "Play with the top card of your library revealed." (Oracle of Mul Daya, CR 401.5).
    case 'revealTopOfLibrary':
      return ok({ kind: 'static', static: { kind: 'revealTopOfLibrary' } });
    case 'drawFromBottom':
      return ok({ kind: 'static', static: { kind: 'drawFromBottom' } });
    // "You may play Forests from your graveyard." (Death Toll deck, group D, CR 305.1): the land cards of the named basic land type, or any land.
    case 'playLandsFromGraveyard': {
      const lands: Ability = {
        kind: 'static',
        static: {
          kind: 'playLandsFromGraveyard',
          lands:
            effect.landType === undefined
              ? { types: ['land'] }
              : { types: ['land'], subtypes: [effect.landType] },
        },
      };
      if (effect.alsoCastPermanents !== true) return ok(lands);
      // CR 110.4b, 601.2a: a permanent spell is one of the five permanent types; no "once during each of your turns".
      const spells: Ability = {
        kind: 'static',
        static: {
          kind: 'playFromGraveyardOnceEachTurn',
          cast: {
            anyOf: (['artifact', 'battle', 'creature', 'enchantment', 'planeswalker'] as const).map(
              (t) => ({ types: [t] }),
            ),
          },
          unlimited: true,
        },
      };
      return { ok: true, value: [lands, spells], rule: at.rule };
    }
    // "You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells." (Haldan, Avid Arcanist, CR 601.2a, 305.1, 609.4b).
    case 'playFromExiledByYou':
      return ok({
        kind: 'static',
        static:
          effect.owned === true
            ? // "You may play lands and cast spells from among cards you own in exile with croak counters on them." (Grolnok, the Omnivore, CR 601.2a, 305.1, 108.3): every spell, no mana rider.
              { kind: 'playFromExiledByYou', counter: effect.counter, owned: true, anySpell: true }
            : effect.notOwned === true
              ? // "... you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells." (Tinybones, Bauble Burglar, CR 108.3, 609.4b): every spell; the "During your turn" condition is added by the caller.
                {
                  kind: 'playFromExiledByYou',
                  counter: effect.counter,
                  notOwned: true,
                  anySpell: true,
                  anyManaType: true,
                }
              : { kind: 'playFromExiledByYou', counter: effect.counter, anyManaColor: true },
      });
    // "During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard." (Muldrotha, CR 601.2a, 305.1).
    case 'graveyardPlayEachType':
      return ok({ kind: 'static', static: { kind: 'playFromGraveyardEachType' } });
    // The Fourth Doctor (CR 700.6): a historic land or a historic spell from the top of the library, once a turn.
    case 'playFromTopOnce': {
      const historic = (land: boolean) =>
        lowerFilter({
          kind: 'noun',
          det: 'a',
          filter: { ...(land ? { types: ['land'] } : {}), historic: true, raw: 'historic' },
          upTo: false,
          plural: false,
          other: false,
          span: at.span,
          rule: at.rule,
        });
      const lands = historic(true);
      if (!lands.ok) return lands;
      const spells = historic(false);
      if (!spells.ok) return spells;
      return ok({
        kind: 'static',
        static: {
          kind: 'playFromLibraryTopOnceEachTurn',
          lands: lands.value,
          spells: spells.value,
          createsToken: effect.createsToken,
        },
      });
    }
    // "You may play lands from the top of your library." (Oracle of Mul Daya, CR 305.1, 401.5): any land card on top; with `alsoLook`, "You may look at the top card of your library any time" is in the same sentence (issue 345).
    case 'playLandsFromTopOfLibrary': {
      const play: Ability = { kind: 'static', static: { kind: 'playLandsFromTopOfLibrary' } };
      // Glarb, Calamity's Augur (CR 202.3, 601.3): "cast spells with mana value 4 or greater": the spells of the permission to cast; the land permission is for every land.
      if (effect.alsoCast === true && effect.castSpells !== undefined) {
        const spells = lowerFilter({
          kind: 'noun',
          det: 'a',
          filter: effect.castSpells,
          upTo: false,
          plural: true,
          other: false,
          span: at.span,
          rule: at.rule,
        });
        if (!spells.ok) return spells;
        let played: Ability = play;
        // Crystal Skull (CR 700.6): "historic lands".
        if (effect.lands !== undefined) {
          const lands = lowerFilter({
            kind: 'noun',
            det: 'a',
            filter: effect.lands,
            upTo: false,
            plural: true,
            other: false,
            span: at.span,
            rule: at.rule,
          });
          if (!lands.ok) return lands;
          played = {
            kind: 'static',
            static: { kind: 'playLandsFromTopOfLibrary', lands: lands.value },
          };
        }
        return {
          ok: true,
          value: [
            ...(effect.alsoLook === true
              ? [{ kind: 'static' as const, static: { kind: 'lookAtTopOfLibrary' as const } }]
              : []),
            played,
            { kind: 'static', static: { kind: 'castFromTopOfLibrary', spells: spells.value } },
          ],
          rule: at.rule,
        };
      }
      return {
        ok: true,
        value:
          effect.alsoLook === true
            ? [{ kind: 'static', static: { kind: 'lookAtTopOfLibrary' } }, play]
            : effect.alsoCast === true
              ? // "You may play lands and cast spells from the top of your library." (One with the Multiverse, CR 305.1, 601.3): both permissions, every spell.
                [play, { kind: 'static', static: { kind: 'castFromTopOfLibrary', spells: {} } }]
              : effect.alsoCastForLife === true
                ? // "... If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost." (Bolas's Citadel, CR 118.9, 119.4): the cast is for that alternative cost only.
                  [
                    play,
                    {
                      kind: 'static',
                      static: {
                        kind: 'castOnceEachTurn',
                        spells: {},
                        from: ['libraryTop'],
                        alternative: 'lifeForMana',
                        unlimited: true,
                      },
                    },
                  ]
                : [play],
        rule: at.rule,
      };
    }
    // "You may activate abilities of creatures you control as though those creatures had haste." (issue 345, CR 702.10b): the creatures of the controller.
    case 'activateAsThoughHaste':
      return ok({
        kind: 'static',
        static: {
          kind: 'activateAsThoughHaste',
          creatures: { types: ['creature'], controller: 'you' },
        },
      });
    // "You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once." (CR 606.3): the planeswalkers of the controller.
    case 'loyaltyActivationLimit':
      return ok({
        kind: 'static',
        static: {
          kind: 'loyaltyActivationLimit',
          planeswalkers: { types: ['planeswalker'], controller: 'you' },
          timesEachTurn: effect.timesEachTurn,
        },
      });
    // "Creatures you control can boast twice during each of your turns rather than once." (Birgi, CR 702.142a, 602.5b): the creatures of the controller, during the controller's turns.
    case 'boastActivationLimit':
      return ok({
        kind: 'static',
        static: {
          kind: 'boastActivationLimit',
          creatures: { types: ['creature'], controller: 'you' },
          timesEachTurn: effect.timesEachTurn,
          yourTurnsOnly: true,
        },
      });
    case 'optionalUntap':
      return ok({ kind: 'static', static: { kind: 'optionalUntap' } });
    // "You may reveal the first card you draw each turn as you draw it." (Inquisitor Eisenhorn, CR 701.20a): the permanent's controller.
    case 'revealFirstDraw':
      return ok({ kind: 'static', static: { kind: 'revealFirstDraw' } });
    // "~ saddles Mounts and crews Vehicles as though its power were 2 greater." (Galadriel deck group 3, CR 702.122a): the creature itself, a bonus to the power it counts for the cost.
    case 'crewSaddleBonus':
      return ok({ kind: 'static', static: { kind: 'crewSaddleBonus', amount: effect.amount } });
    case 'untapInOthersStep':
      // "Untap all creatures you control during each other player's untap step." (stage P68, D-229): the creatures of the controller.
      // "Untap ~ during each other player's untap step." (D-320): the permanent itself.
      return ok({
        kind: 'static',
        static:
          effect.self === true
            ? { kind: 'untapInOthersUntapStep', self: true }
            : {
                kind: 'untapInOthersUntapStep',
                what:
                  effect.permanents === true
                    ? { controller: 'you' }
                    : effect.artifacts === true
                      ? { types: ['artifact'], controller: 'you' }
                      : effect.colors !== undefined
                        ? // "green and/or blue creatures": a creature with at least one of the colors (CR 105.2), not all of them.
                          {
                            types: ['creature'],
                            controller: 'you',
                            anyOf: effect.colors.map((c) => ({ colors: [c] })),
                          }
                        : { types: ['creature'], controller: 'you' },
              },
      });
    case 'attackTax': {
      const cost = lowerCost(effect.cost, { hybrid: true });
      if (!cost.ok) return cost;
      // CR 508.1h, 118.12a (Sphere of Safety): "{X} for each of those creatures, where X is the number of enchantments you control".
      let times: Amount | undefined;
      if (effect.times !== undefined) {
        if (ctx === undefined) return { ok: false, needs: [], at: at.span, rule: at.rule };
        const lowered = lowerAmount(effect.times, ctx, at.rule);
        if (!lowered.ok) return lowered;
        times = lowered.value;
      }
      return ok({
        kind: 'static',
        static: {
          kind: 'attackTax',
          ...(times === undefined ? {} : { times }),
          cost: [cost.value],
          ...(effect.planeswalkers === true ? { planeswalkers: true as const } : {}),
          ...(effect.planeswalkersOnly === true ? { planeswalkersOnly: true as const } : {}),
          ...(effect.perCounter === true ? { perCounter: true as const } : {}),
        },
      });
    }
    case 'blockTax': {
      const cost = lowerCost(effect.cost, { hybrid: true });
      if (!cost.ok) return cost;
      return ok({
        kind: 'static',
        static: {
          kind: 'blockTax',
          cost: [cost.value],
          ...(effect.whileAttacking === true ? { whileAttacking: true as const } : {}),
        },
      });
    }
  }
}

/** Features the play-rule lowerings can name, for the dimension test. */
export const PLAY_RULE_NEEDS: readonly FeatureRef[] = [
  'static:additionalLandDrops',
  'static:lookAtTopOfLibrary',
  'static:revealTopOfLibrary',
  'static:drawFromBottom',
  'static:playLandsFromTopOfLibrary',
  'static:castOnceEachTurn',
  'castAlternative:lifeForMana',
  'static:playLandsFromGraveyard',
  'static:playFromExiledByYou',
  'static:playFromGraveyardEachType',
  'static:activateAsThoughHaste',
  'static:loyaltyActivationLimit',
  'static:boastActivationLimit',
  'static:attackTax',
  'static:blockTax',
  'static:optionalUntap',
  'static:revealFirstDraw',
  'static:crewSaddleBonus',
  'static:untapInOthersUntapStep',
];
