/**
 * Lowerings of the Peace Offering deck (issue 112): the offers to each player or each opponent and what is done for those who took them (Kwain, Itinerant Meddler; Tempt with Bunnies; Tempt
 * with Discovery; CR 101.4, 608.2d), Selvala, Explorer Returned's reveal (CR 701.20a, 608.2c) and Illusionist's Gambit's removal from combat (CR 506.4, 500.8).
 */
import type { Effect, ManaColor, ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectRefOf, playerSelectorOf } from './nouns';
import type { LowerContext, Lowering, LowerResult } from './types';

const MANA_COLORS: readonly string[] = ['W', 'U', 'B', 'R', 'G', 'C'];

/** A whole number of life the rule read. */
function lifeOf(clause: IrClause): number | null {
  const life = arg(clause, 'life');
  return life?.kind === 'number' && life.value > 0 ? life.value : null;
}

/**
 * "Each player may draw a card, then each player who drew a card this way gains 1 life." (Kwain, Itinerant Meddler; CR 101.4, 608.2d, 121.1): every player answers in turn order (the
 * engine's `playersMay` holds the answers until the last, then the draws happen); then the players who drew a card gain the life, each once. A player who accepted with an empty
 * library drew nothing and gains nothing.
 */
const PLAYERS_MAY_DRAW_THEN_DREW_GAIN: Lowering<IrClause, Effects> = {
  head: 'playersMayDrawThenDrewGain',
  id: 'lower.players-may-draw-then-drew-gain',
  needs: [
    'effect:playersMay',
    'effect:draw',
    'effect:gainLife',
    'selector:eachPlayer',
    'selector:actedThisWay',
  ],
  lower(clause) {
    const life = lifeOf(clause);
    if (life === null) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'playersMay',
          players: { kind: 'eachPlayer' },
          runsAs: 'chooser',
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
        { kind: 'gainLife', player: { kind: 'actedThisWay', act: 'drew' }, amount: life },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Then each opponent may draw a card and create a 1/1 white Rabbit creature token. For each opponent who does, you draw a card and you create a 1/1 white Rabbit creature token."
 * (Tempt with Bunnies; CR 101.4, 608.2d): the opponents decide in turn order, the effect happens for each who accepted (as that player: "you" is the player asked), and then it
 * happens for the controller once for each opponent who accepted (the Tempting offer rulings): a `playersMay` of `eachOpponent` and a `repeat` of `thisWay` `playersAccepted`.
 */
function opponentsMayForEachWhoDoes(
  lowerToken: (clause: IrClause, ctx: LowerContext) => LowerResult<Effects>,
): Lowering<IrClause, Effects> {
  return {
    head: 'opponentsMayDrawCreateForEachWhoDoes',
    id: 'lower.opponents-may-for-each-who-does',
    needs: [
      'effect:playersMay',
      'effect:repeat',
      'effect:draw',
      'effect:createToken',
      'selector:eachOpponent',
      'amount:thisWay',
    ],
    lower(clause, ctx) {
      const made: Effect[] = [];
      for (const name of ['token', 'bonus'] as const) {
        const token = arg(clause, name);
        if (token?.kind !== 'token') return failure(clause);
        const lowered = lowerToken({ ...clause, verb: 'createToken', args: { token } }, ctx);
        if (!lowered.ok) return lowered;
        const [only, ...rest] = lowered.value;
        // The token goes to the player who creates it ("you"), never to a player the words name.
        if (only?.kind !== 'createToken' || rest.length > 0 || only.controller !== undefined) {
          return failure(clause);
        }
        made.push(only);
      }
      const [offered, given] = made;
      if (offered === undefined || given === undefined) return failure(clause);
      const draw: Effect = { kind: 'draw', player: { kind: 'you' }, count: 1 };
      return {
        ok: true,
        value: [
          {
            kind: 'playersMay',
            players: { kind: 'eachOpponent' },
            runsAs: 'chooser',
            effect: { kind: 'sequence', effects: [draw, offered] },
          },
          {
            kind: 'repeat',
            times: { kind: 'thisWay', what: 'playersAccepted' },
            effect: { kind: 'sequence', effects: [draw, given] },
          },
        ],
        rule: clause.rule,
      };
    },
  };
}

/**
 * "Each opponent may search their library for a land card and put it onto the battlefield. For each opponent who searches a library this way, search your library for a land card and put
 * it onto the battlefield. Then each player who searched a library this way shuffles." (Tempt with Discovery; CR 101.4, 701.23, 701.24): the opponents decide in turn order and those who
 * accept search together (`search` of `eachOpponent`, `optional`, CR 701.23i); the controller searches once for each of them (the number of opponents of `actedThisWay` `searched`); then
 * every player who searched shuffles their library, once. No search shuffles on its own.
 */
const OPPONENTS_MAY_SEARCH_FOR_EACH_WHO_SEARCHES: Lowering<IrClause, Effects> = {
  head: 'opponentsMaySearchForEachWhoSearches',
  id: 'lower.opponents-may-search-for-each-who-searches',
  needs: [
    'effect:search',
    'effect:repeat',
    'effect:shuffle',
    'selector:eachOpponent',
    'selector:actedThisWay',
    'amount:playerCount',
    'searchDestination:battlefield',
  ],
  lower(clause) {
    const basic = arg(clause, 'basic');
    if (basic?.kind !== 'flag') return failure(clause);
    const filter: ObjectFilter = {
      types: ['land'],
      ...(basic.value ? { supertypes: ['basic'] } : {}),
    };
    const search = (player: 'you' | 'eachOpponent', optional: boolean): Effect => ({
      kind: 'search',
      player: { kind: player },
      ...(optional ? { optional: true as const } : {}),
      filter,
      max: 1,
      destinations: [{ zone: 'battlefield', count: 1 }],
      reveal: false,
      shuffle: false,
    });
    const searched = { kind: 'actedThisWay', act: 'searched' } as const;
    return {
      ok: true,
      value: [
        search('eachOpponent', true),
        {
          kind: 'repeat',
          times: { kind: 'playerCount', of: { ...searched, of: { kind: 'eachOpponent' } } },
          effect: search('you', false),
        },
        { kind: 'shuffle', player: searched },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each opponent may put a +1/+1 counter on each creature they control. For each opponent who does, put a +1/+1 counter on each creature you control." (Tempt with Glory; CR 101.4,
 * 608.2d, 122.1; the 2013-10-17 rulings): the opponents decide in turn order, each who accepts puts the counters on their own creatures (the creatures of the player asked), and then the
 * controller does it once for each of them.
 */
const TEMPTING_OFFER_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'temptingOfferCounters',
  id: 'lower.tempting-offer-counters',
  needs: [
    'effect:playersMay',
    'effect:repeat',
    'effect:addCounters',
    'selector:eachOpponent',
    'selector:each',
    'amount:thisWay',
  ],
  lower(clause) {
    const counters: Effect = {
      kind: 'addCounters',
      objects: {
        kind: 'each',
        filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
      },
      counter: '+1/+1',
      count: 1,
    };
    return {
      ok: true,
      value: [
        {
          kind: 'playersMay',
          players: { kind: 'eachOpponent' },
          runsAs: 'chooser',
          effect: counters,
        },
        { kind: 'repeat', times: { kind: 'thisWay', what: 'playersAccepted' }, effect: counters },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each player reveals the top card of their library. For each nonland card revealed this way, add {G} and you gain 1 life. Then each player draws a card." (Selvala, Explorer Returned;
 * CR 701.20a, 608.2c, 106.4, 121.1): the engine's `revealTopBranches` of every player, one branch for the cards that are not lands, done by the controller (`asController`), then a draw
 * of every player. The mana stays in the controller's pool as any mana does (CR 106.4).
 */
const REVEAL_EACH_MANA_LIFE_THEN_DRAW: Lowering<IrClause, Effects> = {
  head: 'revealEachManaLifeThenDraw',
  id: 'lower.reveal-each-mana-life-then-draw',
  needs: [
    'effect:revealTopBranches',
    'effect:addMana',
    'effect:gainLife',
    'effect:draw',
    'selector:eachPlayer',
  ],
  lower(clause) {
    const mana = arg(clause, 'mana');
    const life = lifeOf(clause);
    if (mana?.kind !== 'manaSpec' || mana.what.kind !== 'symbols' || life === null) {
      return failure(clause);
    }
    const symbols = mana.what.symbols.filter((s): s is ManaColor => MANA_COLORS.includes(s));
    if (symbols.length === 0 || symbols.length !== mana.what.symbols.length) return failure(clause);
    const everyone = { kind: 'eachPlayer' } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'revealTopBranches',
          player: everyone,
          branches: [
            {
              ifMatches: { notTypes: ['land'] },
              asController: true,
              onMatch: {
                kind: 'sequence',
                effects: [
                  { kind: 'addMana', mana: { kind: 'fixed', mana: [...symbols] } },
                  { kind: 'gainLife', player: { kind: 'you' }, amount: life },
                ],
              },
            },
          ],
        },
        { kind: 'draw', player: everyone, count: 1 },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Remove all attacking creatures from combat and untap them. After this phase, there is an additional combat phase. Each of those creatures attacks that combat if able. They can't
 * attack you or planeswalkers you control that combat." (Illusionist's Gambit; CR 506.4, 608.2c, 500.8, 508.1c, 508.1d): the attackers leave combat and untap ("them": the creatures
 * really removed, `removedFromCombat`), and one more combat phase binds those same creatures (`extraCombat.those`, fixed as the spell resolves) for that combat only.
 */
const REMOVE_ATTACKERS_ATTACK_AGAIN: Lowering<IrClause, Effects> = {
  head: 'removeAttackersAttackAgain',
  id: 'lower.remove-attackers-attack-again',
  needs: [
    'effect:removeFromCombat',
    'effect:untap',
    'effect:extraCombat',
    'selector:each',
    'selector:removedFromCombat',
  ],
  lower(clause) {
    const them = { kind: 'removedFromCombat' } as const;
    return {
      ok: true,
      value: [
        { kind: 'removeFromCombat', objects: { kind: 'each', filter: { attacking: true } } },
        { kind: 'untap', objects: them },
        { kind: 'extraCombat', those: { objects: them, attackIfAble: true, cantAttackYou: true } },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose target instant or sorcery spell. Each opponent may copy that spell and may choose new targets for the copy they control. You copy that spell once plus an additional time for each
 * opponent who copied the spell this way. You may choose new targets for the copies you control." (Tempt with Mayhem; CR 101.4, 608.2d, 707.10, 707.10c): the opponents decide in turn order
 * (`playersMay` of `eachOpponent`, run as the player asked, whose effect is the copy of the spell with `copier` `chooser`: the copy is theirs and they choose its new targets); then the controller
 * copies the spell once plus once for each opponent who accepted (`count` of one plus `thisWay` `playersAccepted`), choosing new targets for each copy.
 */
const TEMPTING_OFFER_COPY_SPELL: Lowering<IrClause, Effects> = {
  head: 'temptingOfferCopySpell',
  id: 'lower.tempting-offer-copy-spell',
  needs: [
    'effect:playersMay',
    'effect:copySpell',
    'selector:copyChooser',
    'selector:eachOpponent',
    'selector:target',
    'amount:thisWay',
  ],
  lower(clause, ctx) {
    const noun = arg(clause, 'spell');
    if (noun?.kind !== 'noun' || noun.det !== 'target') return failure(clause);
    const ref = objectRefOf(noun, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    const spell = ref.value;
    return {
      ok: true,
      value: [
        {
          kind: 'playersMay',
          players: { kind: 'eachOpponent' },
          runsAs: 'chooser',
          effect: { kind: 'copySpell', spell, newTargets: 'may', copier: 'chooser' },
        },
        {
          kind: 'copySpell',
          spell,
          newTargets: 'may',
          count: {
            kind: 'sum',
            of: [1, { kind: 'thisWay', what: 'playersAccepted' }],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "..., choose one of those permanents. Copy that spell. The copy targets the chosen permanent." (Exterminator Magmarch; CR 707.10, 707.10e, 115.3): the engine's `copySpell` of the spell of the
 * cast trigger with `chooseOne`: the controller chooses one nonland permanent of an opponent other than the one who controls what the spell targets, that the spell could target, and the copy
 * has it as its target. The cast trigger of the controller about a spell that targets only a permanent an opponent controls is checked by the lowering of the trigger.
 */
const COPY_CHOOSE_ONE: Lowering<IrClause, Effects> = {
  head: 'copyChooseOne',
  id: 'lower.copy-choose-one',
  needs: ['effect:copySpell', 'selector:copyChooseOne', 'selector:triggerSubject'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'copySpell',
          spell: { kind: 'triggerSubject' },
          newTargets: 'no',
          chooseOne: {
            filter: { notTypes: ['land'], controller: 'opponent' },
            exceptTargetController: true,
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Up to one target opponent may also copy that spell. They may choose new targets for that copy." (Parnesse, the Subtle Brush; CR 707.10, 707.10c, 115.1): the chosen opponent, if any, decides
 * whether to copy the spell of the cast trigger; the copy is theirs and they choose its new targets (`playersMay` of the target, run as the player asked, with `copier` `chooser`).
 */
const TARGET_OPPONENT_MAY_COPY_THAT_SPELL: Lowering<IrClause, Effects> = {
  head: 'opponentMayCopyThatSpell',
  id: 'lower.target-opponent-may-copy-that-spell',
  needs: [
    'effect:playersMay',
    'effect:copySpell',
    'selector:copyChooser',
    'selector:target',
    'selector:triggerSubject',
  ],
  lower(clause, ctx) {
    const noun = arg(clause, 'player');
    if (noun?.kind !== 'noun') return failure(clause);
    const players = playerSelectorOf(noun, ctx);
    if (!players.ok) return players;
    return {
      ok: true,
      value: [
        {
          kind: 'playersMay',
          players: players.value,
          runsAs: 'chooser',
          effect: {
            kind: 'copySpell',
            spell: { kind: 'triggerSubject' },
            newTargets: 'may',
            copier: 'chooser',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export function peaceOfferingLowerings(
  lowerToken: (clause: IrClause, ctx: LowerContext) => LowerResult<Effects>,
): readonly Lowering<IrClause, Effects>[] {
  return [
    PLAYERS_MAY_DRAW_THEN_DREW_GAIN,
    opponentsMayForEachWhoDoes(lowerToken),
    OPPONENTS_MAY_SEARCH_FOR_EACH_WHO_SEARCHES,
    REVEAL_EACH_MANA_LIFE_THEN_DRAW,
    REMOVE_ATTACKERS_ATTACK_AGAIN,
    TEMPTING_OFFER_COPY_SPELL,
    TARGET_OPPONENT_MAY_COPY_THAT_SPELL,
    TEMPTING_OFFER_COUNTERS,
    COPY_CHOOSE_ONE,
  ];
}
