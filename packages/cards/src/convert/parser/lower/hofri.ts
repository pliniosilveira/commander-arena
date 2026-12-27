/**
 * Lowerings of the Hofri Ghostforge deck (stage P68, D-229): the instructions the grammar reads for this deck that no other file lowers.
 */
import type {
  Ability,
  Amount,
  CardType,
  Color,
  Effect,
  ManaColor,
  ObjectFilter,
  TokenDefinition,
} from '@commander-arena/engine';
import type { IrAbility, IrClause, IrNoun, IrStaticEffect } from '../ir/types';
import {
  isGrantable,
  keywordKind,
  plainKeyword,
  type SimpleKeyword,
} from '../rules/keyword/vocabulary';
import { CREATURE_TYPES } from '../rules/noun/creature-types';
import { lowerAmount } from './amounts';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { type FeatureRef, missingFeatures } from './features';
import { colorLetter, lowerFilter, objectRefOf, playerSelectorOf } from './nouns';
import { lowerTokenAbility } from './tokens';
import type { LowerContext, LowerFailure, Lowering, LowerResult } from './types';

const COLORS: readonly (readonly [ManaColor, string])[] = [
  ['W', 'white'],
  ['U', 'blue'],
  ['B', 'black'],
  ['R', 'red'],
  ['G', 'green'],
];

/**
 * "Target player adds one mana of any color" (CR 106.1b, 605.3b): the player the noun names chooses one of the five colors (the engine's `chooseOne` with that
 * player as the chooser), and one mana of it goes into their pool (`addMana` for that player).
 */
