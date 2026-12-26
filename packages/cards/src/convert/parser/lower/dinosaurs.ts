/**
 * Clause lowerings of stage P32 (D-145, D-147): doubling power and toughness, fights, revealing until a card of a kind, casting a card
 * without paying its mana cost and damage divided as the caster chooses. Same contract as effects.ts: each declares the engine features it
 * needs and is checked before it runs. The excess damage of trample is joined to the damage before it in `sentences.ts`.
 */
import type { Amount } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { lowerAmount } from './amounts';
import { amountArg, arg, type Effects, eachObject, failure, operand } from './clauses';
import { missingFeatures } from './features';
import { declareDividedTarget, lowerFilter, objectRefOf, objectSelectorOf } from './nouns';
import type { Lowering } from './types';

const isFlag = (a: ReturnType<typeof arg>, value: boolean): boolean =>
  a?.kind === 'flag' && a.value === value;

/**
 * "Double the power and toughness of each creature you control until end of turn" (CR 701.10, 611.2a): the engine's `modifyPt` whose stats
 * are the `affected` amounts, one continuous effect for each creature, worked out as the effect resolves; a stat the text does not name gets
 * nothing. The duration is "until end of turn".
 */
export const DOUBLE_PT: Lowering<IrClause, Effects> = {
  head: 'doublePt',
  id: 'lower.double-pt',
  needs: ['effect:modifyPt', 'amount:affected', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const power = arg(clause, 'power');
    const toughness = arg(clause, 'toughness');
    if (power?.kind !== 'flag' || toughness?.kind !== 'flag') return failure(clause);
    if (clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    // A spell's own `~` is the spell on the stack, which has no power to double.
    const objects = operand(clause, 'objects');
    if (objects?.kind === 'noun' && objects.det === 'self' && ctx.owner === 'spell') {
      return failure(clause);
    }
    return eachObject(
      clause,
      ctx,
      (selected) => ({
        kind: 'modifyPt',
        objects: selected,
        power: power.value ? { kind: 'affected', stat: 'power' } : 0,
        toughness: toughness.value ? { kind: 'affected', stat: 'toughness' } : 0,
        duration: 'untilEndOfTurn',
      }),
      'objects',
      { triggerSubject: true },
    );
  },
};

/**
 * "Target creature you control fights target creature you don't control" (CR 701.14): the engine's `fight` of two creatures (a target, `~` of
 * an ability, or "it"), each dealing damage equal to its power to the other.
 */
export const FIGHT: Lowering<IrClause, Effects> = {
  head: 'fight',
  id: 'lower.fight',
  needs: ['effect:fight'],
  lower(clause, ctx) {
    const fighter = operand(clause, 'fighters');
    const against = operand(clause, 'against');
    if (fighter?.kind !== 'noun' || against?.kind !== 'noun') return failure(clause);
    // "It" may be the permanent whose event caused the trigger ("Whenever a creature you control with flying enters, you may have it fight ...").
    const first = objectSelectorOf(fighter, ctx, { triggerSubject: true });
    if (!first.ok) return first;
    const second = objectSelectorOf(against, ctx);
    if (!second.ok) return second;
    // A spell's own `~` is the spell on the stack, which cannot fight.
    if (first.value.kind === 'thisSpell' || second.value.kind === 'thisSpell') {
      return failure(clause);
    }
    // "If that creature would die this turn, exile it instead" (Mawloc; CR 614.1a, 614.6): the creature fought is marked after the fight, whether or not it was dealt damage.
    if (arg(clause, 'exileIfDies') !== undefined) {
      if (second.value.kind !== 'target') return failure(clause);
      const blocked = missingFeatures(['effect:exileIfDiesThisTurn']);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          { kind: 'fight', fighters: first.value, against: second.value },
          { kind: 'exileIfDiesThisTurn', objects: second.value },
        ],
        rule: clause.rule,
      };
    }
    return {
      ok: true,
      value: [{ kind: 'fight', fighters: first.value, against: second.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "Each of those tokens fights a different one of those creatures" (CR 701.14, 608.2c, 608.2d): after an instruction that made a token
 * for each creature of a filter, the engine's `fight` of the tokens made (`moved`) against the creatures counted (`each`), the controller
 * choosing which one each token fights, a different one each time (`pairing`). Anything else before it leaves "those" with nothing to mean.
 */
export const FIGHT_PAIRS: Lowering<IrClause, Effects> = {
  head: 'fightPairs',
  id: 'lower.fight-pairs',
  needs: ['effect:fight', 'selector:moved', 'selector:each'],
  lower(clause, ctx) {
    const tokens = arg(clause, 'fighters');
    const creatures = arg(clause, 'against');
    const counted = ctx.createdPer;
    if (!isFlag(tokens, true) || !isFlag(creatures, true) || counted === null) {
      return failure(clause);
    }
    if (!(counted.types ?? []).includes('creature')) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'fight',
          fighters: { kind: 'moved' },
          against: { kind: 'each', filter: counted },
          pairing: 'differentChosen',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each opponent reveals cards from the top of their library until they reveal a land card, then puts those cards into their graveyard." (issue 102, Consuming Aberration, CR 701.20,
 * 101.4): the engine's `revealUntil` for each opponent, every card revealed going into its owner's graveyard. The kind describes a card in a library: no zone, controller or owner.
 */
export const REVEAL_UNTIL_EACH_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'revealUntilEachOpponent',
  id: 'lower.reveal-until-each-opponent',
  needs: ['effect:revealUntil', 'ability:revealUntilEachPlayer'],
  lower(clause) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'revealUntil',
          filter: filter.value,
          from: { kind: 'eachOpponent' },
          put: 'graveyard',
          rest: 'graveyard',
          perPlayer: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal cards from the top of your library until you reveal a land card. Put that card onto the battlefield tapped and the rest on the
 * bottom of your library in a random order." (CR 701.20, 401.4): the engine's `revealUntil`. The kind describes a card in a library: no
 * zone, controller or owner.
 */
export const REVEAL_UNTIL: Lowering<IrClause, Effects> = {
  head: 'revealUntil',
  id: 'lower.reveal-until',
  needs: ['effect:revealUntil', 'effect:enterAttacking', 'selector:moved'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    const to = arg(clause, 'to');
    if (card?.kind !== 'noun' || to?.kind !== 'zoneSpec') return failure(clause);
    if (to.zone !== 'battlefield' && to.zone !== 'hand') return failure(clause);
    // Fireflux Squad (CR 508.4): "tapped and attacking" joins the combat of the attack the trigger is about, so it reads only in the attack trigger of the permanent itself (as `moveToZone` of `effect.return-to-battlefield` does).
    const attacking = to.attacking === true;
    if (attacking && (to.zone !== 'battlefield' || to.tapped !== true || !ctx.selfAttackTrigger)) {
      return failure(clause);
    }
    // Bag of Tricks (CR 706.2, 202.3): "with mana value equal to the result": exactly the result of the die the text rolled before; without a roll before it it is no card of the text.
    const { manaValueIsDieResult, ...plain } = card.filter;
    const byResult = manaValueIsDieResult === true;
    if (byResult) {
      const blocked = missingFeatures([
        'amount:dieResult',
        'selector:manaValueAtMost',
        'selector:manaValueExact',
      ]);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: card.span, rule: clause.rule };
      if (ctx.dieSides === null) return failure(clause);
    }
    // Reality Scramble (CR 608.2h): "that permanent" is the one target of the text, which an earlier instruction put away; the engine reads its card types as it last existed.
    if (
      plain.sharesCardTypeWithTarget === true &&
      (ctx.targets.length !== 1 || ctx.targets[0]?.what.kind !== 'object')
    ) {
      return failure(clause);
    }
    const lowered = lowerFilter({ ...card, filter: withoutZone(plain) });
    if (!lowered.ok) return lowered;
    const filter = byResult
      ? {
          ...lowered.value,
          manaValueAtMost: { kind: 'dieResult' as const },
          manaValueExact: true as const,
        }
      : lowered.value;
    return {
      ok: true,
      value: [
        {
          kind: 'revealUntil',
          filter,
          put: to.zone,
          ...(to.tapped === true && to.zone === 'battlefield' ? { tapped: true as const } : {}),
          // Gamekeeper (CR 404.1): "put all other cards revealed this way into your graveyard".
          ...(arg(clause, 'rest') === undefined ? {} : { rest: 'graveyard' as const }),
        },
        ...(attacking
          ? [{ kind: 'enterAttacking' as const, objects: { kind: 'moved' as const } }]
          : []),
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal cards from the top of your library until you reveal a creature card for each wild vote. Put those creature cards onto the battlefield, then shuffle the rest into your
 * library." (issue 103, CR 701.20, 701.38b, 701.24): the engine's `revealUntil` with a `count` (the votes) and the rest left in the library, then a `shuffle` of the controller's
 * library. The second sentence must name the kind of the first in the plural.
 */
export const REVEAL_UNTIL_VOTES: Lowering<IrClause, Effects> = {
  head: 'revealUntilVotes',
  id: 'lower.reveal-until-votes',
  needs: ['effect:revealUntil', 'effect:shuffle', 'ability:revealUntilCount', 'amount:votesFor'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    const votes = arg(clause, 'count');
    const kind = arg(clause, 'kind');
    if (card?.kind !== 'noun' || votes?.kind !== 'votesFor' || kind?.kind !== 'name') {
      return failure(clause);
    }
    // "a creature card ... those creature cards": the same single type, nothing else asked of the card.
    const types = card.filter.types ?? [];
    if (types.length !== 1 || types[0] !== kind.name) return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = lowerAmount(votes, ctx, clause.rule);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'revealUntil',
          filter: filter.value,
          count: count.value,
          put: 'battlefield',
          rest: 'stay',
        },
        { kind: 'shuffle', player: { kind: 'you' } },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal cards from the top of your library until you reveal an Aura card. You may put that card onto the battlefield. If you don't, put it into your hand. Put the rest on the
 * bottom of your library in a random order." (D-659, CR 701.20, 303.4f, 608.2c): the engine's `revealUntil` that moves nothing (`put: 'none'`; the rest go to the bottom), then a `may`
 * move of the card found onto the battlefield (an Aura chooses what it enchants as it enters) and, when the player did not, a move of it into the hand.
 */
export const REVEAL_UNTIL_MAY_PUT: Lowering<IrClause, Effects> = {
  head: 'revealUntilMayPut',
  id: 'lower.reveal-until-may-put',
  needs: [
    'effect:revealUntil',
    'effect:may',
    'effect:conditional',
    'effect:moveToZone',
    'selector:moved',
  ],
  lower(clause) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, put: 'none' },
        {
          kind: 'may',
          effect: { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield' },
        },
        {
          kind: 'conditional',
          condition: { kind: 'not', term: { kind: 'didPrevious' } },
          effect: { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "You may cast a spell with mana value 5 or less from your hand without paying its mana cost", "You may play the exiled card without
 * paying its mana cost" (CR 608.2g, 118.9, 305.1): the engine's `castFree`, the controller choosing among the cards of their hand that
 * match (a `choose` selector) or taking the card a linked ability exiled; "play" lets a land be chosen too. Declining does nothing, which
 * the engine's effect already says, so the effect is not a `may` of its own.
 */
export const CAST_FREE: Lowering<IrClause, Effects> = {
  head: 'castFree',
  id: 'lower.cast-free',
  needs: ['effect:castFree'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const play = arg(clause, 'play');
    if (objects?.kind !== 'noun' || play?.kind !== 'flag') return failure(clause);
    // The cast is the controller's to decline: "you may cast ..." said by the sentence, or made optional by the "you may" of a triggered ability. "Cast a spell ..." alone is no offer.
    const written = arg(clause, 'mayWritten');
    if (written?.kind === 'flag' && !written.value && !clause.optional) return failure(clause);
    const playing = play.value ? { play: true as const } : {};
    // Issue 105 (Aetherflux Conduit): "any number of spells from your hand": asked again after each spell cast.
    const anyNumber = arg(clause, 'anyNumber')?.kind === 'flag';
    if (anyNumber) {
      if (objects.det !== 'a' || objects.filter.zone !== 'hand' || play.value) {
        return failure(clause);
      }
      const filter = lowerFilter(objects);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: [
          { kind: 'castFree', objects: { kind: 'choose', filter: filter.value }, max: 'any' },
        ],
        rule: clause.rule,
      };
    }
    if (objects.det === 'linkedExile') {
      // "you may play one of them" (Evercoat Ursine): "them" are the cards the intervening "if there are cards exiled with it" counted; without that condition they name nothing.
      const oneOfThem = arg(clause, 'oneOfThem')?.kind === 'flag';
      if (oneOfThem && !ctx.exiledWithCondition) return failure(clause);
      // D-664 (CR 701.20, 701.13, 608.2g): in the text of a spell "the exiled card" is the card the instruction before it exiled, there being no permanent for a linked
      // ability to belong to: "Reveal cards from the top of your library until you reveal a nonland card. Exile that card ... You may cast the exiled card without paying its mana cost."
      if (ctx.owner === 'spell' && ctx.lastEffectKind === 'revealUntil' && !play.value) {
        return {
          ok: true,
          value: [{ kind: 'castFree', objects: { kind: 'moved' } }],
          rule: clause.rule,
        };
      }
      const ref = objectRefOf(objects, ctx);
      if (!ref.ok) return ref;
      if (ref.value.kind !== 'linkedExile') return failure(clause);
      // River Song's Diary (CR 608.2d): "choose one of them at random. You may cast it": the game picks one of the cards the intervening "if" counted.
      const atRandom = arg(clause, 'atRandom')?.kind === 'flag';
      if (atRandom && (!oneOfThem || play.value)) return failure(clause);
      return {
        ok: true,
        value: [
          {
            kind: 'castFree',
            objects: ref.value,
            ...playing,
            ...(atRandom ? { atRandom: true as const } : {}),
          },
        ],
        rule: clause.rule,
      };
    }
    // Geode Golem (CR 608.2g, 903.8): "you may cast your commander from the command zone without paying its mana cost": the commander of the controller, cast with its tax.
    if (arg(clause, 'commandZone')?.kind === 'flag') {
      if (objects.det !== 'a' || objects.filter.commander !== 'yours' || play.value) {
        return failure(clause);
      }
      return {
        ok: true,
        value: [
          {
            kind: 'castFree',
            objects: { kind: 'choose', filter: { zone: 'command', commander: 'yours' } },
          },
        ],
        rule: clause.rule,
      };
    }
    if (objects.det !== 'a' || objects.filter.zone !== 'hand') return failure(clause);
    // "a spell with mana value X or less from your hand" (CR 107.3a, 202.3): the X announced for this spell, so only the text of a spell reads it.
    let subject = objects;
    let atMost: Amount | undefined;
    if (objects.filter.manaValueAtMostX === true) {
      // Epistolary Librarian: when the sentence defines X ("..., where X is the number of attacking creatures", CR 107.3c) that amount is read as the effect runs, in any ability.
      const defined = ctx.xIs;
      if (defined === null && ctx.owner !== 'spell') return failure(clause);
      const missing = missingFeatures(['selector:manaValueAtMost']);
      if (missing.length > 0) return failure(clause, missing);
      if (defined !== null) defined.used = true;
      const amount =
        defined === null
          ? lowerAmount({ kind: 'x', span: objects.span }, ctx, clause.rule)
          : (defined.lower?.() ?? lowerAmount(defined.amount, ctx, clause.rule));
      if (!amount.ok) return amount;
      atMost = amount.value;
      const { manaValueAtMostX: _x, ...rest } = objects.filter;
      void _x;
      subject = { ...objects, filter: rest };
    }
    // Arcane Endeavor (CR 202.3, 608.2h): "with mana value less than or equal to the other result": an amount read as the effect runs. In Search of Greatness: "with mana value
    // equal to 1 plus the greatest mana value among other permanents you control", exactly that amount (the engine's `manaValueExact`).
    const limitAmount = subject.filter.manaValueAtMostAmount;
    let exact = false;
    if (limitAmount !== undefined) {
      exact = subject.filter.manaValueExact === true;
      if (atMost !== undefined) return failure(clause);
      const missing = missingFeatures([
        'selector:manaValueAtMost',
        ...(exact ? (['selector:manaValueExact'] as const) : []),
      ]);
      if (missing.length > 0) return failure(clause, missing);
      const amount = lowerAmount(limitAmount, ctx, clause.rule);
      if (!amount.ok) return amount;
      atMost = amount.value;
      const { manaValueAtMostAmount: _limit, manaValueExact: _exact, ...rest } = subject.filter;
      void _limit;
      void _exact;
      subject = { ...subject, filter: rest };
    } else if (subject.filter.manaValueExact === true) {
      return failure(clause);
    }
    // "... with lesser mana value that shares a card type with it": "it" is the spell of the cast trigger the effect belongs to (CR 603.3d).
    let relative = false;
    if (subject.filter.lesserSharingTypeWithTriggerSpell === true) {
      if (!ctx.castTrigger) return failure(clause);
      const missing = missingFeatures(['selector:manaValueBelow', 'selector:sharesCardTypeWith']);
      if (missing.length > 0) return failure(clause, missing);
      const { lesserSharingTypeWithTriggerSpell: _lesser, ...rest } = subject.filter;
      void _lesser;
      subject = { ...subject, filter: rest };
      relative = true;
    }
    // Kellan, the Kid (issue 1148, CR 202.3, 603.3d): "a permanent spell with equal or lesser mana value": at most the mana value of the spell of the cast trigger.
    if (subject.filter.atMostTriggerSpellManaValue === true) {
      if (!ctx.castTrigger || atMost !== undefined) return failure(clause);
      const missing = missingFeatures(['selector:manaValueAtMost']);
      if (missing.length > 0) return failure(clause, missing);
      const { atMostTriggerSpellManaValue: _equal, ...rest } = subject.filter;
      void _equal;
      subject = { ...subject, filter: rest };
      atMost = { kind: 'manaValueOf', of: { kind: 'triggerSubject' } };
    }
    const filter = lowerFilter(subject);
    if (!filter.ok) return filter;
    const limited = {
      ...filter.value,
      ...(atMost === undefined ? {} : { manaValueAtMost: atMost }),
      ...(exact ? { manaValueExact: true as const } : {}),
      ...(relative
        ? {
            manaValueBelow: {
              kind: 'manaValueOf' as const,
              of: { kind: 'triggerSubject' as const },
            },
            sharesCardTypeWith: 'triggerSubject' as const,
          }
        : {}),
    };
    return {
      ok: true,
      value: [{ kind: 'castFree', objects: { kind: 'choose', filter: limited }, ...playing }],
      rule: clause.rule,
    };
  },
};

/**
 * "~ deals X damage divided as you choose among any number of target creatures, where X is the greatest power among creatures you control as
 * you cast this spell" (CR 601.2d, 120.3): the targets slot with `divide` (the total is read once, as the spell is cast or the ability is put on the
 * stack, CR 602.2b, 603.3d) and the engine's `dealDividedDamage` to it. A spell's own text or an activated or triggered ability; the total is a number
 * or an amount that reads the game then, never an announced X.
 */
export const DEAL_DIVIDED_DAMAGE: Lowering<IrClause, Effects> = {
  head: 'dealDividedDamage',
  id: 'lower.deal-divided-damage',
  needs: ['effect:dealDividedDamage', 'selector:target'],
  lower(clause, ctx) {
    const to = operand(clause, 'to');
    if (to?.kind !== 'noun' || to.det !== 'target') return failure(clause);
    // "it deals ...": the damage is dealt by the source of the ability (CR 113.7a), which is the one thing the engine's `dealDividedDamage` knows; an "it" that is
    // another object is refused.
    const source = arg(clause, 'source');
    if (source !== undefined && (source.kind !== 'noun' || source.ref !== 'self')) {
      return failure(clause);
    }
    ctx.readAsCast = true;
    let total: Amount;
    try {
      const amount = amountArg(clause, 'amount', ctx);
      if (!amount.ok) return amount;
      total = amount.value;
    } finally {
      ctx.readAsCast = false;
    }
    // CR 107.3a, 601.2b: the X a spell announces is known before its targets are chosen, so only a spell's own text divides it (the validation refuses an ability).
    if (
      typeof total === 'object' &&
      total !== null &&
      total.kind === 'x' &&
      ctx.owner !== 'spell'
    ) {
      return failure(clause);
    }
    // Ravenous Gigantotherium (CR 603.3d, 608.2h): "where X is its power", the power of the permanent with the ability as it is put on the stack.
    if (typeof total === 'object' && total !== null && total.kind === 'powerOf') {
      const blocked = missingFeatures(['ability:divideOwnPower']);
      if (blocked.length > 0) return failure(clause, blocked);
    }
    // "... deals X damage divided as you choose among up to X target creatures, where X is its power" (Ravenous Gigantotherium, CR 601.2d): the X of the number of targets is the X of the
    // damage, so "up to X" is no bound beyond the total (each target gets at least 1, so no more than X can be chosen, and none may be). A number of targets that is another X is not read.
    let divided = to;
    if (to.count?.kind === 'x' && to.upTo) {
      if (arg(clause, 'amount')?.kind !== 'x') return failure(clause);
      const { count: _count, ...bare } = to;
      void _count;
      divided = { ...bare, upTo: false, anyNumber: true };
    }
    const id = declareDividedTarget(divided, ctx, total);
    if (!id.ok) return id;
    return {
      ok: true,
      value: [{ kind: 'dealDividedDamage', to: { kind: 'target', id: id.value } }],
      rule: clause.rule,
    };
  },
};

/** "Prevent the next 5 damage ... to any number of targets, divided as you choose" (Angel of Salvation, CR 601.2d, 615.7). */
export const PREVENT_DIVIDED_DAMAGE: Lowering<IrClause, Effects> = {
  head: 'preventDividedDamage',
  id: 'lower.prevent-divided-damage',
  needs: ['effect:preventDividedDamage', 'selector:target'],
  lower(clause, ctx) {
    const to = operand(clause, 'to');
    const amount = arg(clause, 'amount');
    if (to?.kind !== 'noun' || to.det !== 'target' || amount?.kind !== 'number') {
      return failure(clause);
    }
    const id = declareDividedTarget(to, ctx, amount.value, false, true);
    if (!id.ok) return id;
    return {
      ok: true,
      value: [{ kind: 'preventDividedDamage', to: { kind: 'target', id: id.value } }],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield and attach Shifting Shadow to it, then put all other cards revealed this
 * way on the bottom of your library in a random order." (Shifting Shadow, CR 701.20, 401.4, 401.5, 701.3, 303.4f, 113.6): the engine's `revealUntil` that puts the card found onto the
 * battlefield (the rest go to the bottom in a random order, which touches nothing the attaching reads), then an `attach` of the permanent that gives the ability (`granter`) to the card
 * found (`moved`). Read only in an ability a static ability gives, where `granter` is a permanent (`validateCard` refuses it elsewhere).
 */
export const REVEAL_UNTIL_ATTACH: Lowering<IrClause, Effects> = {
  head: 'revealUntilAttach',
  id: 'lower.reveal-until-attach',
  needs: ['effect:revealUntil', 'effect:attach', 'selector:granter', 'selector:moved'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    const granter = arg(clause, 'granter');
    if (card?.kind !== 'noun' || granter?.kind !== 'noun' || granter.det !== 'granter') {
      return failure(clause);
    }
    if (ctx.owner !== 'ability' || ctx.selfGone) return failure(clause);
    const lowered = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!lowered.ok) return lowered;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: lowered.value, put: 'battlefield' },
        { kind: 'attach', object: { kind: 'granter' }, to: { kind: 'moved' } },
      ],
      rule: clause.rule,
    };
  },
};

export const DINOSAUR_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_UNTIL_EACH_OPPONENT,
  DOUBLE_PT,
  FIGHT,
  FIGHT_PAIRS,
  REVEAL_UNTIL,
  REVEAL_UNTIL_VOTES,
  REVEAL_UNTIL_MAY_PUT,
  REVEAL_UNTIL_ATTACH,
  CAST_FREE,
  DEAL_DIVIDED_DAMAGE,
  PREVENT_DIVIDED_DAMAGE,
];
