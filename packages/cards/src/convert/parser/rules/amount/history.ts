import { type Parser, pattern } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';

/** Counts use event-time characteristics, not objects currently on the battlefield or in a graveyard. */
export const HISTORY_VALUE: Parser<IrAmount> = (ctx, pos) => {
  // CR 119.3 (Willowdusk, Essence Seer): the larger of the two, tried before the plain gain it starts with.
  const larger = pattern(
    /the amount of life you gained this turn or the amount of life you lost this turn, whichever is greater(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (larger.ok) {
    return {
      ok: true,
      value: { kind: 'lifeGainedOrLostThisTurn', span: { start: pos, end: larger.pos } },
      pos: larger.pos,
    };
  }
  // CR 608.2c, 701.8 (Deadly Tempest): "each player loses life equal to the number of creatures they controlled that were destroyed this way": each player's own count.
  const destroyedOwn = pattern(
    /the number of creatures they controlled that were destroyed this way(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (destroyedOwn.ok) {
    return {
      ok: true,
      value: {
        kind: 'thisWay',
        what: 'destroyedCreaturesOfAffected',
        words: ['creature'],
        span: { start: pos, end: destroyedOwn.pos },
      },
      pos: destroyedOwn.pos,
    };
  }
  // CR 608.2c, 701.8 (Kaya's Wrath): "you gain life equal to the number of creatures you controlled that were destroyed this way": the controller's own count, tokens included.
  const destroyedYou = pattern(
    /the number of creatures you controlled that were destroyed this way(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (destroyedYou.ok) {
    return {
      ok: true,
      value: {
        kind: 'thisWay',
        what: 'destroyedOwnCreatures',
        words: ['creature'],
        span: { start: pos, end: destroyedYou.pos },
      },
      pos: destroyedYou.pos,
    };
  }
  // CR 119.3 (Betor, Greven, Predator Captain): the life the controller lost this turn ("you lost", "you've lost"), as "gained" below is the life gained.
  const lost = pattern(/the amount of life you(?:['’]ve| have)? lost this turn(?![\p{L}\p{N}])/iu)(
    ctx,
    pos,
  );
  if (lost.ok) {
    return {
      ok: true,
      value: { kind: 'controllerLifeLostThisTurn', span: { start: pos, end: lost.pos } },
      pos: lost.pos,
    };
  }
  const gain = pattern(/the amount of life you gained this turn(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (gain.ok) {
    return {
      ok: true,
      value: { kind: 'lifeGainedThisTurn', span: { start: pos, end: gain.pos } },
      pos: gain.pos,
    };
  }
  // Field-Tested Frying Pan (CR 119.9, 603.2): "whenever you gain life, ... where X is the amount of life you gained": the life of the event that caused the trigger (`triggerDamage`,
  // read only in the body of a life gain trigger, which the lowering checks), as opposed to the life gained over the whole turn above.
  const event = pattern(/the amount of life you gained(?! this turn)(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (event.ok) {
    return {
      ok: true,
      value: { kind: 'triggerDamage', life: true, span: { start: pos, end: event.pos } },
      pos: event.pos,
    };
  }
  // D-513 (Elminster, CR 701.22, 603.2): "where X is the number of cards looked at while scrying this way": the cards looked at by the scry that caused the trigger
  // (`triggerDamage`, read only in the body of a trigger of a scry, which the lowering checks).
  const scried = pattern(/the number of cards looked at while scrying this way(?![\p{L}\p{N}])/iu)(
    ctx,
    pos,
  );
  if (scried.ok) {
    return {
      ok: true,
      value: { kind: 'triggerDamage', scry: true, span: { start: pos, end: scried.pos } },
      pos: scried.pos,
    };
  }
  // The Wise Mothman (CR 701.17a, 603.2c): "where X is the number of nonland cards milled this way": the cards the instruction that caused the trigger milled, of the kind the words
  // name (`triggerDamage` with `milled`, read only in the body of a trigger of the same kind of cards milled, which the lowering checks).
  const milled = pattern(
    /the number of (?:(non)?(artifact|battle|creature|enchantment|land|planeswalker|instant|sorcery) )?cards milled this way(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (milled.ok) {
    const [, non, kind] = milled.value;
    return {
      ok: true,
      value: {
        kind: 'triggerDamage',
        milled: kind === undefined ? '' : `${non === undefined ? '' : 'non'}${kind.toLowerCase()}`,
        span: { start: pos, end: milled.pos },
      },
      pos: milled.pos,
    };
  }
  // D-638 (Prismari deck group 1, CR 601.2i): the spells the controller has cast this turn.
  const spells = pattern(
    /the number of (instant and sorcery )?spells you(?:['’]ve| have) cast( from anywhere other than your hand)? this turn(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (spells.ok) {
    return {
      ok: true,
      value: {
        kind: 'spellsCastThisTurn',
        ...(spells.value[1] === undefined ? {} : { ofTypes: ['instant', 'sorcery'] }),
        // Impending Flux (paradox, CR 601.2a): only the spells cast from a zone other than the hand.
        ...(spells.value[2] === undefined ? {} : { notFromHand: true as const }),
        span: { start: pos, end: spells.pos },
      },
      pos: spells.pos,
    };
  }
  // Magus of the Mind (CR 601.2i): the spells every player has cast this turn.
  const everyCast = pattern(/the number of spells cast this turn(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (everyCast.ok) {
    return {
      ok: true,
      value: {
        kind: 'spellsCastThisTurn',
        everySeat: true,
        span: { start: pos, end: everyCast.pos },
      },
      pos: everyCast.pos,
    };
  }
  // Issue 102 (Welcome the Dead, CR 404.1): the cards put into the controller's graveyard this turn from the hand and/or the library.
  const toGraveyard = pattern(
    /the number of cards that were put into your graveyard from your (hand or library|library or hand|hand|library) this turn(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (toGraveyard.ok) {
    const zones = (toGraveyard.value[1] ?? '').toLowerCase();
    return {
      ok: true,
      value: {
        kind: 'cardsToGraveyardThisTurn',
        from: zones === 'hand' ? ['hand'] : zones === 'library' ? ['library'] : ['hand', 'library'],
        span: { start: pos, end: toGraveyard.pos },
      },
      pos: toGraveyard.pos,
    };
  }
  // Fraying Sanity (CR 404.1, 303.4m): the cards put into the enchanted player's graveyard from anywhere this turn. Lowering refuses it unless the face is an Aura.
  const anywhere = pattern(
    /the number of cards put into their graveyard from anywhere this turn(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (anywhere.ok) {
    return {
      ok: true,
      value: {
        kind: 'cardsToGraveyardThisTurn',
        from: [],
        anywhere: 'enchantedPlayer',
        span: { start: pos, end: anywhere.pos },
      },
      pos: anywhere.pos,
    };
  }
  // Cruel Calculations (CR 404.1, 701.17): the cards put into a target player's graveyard from their library this turn.
  const toTargetGraveyard = pattern(
    /the number of cards that were put into (target (?:player|opponent))['’]s graveyard from their library this turn(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (toTargetGraveyard.ok) {
    const word = toTargetGraveyard.value[1] ?? '';
    const start = pos + 'the number of cards that were put into '.length;
    const of: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { player: /opponent$/iu.test(word) ? 'opponent' : 'any', raw: word },
      upTo: false,
      plural: false,
      other: false,
      span: { start, end: start + word.length },
      rule: 'noun.player',
    };
    return {
      ok: true,
      value: {
        kind: 'cardsToGraveyardThisTurn',
        from: ['library'],
        of,
        span: { start: pos, end: toTargetGraveyard.pos },
      },
      pos: toTargetGraveyard.pos,
    };
  }
  // D-646 (Prismari deck group 2, CR 202.3, 601.2i): the greatest mana value among the spells the controller has cast this turn.
  const greatest = pattern(
    /the greatest mana value among (instant and sorcery )?spells you(?:['’]ve| have) cast this turn(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (greatest.ok) {
    return {
      ok: true,
      value: {
        kind: 'greatestManaValueCast',
        ...(greatest.value[1] === undefined ? {} : { ofTypes: ['instant', 'sorcery'] }),
        span: { start: pos, end: greatest.pos },
      },
      pos: greatest.pos,
    };
  }
  // Call Forth the Tempest (CR 202.3, 601.2i): the sum over the spells cast this turn, "other" leaving out the resolving one.
  const total = pattern(
    /the total mana value of (other )?spells you(?:['’]ve| have) cast this turn(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (total.ok) {
    return {
      ok: true,
      value: {
        kind: 'totalManaValueCast',
        ...(total.value[1] === undefined ? {} : { otherThanThis: true as const }),
        span: { start: pos, end: total.pos },
      },
      pos: total.pos,
    };
  }
  // Grave Danger (issue 159, Liliana's Standard Bearer): "where X is the number of creatures that died under your control this turn".
  const died = pattern(
    /the number of creatures that died under your control this turn(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (died.ok) {
    return {
      ok: true,
      value: {
        kind: 'diedThisTurn',
        controller: 'you',
        types: ['creature'],
        span: { start: pos, end: died.pos },
      },
      pos: died.pos,
    };
  }
  // CR 700.4 (issue 101, Bone Devourer): "the number of creatures that died this turn" counts the creatures that died under any player's control, tokens too.
  const diedAny = pattern(/the number of creatures that died this turn(?![\p{L}\p{N}])/iu)(
    ctx,
    pos,
  );
  if (diedAny.ok) {
    return {
      ok: true,
      value: {
        kind: 'diedThisTurn',
        controller: 'any',
        types: ['creature'],
        span: { start: pos, end: diedAny.pos },
      },
      pos: diedAny.pos,
    };
  }
  // CR 111.1, 603.6a (issue 101, Thalisse): "the number of tokens you created this turn" counts the tokens that entered the battlefield under your control this turn (a token is created
  // as it is put onto the battlefield, so every token created is one that entered).
  const created = pattern(/the number of tokens you created this turn(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (created.ok) {
    return {
      ok: true,
      value: {
        kind: 'enteredThisTurn',
        controller: 'you',
        token: true,
        span: { start: pos, end: created.pos },
      },
      pos: created.pos,
    };
  }
  // Kinbinding (CR 400.7, 110.2): "the number of creatures that entered the battlefield under your control this turn" says the same count as "you had enter".
  const entries = pattern(
    /the number of (nontoken |token )?(creatures|permanents) (?:you had enter|that entered) the battlefield under your control this turn(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (!entries.ok) return entries;
  return {
    ok: true,
    value: {
      kind: 'enteredThisTurn',
      controller: 'you',
      ...(entries.value[2]?.toLowerCase() === 'creatures' ? { types: ['creature'] } : {}),
      ...(entries.value[1] === undefined
        ? {}
        : { token: entries.value[1].toLowerCase() === 'token ' }),
      span: { start: pos, end: entries.pos },
    },
    pos: entries.pos,
  };
};

export const AMOUNT_FOR_EACH_DIED = defineRule<IrAmount>({
  id: 'amount.for-each-died',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 700.4 (General)', 'CR 608.2c (Resolving Spells and Abilities)', 'CR 400.3 (General)'],
  examples: [
    'for each creature that died under your control this turn',
    'for each nontoken creature that died under your control this turn',
    'for each nontoken creature that died this turn',
    'for each creature that died this turn',
    'for each nontoken creature put into your graveyard from the battlefield this turn',
    'for each creature put into your graveyard from the battlefield this turn',
  ],
  rejects: [
    'for each token creature that died this turn',
    'for each token creature that died under your control this turn',
    'for each nontoken creature that died under your control last turn',
    'for each nontoken creature that died last turn',
    'for each creature that died under your control last turn',
    'for each creature that died under an opponent’s control this turn',
    'for each creature card that died under your control this turn',
    'for each token creature put into your graveyard from the battlefield this turn',
    'for each nontoken creature put into your graveyard this turn',
    "for each nontoken creature put into an opponent's graveyard from the battlefield this turn",
    'for each nontoken creature put into your graveyard from the battlefield last turn',
  ],
  parse: (ctx, pos) => {
    // Caller of the Claw (CR 400.3, 108.3, 111.7): "for each nontoken creature put into your graveyard from the battlefield this turn": the creatures the controller owned, whoever
    // controlled them as they died (a card goes to its owner's graveyard); a token that died is not counted.
    const owned = pattern(
      /for each (nontoken )?creature put into your graveyard from the battlefield this turn(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (owned.ok) {
      return {
        ok: true,
        value: {
          kind: 'diedThisTurn',
          controller: 'any',
          types: ['creature'],
          ...(owned.value[1] === undefined ? {} : { token: false }),
          intoYourGraveyard: true,
          span: { start: pos, end: owned.pos },
        },
        pos: owned.pos,
      };
    }
    // Vile Redeemer (issue 115, CR 700.4, 111.7): "for each nontoken creature that died under your control this turn": a token that died is not counted; a creature counts under
    // the control it had as it died, whoever owned it (the ruling).
    const r = pattern(
      /for each (nontoken )?creature that died under your control this turn(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (r.ok) {
      return {
        ok: true,
        value: {
          kind: 'diedThisTurn',
          controller: 'you',
          types: ['creature'],
          ...(r.value[1] === undefined ? {} : { token: false }),
          span: { start: pos, end: r.pos },
        },
        pos: r.pos,
      };
    }
    // CR 700.4: "for each nontoken creature that died this turn" counts the creatures that died under any player's control; a token that died is not counted.
    // "for each creature that died this turn" (Mahadi, Emporium Master) counts them all, tokens too (a token put into a graveyard died, CR 700.4, 111.7).
    const any = pattern(/for each (nontoken )?creature that died this turn(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!any.ok) return any;
    return {
      ok: true,
      value: {
        kind: 'diedThisTurn',
        controller: 'any',
        types: ['creature'],
        ...(any.value[1] === undefined ? {} : { token: false }),
        span: { start: pos, end: any.pos },
      },
      pos: any.pos,
    };
  },
});

/**
 * `amount.for-each-other-spell-cast`: "for each other instant and sorcery spell you've cast this turn" (Lock and Load, CR 601.2i, 608.2h): the spells the controller has cast so far this turn
 * of those types, counted as the effect resolves, not counting the spell that is resolving. Not read: spells of another type or of all types, another player's spells, "last turn".
 */
export const AMOUNT_FOR_EACH_OTHER_SPELL_CAST = defineRule<IrAmount>({
  id: 'amount.for-each-other-spell-cast',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 601.2i (Casting Spells)', 'CR 608.2h (Resolving Spells and Abilities)'],
  examples: [
    "for each other instant and sorcery spell you've cast this turn",
    'for each other instant and sorcery spell you have cast this turn',
    'for each other instant and sorcery spell you’ve cast this turn',
  ],
  rejects: [
    "for each instant and sorcery spell you've cast this turn",
    "for each other spell you've cast this turn",
    "for each other instant and sorcery spell you've cast",
    'for each other instant and sorcery spell an opponent has cast this turn',
    "for each other instant and sorcery spell you've cast last turn",
    "for each other creature spell you've cast this turn",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each other instant and sorcery spell you(?:['’]ve| have) cast this turn(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'spellsCastThisTurn',
        ofTypes: ['instant', 'sorcery'],
        otherThanThis: true,
        span: { start: pos, end: r.pos },
      },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-scried`: "for each card looked at while scrying this way" (Celeborn the Wise, CR 701.22, 603.2, 608.2c): the cards looked at by the scry that caused the trigger,
 * the same number as "where X is the number of cards looked at while scrying this way" (`triggerDamage` with `scry`, read only in the body of a trigger of a scry, which the lowering
 * checks). Not read: another count of cards, "each card looked at" with no "while scrying this way", "scried".
 */
export const AMOUNT_FOR_EACH_SCRIED = defineRule<IrAmount>({
  id: 'amount.for-each-scried',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 701.22 (Scry)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['for each card looked at while scrying this way'],
  rejects: [
    'for each card looked at',
    'for each card looked at while scrying',
    'for each card scried this way',
    'for each cards looked at while scrying this way',
    'for each card looked at while surveilling this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each card looked at while scrying this way(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'triggerDamage', scry: true, span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});