const PLAYER_ADDS_MANA: Lowering<IrClause, Effects> = {
  head: 'addManaToPlayer',
  id: 'lower.player-adds-mana',
  needs: ['effect:chooseOne', 'effect:addMana', 'selector:target'],
  lower: (clause, ctx) => {
    const who = operand(clause, 'player');
    if (who === undefined || who.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who as IrNoun, ctx);
    if (!player.ok) return player;
    if (player.value.kind !== 'target') return failure(clause);
    const options = COLORS.map(([color, label]) => ({
      label,
      effect: {
        kind: 'addMana',
        mana: { kind: 'fixed', mana: [color] },
        player: player.value,
      } as Effect,
    }));
    return {
      ok: true,
      value: [{ kind: 'chooseOne', options, chooser: player.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "Copy ~ and may choose a new target for the copy" (CR 707.10, 707.10c): the engine's `copySpell` of the spell that is resolving. In "When you cast this spell, ..." (Malicious
 * Affliction) the ability is the spell's own and the spell is the one that was cast, the ability's `triggerSubject`.
 */
const COPY_THIS_SPELL: Lowering<IrClause, Effects> = {
  head: 'copyThisSpell',
  id: 'lower.copy-this-spell',
  needs: ['effect:copySpell', 'effect:may'],
  lower: (clause, ctx) => ({
    ok: true,
    value: [
      {
        kind: 'may',
        effect: {
          kind: 'copySpell',
          spell: { kind: ctx.selfCast ? 'triggerSubject' : 'thisSpell' },
          newTargets: 'may',
        },
      },
    ],
    rule: clause.rule,
  }),
};

/**
 * "It's a 1/1 Spirit creature with flying in addition to its other types" (CR 205.1b, 613.1d, 613.4b, 613.1f): the permanents the instruction before put onto the
 * battlefield (`moved`) get the types, the base power and toughness and the keywords for good (`setTypes` with `basePt`, `grantKeyword` for each).
 */
const BECOMES_IN_ADDITION: Lowering<IrClause, Effects> = {
  head: 'becomesInAddition',
  id: 'lower.becomes-in-addition',
  needs: ['effect:setTypes', 'effect:grantKeyword', 'selector:moved'],
  lower: (clause, ctx) => {
    const types = arg(clause, 'types');
    const pt = arg(clause, 'basePt');
    const words = arg(clause, 'keywords');
    if (types?.kind !== 'typeList' || types.additive !== true) return failure(clause);
    // Issue 159 (Grimoire of the Dead): "It's a black Zombie in addition to its other colors and types": the objects an instruction before it put onto the battlefield.
    if (types.colors !== undefined) {
      if (ctx.movedOnto === null || pt !== undefined) return failure(clause);
      // Ghouls' Night Out (CR 613.1f): "..., and they gain decayed": the keywords the same objects also gain, for good.
      const gained: SimpleKeyword[] = [];
      for (const name of words?.kind === 'keywordList' ? words.names : []) {
        const kind = keywordKind(name);
        if (kind === undefined || !isGrantable(kind)) return failure(clause);
        gained.push(kind);
      }
      if (words !== undefined && gained.length === 0) return failure(clause);
      if (!types.subtypes.every((t) => CREATURE_TYPES.has(t))) return failure(clause);
      const colors: Color[] = [];
      for (const word of types.colors) {
        const letter = colorLetter(word);
        if (letter === undefined) return failure(clause);
        colors.push(letter);
      }
      const objects = { kind: 'moved' } as const;
      return {
        ok: true,
        value: [
          { kind: 'setColors', objects, colors, additive: true, duration: 'permanent' },
          {
            kind: 'setTypes',
            objects,
            subtypes: [...types.subtypes],
            additive: true,
            duration: 'permanent',
          },
          ...gained.map(
            (kind): Effect => ({
              kind: 'grantKeyword',
              objects,
              keyword: plainKeyword(kind),
              duration: 'permanent',
            }),
          ),
        ],
        rule: clause.rule,
      };
    }
    const kinds: SimpleKeyword[] = [];
    for (const name of words?.kind === 'keywordList' ? words.names : []) {
      const kind = keywordKind(name);
      if (kind === undefined || !isGrantable(kind)) return failure(clause);
      kinds.push(kind);
    }
    const moved = { kind: 'moved' } as const;
    const effects: Effect[] = [
      {
        kind: 'setTypes',
        objects: moved,
        ...(types.subtypes.length === 0 ? {} : { subtypes: [...types.subtypes] }),
        // A base power and toughness go with the type creature (the engine's rule): "Each of them is a 1/1 Spirit" names a creature type, which only a creature has (CR 205.3d).
        ...(types.cardTypes !== undefined
          ? { types: types.cardTypes as CardType[] }
          : pt?.kind === 'basePt'
            ? { types: ['creature' as const] }
            : {}),
        additive: true,
        ...(pt?.kind === 'basePt' ? { basePt: { power: pt.power, toughness: pt.toughness } } : {}),
        duration: 'permanent',
      },
      ...kinds.map(
        (kind): Effect => ({
          kind: 'grantKeyword',
          objects: moved,
          keyword: plainKeyword(kind),
          duration: 'permanent',
        }),
      ),
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Destroy all creatures, then return a creature card put into a graveyard this way to the battlefield under your control." (issue 159, CR 608.2c, 400.7j): a `moveToZone` of a
 * `choose` among the cards the destroy before it put into graveyards (`fromMoved`), in any player's graveyard (`fromAnyGraveyard`). The clause before it must be a destroy.
 */
const RETURN_FROM_DESTROYED: Lowering<IrClause, Effects> = {
  head: 'returnFromDestroyed',
  id: 'lower.return-from-destroyed',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseAmongMoved'],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    const upTo = arg(clause, 'upTo');
    // "Into your graveyard" (Starfall Invocation): only the controller's own graveyard.
    const yours = arg(clause, 'yours') !== undefined;
    // "This way" is the destroy right before: after any other instruction it names something this lowering does not know (CR 608.2c). Or, since Danse Macabre, the sacrifice of
    // permanents earlier in the text with nothing moved since (`ctx.sacrificedEarlier`): the cards those permanents became in graveyards (CR 701.21a, 400.7j).
    const sacrificed = !ctx.destroyed && ctx.sacrificedEarlier;
    if (objects?.kind !== 'noun' || (!ctx.destroyed && !sacrificed)) return failure(clause);
    // "Up to two creature cards": none up to that many (CR 608.2d), only of the cards a sacrifice put into graveyards.
    if (upTo !== undefined && (upTo.kind !== 'number' || !sacrificed)) return failure(clause);
    if (sacrificed) {
      const blocked = missingFeatures(['ability:chooseAmongSacrificed']);
      if (blocked.length > 0) return failure(clause, blocked);
    }
    // "Return each card put into a graveyard this way" (Sorin, Lord of Innistrad; CR 608.2c): every card the destroy put there, so no choice: the choice is as large as the number
    // destroyed, which the engine runs without asking when every candidate fits (`runChooseMove`).
    const each = objects.det === 'each';
    if (each && (sacrificed || upTo !== undefined)) return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            // `controller` is what the validator asks of a choice; the engine reads the cards of every graveyard (`fromAnyGraveyard`).
            filter: { ...filter.value, zone: 'graveyard', controller: 'you' },
            ...(sacrificed ? { fromSacrificed: true as const } : { fromMoved: true as const }),
            ...(yours ? {} : { fromAnyGraveyard: true as const }),
            ...(each ? { count: { kind: 'thisWay' as const, what: 'destroyed' as const } } : {}),
            ...(upTo?.kind === 'number' ? { count: upTo.value, optional: true as const } : {}),
          },
          to: 'battlefield',
          controller: 'you',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each opponent attacking that player does the same." (issue 159, CR 508.6, 111.2; Curse of Verbosity: after "you draw a card" it is the same draw, for those players): the `createToken` the clause before it lowered to, for every opponent of the controller who
 * controls a creature attacking the player the trigger is about (`opponentsAttackingTriggerPlayer`). After any other clause "the same" names something this lowering does not know
 * (CR 608.2c).
 */
const ATTACKERS_DO_SAME: Lowering<IrClause, Effects> = {
  head: 'attackersDoSame',
  id: 'lower.attackers-do-same',
  needs: ['effect:createToken', 'effect:draw', 'effect:gainLife'],
  lower(clause, ctx) {
    const done = ctx.didForYou;
    if (done !== null) {
      return {
        ok: true,
        value: [{ ...done, player: { kind: 'opponentsAttackingTriggerPlayer' } }],
        rule: clause.rule,
      };
    }
    const token = ctx.createdToken;
    if (token === null) return failure(clause);
    return {
      ok: true,
      value: [{ ...token, controller: { kind: 'opponentsAttackingTriggerPlayer' } }],
      rule: clause.rule,
    };
  },
};

/**
 * "Create a token that's a copy of that creature, except it's a Spirit in addition to its other types and it has "When ~ leaves the battlefield, return the exiled card to its
 * owner's graveyard."" (CR 707.2, 707.9b): the engine's `createToken` of a copy of the creature the trigger is about (read from last-known information), with the creature type
 * and the ability the exceptions add, and the card the instruction before exiled as its linked exile.
 */
const CREATE_COPY_TOKEN: Lowering<IrClause, Effects> = {
  head: 'createCopyToken',
  id: 'lower.create-copy-token',
  needs: ['effect:createToken', 'selector:triggerSubject'],
  lower: (clause, ctx) => {
    const source = operand(clause, 'source');
    const quoted = clause.args.quoted;
    const types = arg(clause, 'types');
    if (source?.kind !== 'noun' || quoted?.kind !== 'quoted' || types?.kind !== 'typeList') {
      return failure(clause);
    }
    const ref = objectRefOf(source, ctx, { triggerSubject: true });
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'triggerSubject') return failure(clause);
    const ability = lowerTokenAbility(quoted, ['creature'], [...types.subtypes], ctx);
    if (!ability.ok) return ability;
    return {
      ok: true,
      value: [
        {
          kind: 'createToken',
          token: {
            kind: 'copyOf',
            object: ref.value,
            addSubtypes: [...types.subtypes],
            abilities: [ability.value],
            linkExiled: true,
          },
          count: 1,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top seven cards of your library. Put any number of nonland permanent cards with total mana value 4 or less from among them onto the battlefield. Put the
 * rest on the bottom of your library in a random order." (CR 401.2, 202.3): the engine's `lookAtTop` of the controller's library, any number of nonland permanent cards
 * (up to the number looked at) whose mana values add up to the limit, put onto the battlefield, the rest on the bottom in a random order.
 */
const LOOK_PUT_TOTAL: Lowering<IrClause, Effects> = {
  head: 'lookPutTotal',
  id: 'lower.look-put-total',
  needs: ['effect:lookAtTop', 'selector:anyOf'],
  lower: (clause) => {
    const count = arg(clause, 'count');
    const total = arg(clause, 'total');
    if (count?.kind !== 'number' || total?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: {
            filter: {
              anyOf: [
                { types: ['artifact'] },
                { types: ['creature'] },
                { types: ['enchantment'] },
                { types: ['planeswalker'] },
                { types: ['battle'] },
              ],
            },
            max: count.value,
            to: 'battlefield',
            totalManaValue: total.value,
          },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top seven cards of your library. Put up to two planeswalker cards from among them onto the battlefield. Put the rest on the bottom of your library in a random order."
 * (Deploy the Gatewatch; CR 401.2, 701.20): the engine's `lookAtTop` taking up to that many cards of the type onto the battlefield, the rest to the bottom in a random order.
 */
const LOOK_PUT_UP_TO: Lowering<IrClause, Effects> = {
  head: 'lookPutUpTo',
  id: 'lower.look-put-up-to',
  needs: ['effect:lookAtTop'],
  lower: (clause) => {
    const count = arg(clause, 'count');
    const most = arg(clause, 'most');
    const cardType = arg(clause, 'cardType');
    if (count?.kind !== 'number' || most?.kind !== 'number' || cardType?.kind !== 'keywordName') {
      return failure(clause);
    }
    const type = cardType.name;
    if (
      type !== 'artifact' &&
      type !== 'creature' &&
      type !== 'enchantment' &&
      type !== 'land' &&
      type !== 'planeswalker' &&
      type !== 'battle'
    ) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: { types: [type] }, max: most.value, to: 'battlefield' },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

type LookTake = Extract<Effect, { kind: 'lookAtTop' }>['take'] & object;

/**
 * "Look at the top five cards of your library. Put any number of permanent cards from among them onto the battlefield and the rest into your hand." (Genesis Ultimatum; CR 401.2,
 * 701.20): the engine's `lookAtTop` taking any number of the cards of the kind onto the battlefield, the rest into the hand.
 */
const LOOK_PUT_ANY_REST_HAND: Lowering<IrClause, Effects> = {
  head: 'lookPutAnyRestHand',
  id: 'lower.look-put-any-rest-hand',
  needs: ['effect:lookAtTop'],
  lower: (clause) => {
    const count = arg(clause, 'count');
    const cardType = arg(clause, 'cardType');
    if (count?.kind !== 'number' || cardType?.kind !== 'keywordName') return failure(clause);
    const type = cardType.name;
    const filter: LookTake['filter'] | undefined =
      type === 'permanent'
        ? {
            anyOf: [
              { types: ['artifact' as const] },
              { types: ['creature' as const] },
              { types: ['enchantment' as const] },
              { types: ['land' as const] },
              { types: ['planeswalker' as const] },
              { types: ['battle' as const] },
            ],
          }
        : type === 'artifact' ||
            type === 'creature' ||
            type === 'enchantment' ||
            type === 'land' ||
            type === 'planeswalker' ||
            type === 'battle'
          ? { types: [type] }
          : undefined;
    if (filter === undefined) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter, max: 1, any: true, to: 'battlefield' },
          rest: 'hand',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "The exiled card's owner creates an X/X blue Illusion creature token, where X is the mana value of the exiled card" (CR 607.2a, 111.2, 202.3): the owner of the card the
 * permanent exiled with its linked ability creates the token; its power and toughness are that card's mana value as the token is created.
 */
const CREATE_LINKED_EXILE_TOKEN: Lowering<IrClause, Effects> = {
  head: 'createLinkedExileToken',
  id: 'lower.create-linked-exile-token',
  needs: ['effect:createToken', 'token:custom'],
  lower: (clause) => {
    const token = arg(clause, 'token');
    if (token === undefined || token.kind !== 'token') return failure(clause);
    const colors: Color[] = [];
    for (const word of token.colors ?? []) {
      const letter = colorLetter(word);
      if (letter === undefined) return failure(clause);
      colors.push(letter);
    }
    const subtypes = [...(token.subtypes ?? [])];
    const definition: TokenDefinition = {
      name: subtypes.join(' '),
      manaCost: null,
      supertypes: [],
      types: ['creature'],
      subtypes,
      colors,
      power: 0,
      toughness: 0,
      loyalty: null,
      defense: null,
      oracleText: '',
      abilities: [],
    };
    const exiled = { kind: 'linkedExile' } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'createToken',
          token: { kind: 'custom', definition, ptAmount: { kind: 'manaValueOf', of: exiled } },
          count: 1,
          controller: { kind: 'ownerOf', of: exiled },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each player exiles a card from their graveyard. When one or more nonland cards are exiled this way, put that many +1/+1 counters on target attacking creature"
 * (CR 701.13, 603.12): the exile of every player and the reflexive ability that counts the nonland cards exiled, with its own target.
 */
const EACH_EXILES_THEN_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'eachExilesThenCounters',
  id: 'lower.each-exiles-then-counters',
  needs: ['effect:exileOwnGraveyardCard', 'effect:reflexive', 'effect:addCounters'],
  lower: (clause, ctx) => {
    const before = ctx.targets.length;
    const counters = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'addCounters',
        objects,
        counter: '+1/+1',
        count: { kind: 'thisWay', what: 'exiledNonland' },
      }),
      'objects',
      {},
    );
    if (!counters.ok) return counters;
    const own = ctx.targets.splice(before);
    const [only, ...more] = counters.value;
    if (only === undefined || more.length > 0) return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'exileOwnGraveyardCard', players: { kind: 'eachPlayer' } },
        {
          kind: 'reflexive',
          ifThisWay: 'exiledNonland',
          ...(own.length > 0 ? { targets: own } : {}),
          effect: only,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Exile target card from a graveyard. When a creature card is exiled this way, put a +1/+1 counter on target creature you control." (CR 701.13, 603.12): the exile and the
 * reflexive ability, with its own target.
 */
const EXILE_CARD_THEN_COUNTER: Lowering<IrClause, Effects> = {
  head: 'exileCardThenCounter',
  id: 'lower.exile-card-then-counter',
  needs: ['effect:exile', 'effect:reflexive', 'effect:addCounters'],
  lower: (clause, ctx) => {
    const exile = eachObject(clause, ctx, (objects) => ({ kind: 'exile', objects }), 'card', {});
    if (!exile.ok) return exile;
    const before = ctx.targets.length;
    const counters = eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'addCounters', objects, counter: '+1/+1', count: 1 }),
      'objects',
      {},
    );
    if (!counters.ok) return counters;
    const own = ctx.targets.splice(before);
    const [taken, ...others] = exile.value;
    const [only, ...more] = counters.value;
    if (taken === undefined || only === undefined || others.length > 0 || more.length > 0) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        taken,
        {
          kind: 'reflexive',
          ifThisWay: 'exiledCreatureCards',
          ...(own.length > 0 ? { targets: own } : {}),
          effect: only,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "For each player, you choose from among the permanents that player controls an artifact, a creature, ... Then each player sacrifices all other nonland permanents they
 * control" (CR 608.2d, 701.21a): the engine's `sparePermanents` with the card types in the order of the text.
 */
const SPARE_PERMANENTS: Lowering<IrClause, Effects> = {
  head: 'sparePermanents',
  id: 'lower.spare-permanents',
  needs: ['effect:sparePermanents'],
  lower: (clause) => {
    const types = arg(clause, 'types');
    if (types === undefined || types.kind !== 'typeList' || types.cardTypes === undefined) {
      return failure(clause);
    }
    // The Eternal Wanderer (CR 701.21a): "For each player, choose a creature that player controls. Each player sacrifices all creatures they control not chosen this way": the controller
    // chooses for every player, and only the creatures (the type chosen) are sacrificed.
    if (arg(clause, 'typesOnly')?.kind === 'flag') {
      return {
        ok: true,
        value: [{ kind: 'sparePermanents', types: types.cardTypes as CardType[], typesOnly: true }],
        rule: clause.rule,
      };
    }
    // D-484 (Liliana, Dreadhorde General): "Each opponent chooses a permanent they control of each permanent type and sacrifices the rest": each opponent chooses for themselves.
    const own = arg(clause, 'eachOpponent')?.kind === 'flag';
    // Promise of Loyalty (CR 122.1, 508.1a, 611.2b): "Each player puts a vow counter on a creature they control and sacrifices the rest. Each of those creatures can't attack you
    // or planeswalkers you control for as long as it has a vow counter on it": each player keeps one creature with the counter; only creatures are sacrificed.
    const counter = arg(clause, 'counter');
    // Cataclysmic Gearhulk (CR 701.21a): "each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then
    // sacrifices the rest": each player chooses for themselves among their nonland permanents, and the lands stay.
    if (arg(clause, 'eachPlayer')?.kind === 'flag' && arg(clause, 'nonland')?.kind === 'flag') {
      return {
        ok: true,
        value: [
          {
            kind: 'sparePermanents',
            types: types.cardTypes as CardType[],
            own: { players: { kind: 'eachPlayer' as const }, nonland: true },
          },
        ],
        rule: clause.rule,
      };
    }
    // Divine Reckoning (CR 101.4, 701.8): "Each player chooses a creature they control. Destroy the rest.": each player keeps one of the type; every other one is destroyed.
    if (arg(clause, 'eachPlayer')?.kind === 'flag' && arg(clause, 'destroy')?.kind === 'flag') {
      const blocked = missingFeatures(['ability:spareDestroysRest']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'sparePermanents',
            types: types.cardTypes as CardType[],
            own: { players: { kind: 'eachPlayer' as const }, typesOnly: true, destroy: true },
          },
        ],
        rule: clause.rule,
      };
    }
    if (arg(clause, 'eachPlayer')?.kind === 'flag') {
      if (counter === undefined || counter.kind !== 'counterSpec') return failure(clause);
      return {
        ok: true,
        value: [
          {
            kind: 'sparePermanents',
            types: types.cardTypes as CardType[],
            own: {
              players: { kind: 'eachPlayer' as const },
              typesOnly: true,
              counter: counter.name,
              cantAttackYou: true,
            },
          },
        ],
        rule: clause.rule,
      };
    }
    return {
      ok: true,
      value: [
        {
          kind: 'sparePermanents',
          types: types.cardTypes as CardType[],
          ...(own ? { own: { players: { kind: 'eachOpponent' as const } } } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

type GraveyardPlayStatic = Extract<IrStaticEffect, { kind: 'graveyardPlay' }>;

export function isGraveyardPlayStatic(effect: IrStaticEffect): effect is GraveyardPlayStatic {
  return effect.kind === 'graveyardPlay';
}

/**
 * "Once during each of your turns, you may play a land from your graveyard or cast a permanent spell with mana value 3 or less from your graveyard. If you do, it gains ..."
 * (CR 601.2a, 305.1): the engine's `playFromGraveyardOnceEachTurn`. The ability the permanent gains is lowered as the ability of a token is (the permanent it names is
 * "this permanent").
 */
export function lowerGraveyardPlayStatic(
  ability: Extract<IrAbility, { kind: 'static' }>,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  const fail = (needs: readonly FeatureRef[] = []): LowerFailure => ({
    ok: false,
    needs,
    at: ability.span,
    rule: ability.rule,
  });
  if (
    effect === undefined ||
    !isGraveyardPlayStatic(effect) ||
    more.length > 0 ||
    statement.subject.det !== 'you' ||
    statement.condition !== undefined ||
    statement.also !== undefined
  ) {
    return fail();
  }
  const blocked = missingFeatures(['ability:static', 'static:playFromGraveyardOnceEachTurn']);
  if (blocked.length > 0) return fail(blocked);
  let cast: ObjectFilter | undefined;
  if (effect.cast !== undefined) {
    const { zone, stackKind, ...described } = effect.cast;
    void zone;
    void stackKind;
    const lowered = lowerFilter({
      kind: 'noun',
      det: 'a',
      filter: described,
      upTo: false,
      plural: true,
      other: false,
      span: ability.span,
      rule: ability.rule,
    });
    if (!lowered.ok) return lowered;
    cast = lowered.value;
  }
  // The Eighth Doctor (CR 700.6): "a historic land".
  let lands: ObjectFilter | undefined;
  if (effect.lands !== undefined) {
    const { zone, stackKind, ...described } = effect.lands;
    void zone;
    void stackKind;
    const lowered = lowerFilter({
      kind: 'noun',
      det: 'a',
      filter: described,
      upTo: false,
      plural: false,
      other: false,
      span: ability.span,
      rule: ability.rule,
    });
    if (!lowered.ok) return lowered;
    lands = lowered.value;
  }
  // Exploration Broodship (CR 601.2b, 118.8): the permanent a spell cast this way sacrifices as an additional cost.
  let sacrifice: ObjectFilter | undefined;
  if (effect.sacrifice !== undefined) {
    const { zone, stackKind, ...described } = effect.sacrifice;
    void zone;
    void stackKind;
    const lowered = lowerFilter({
      kind: 'noun',
      det: 'a',
      filter: described,
      upTo: false,
      plural: false,
      other: false,
      span: ability.span,
      rule: ability.rule,
    });
    if (!lowered.ok) return lowered;
    sacrifice = lowered.value;
  }
  // Arcade Gannon (CR 202.3, 122.1): the amount the mana value of the spell is compared with, read as the spell is cast.
  let manaValueAtMost: Amount | undefined;
  if (effect.manaValueAtMost !== undefined) {
    const lowered = lowerAmount(effect.manaValueAtMost, ctx, ability.rule);
    if (!lowered.ok) return lowered;
    manaValueAtMost = lowered.value;
  }
  let gains: Ability | undefined;
  if (effect.gains !== undefined) {
    const own = lowerTokenAbility(effect.gains, [], [], ctx);
    if (!own.ok) return own;
    gains = own.value;
  }
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'playFromGraveyardOnceEachTurn',
          ...(cast === undefined ? {} : { cast }),
          ...(effect.land ? { land: true as const } : {}),
          ...(lands === undefined ? {} : { lands }),
          ...(effect.exileIfLeaves === true ? { exileIfLeaves: true as const } : {}),
          ...(effect.entersTapped ? { entersTapped: true as const } : {}),
          ...(gains === undefined ? {} : { gains }),
          ...(effect.exileOthers === undefined ? {} : { exileOthers: effect.exileOthers }),
          ...(sacrifice === undefined ? {} : { sacrifice }),
          ...(effect.putElsewhereThisTurn === true ? { putElsewhereThisTurn: true as const } : {}),
          ...(effect.milledThisTurn === true ? { milledThisTurn: true as const } : {}),
          ...(effect.exileInstead === true ? { exileInstead: true as const } : {}),
          ...(effect.unlimited === true ? { unlimited: true as const } : {}),
          ...(manaValueAtMost === undefined ? {} : { manaValueAtMost }),
        },
      },
    ],
    rule: ability.rule,
  };
}

/** "An opponent chooses one of the exiled cards. You put that card on the bottom of your library and return the other to the battlefield tapped" (CR 608.2d): the engine's `splitCostExiled`. */
const SPLIT_COST_EXILED: Lowering<IrClause, Effects> = {
  head: 'splitCostExiled',
  id: 'lower.split-cost-exiled',
  needs: ['effect:splitCostExiled'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'splitCostExiled', chosenTo: 'libraryBottom', otherTo: 'battlefieldTapped' }],
    rule: clause.rule,
  }),
};

/**
 * "You may have ~ become a copy of an artifact or creature card from among those cards until end of turn" (CR 707.2, 400.7): the engine's `becomeCopyOfCard` of the permanent
 * itself, in a `may` when the text says "you may". Only in a trigger about the cards that left a graveyard (`validateCard`).
 */
const BECOME_COPY_OF_CARDS: Lowering<IrClause, Effects> = {
  head: 'becomeCopyOfCards',
  id: 'lower.become-copy-of-cards',
  needs: ['effect:becomeCopyOfCard', 'effect:may'],
  lower: (clause) => {
    const may = arg(clause, 'may');
    const effect: Effect = {
      kind: 'becomeCopyOfCard',
      objects: { kind: 'this' },
      types: ['artifact', 'creature'],
      duration: 'untilEndOfTurn',
    };
    return {
      ok: true,
      value: [may?.kind === 'flag' && may.value ? { kind: 'may', effect } : effect],
      rule: clause.rule,
    };
  },
};

/** "Any number of other target creatures you control phase out" (CR 702.26): the engine's `phaseOut` of what the operand names. */
const PHASE_OUT: Lowering<IrClause, Effects> = {
  head: 'phaseOut',
  id: 'lower.phase-out',
  needs: ['effect:phaseOut'],
  lower: (clause, ctx) =>
    eachObject(clause, ctx, (objects) => ({ kind: 'phaseOut', objects }), 'objects', {}),
};

/** "Target creature phases out until ~ leaves the battlefield. Tap that creature as it phases in this way." (Oubliette, CR 702.26a, 610.3): `phaseOut` with `until` and `tappedWhenPhasedIn`. */
const PHASE_OUT_UNTIL_LEAVES: Lowering<IrClause, Effects> = {
  head: 'phaseOutUntilLeaves',
  id: 'lower.phase-out-until-leaves',
  needs: ['effect:phaseOut'],
  lower: (clause, ctx) =>
    eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'phaseOut',
        objects,
        until: 'sourceLeaves',
        tappedWhenPhasedIn: true,
      }),
      'objects',
      {},
    ),
};

/** "Level 2" (CR 716.2a): the engine's `gainLevel`, the effect of a class level bar. */
const GAIN_LEVEL: Lowering<IrClause, Effects> = {
  head: 'gainLevel',
  id: 'lower.gain-level',
  needs: ['effect:gainLevel'],
  lower: (clause) => {
    const level = arg(clause, 'level');
    if (level === undefined || level.kind !== 'number') return failure(clause);
    return { ok: true, value: [{ kind: 'gainLevel', level: level.value }], rule: clause.rule };
  },
};

/** "Exile a card from your graveyard at random. You may play the exiled card this turn" (CR 701.13, 601.2, 611.2a): `exileRandomFromGraveyard`, then `mayPlay` of what it exiled. */
const EXILE_RANDOM_AND_PLAY: Lowering<IrClause, Effects> = {
  head: 'exileRandomAndPlay',
  id: 'lower.exile-random-and-play',
  needs: ['effect:exileRandomFromGraveyard', 'effect:mayPlay'],
  lower: (clause) => ({
    ok: true,
    value: [
      { kind: 'exileRandomFromGraveyard' },
      { kind: 'mayPlay', objects: { kind: 'moved' }, lasts: 'endOfTurn' },
    ],
    rule: clause.rule,
  }),
};

export const HOFRI_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  GAIN_LEVEL,
  EXILE_RANDOM_AND_PLAY,
  PHASE_OUT,
  PHASE_OUT_UNTIL_LEAVES,
  BECOME_COPY_OF_CARDS,
  SPLIT_COST_EXILED,
  SPARE_PERMANENTS,
  EACH_EXILES_THEN_COUNTERS,
  EXILE_CARD_THEN_COUNTER,
  CREATE_LINKED_EXILE_TOKEN,
  LOOK_PUT_TOTAL,
  LOOK_PUT_UP_TO,
  LOOK_PUT_ANY_REST_HAND,
  CREATE_COPY_TOKEN,
  PLAYER_ADDS_MANA,
  COPY_THIS_SPELL,
  BECOMES_IN_ADDITION,
  RETURN_FROM_DESTROYED,
  ATTACKERS_DO_SAME,
];
