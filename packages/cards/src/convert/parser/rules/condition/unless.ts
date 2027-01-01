/**
 * The "unless" of an instruction whose player pays a cost to stop it (stage P18, D-111, CR 118.12):
 * "draw a card unless that player pays {1}", "sacrifice ~ unless you pay {U}". The sentence rules attach
 * it to the one clause it follows (`IrClause.condition`, kind `unlessPays`); the instruction runs unless
 * the player pays, with a player who cannot pay never asked (CR 118.12a, 118.3). Only a mana cost is
 * read: a cost with {X} (CR 107.3j: no X in a triggered ability), "pays 2 life", "discards a card",
 * "any opponent may pay" and a payer who chooses among costs are not.
 */
import { choice, literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrCondition, IrCost, IrNoun } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';

/** The player who pays: a pronoun the binding pass resolves ("that player", "they") or "you". */
const PAYER = choice(
  // CR 109.4, 118.12 (Kazuul): "unless that creature's controller pays {3}", the controller of an object the text named, bound by the binding pass.
  map(
    sequence(family<IrNoun>('noun', { only: ['noun.its-controller'] }), literal(' pays ')),
    ([who]): IrNoun => who,
  ),
  map(spanned(literal('that player pays ')), ({ span }): IrNoun => anaphor(span, 'that player')),
  map(spanned(literal('they pay ')), ({ span }): IrNoun => anaphor(span, 'they')),
  map(
    spanned(literal('you pay ')),
    ({ span }): IrNoun => ({
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: span.start, end: span.start + 'you'.length },
      rule: 'condition.unless-pays',
    }),
  ),
);

/** What follows the number in "unless you discard a card at random / a land card / a card" (CR 701.9). */
type DiscardKind = { readonly random?: true; readonly type?: string };

function anaphor(span: { start: number; end: number }, raw: string): IrNoun {
  return {
    kind: 'noun',
    det: 'anaphor',
    filter: { raw },
    upTo: false,
    plural: false,
    other: false,
    span: { start: span.start, end: span.start + raw.length },
    rule: 'condition.unless-pays',
  };
}

/** `condition.unless-pays`: "unless that player pays {1}", "unless they pay {2}", "unless you pay {U}". */
export const CONDITION_UNLESS_PAYS = defineRule<IrCondition>({
  id: 'condition.unless-pays',
  family: 'condition',
  leading: ['unless'],
  cites: [
    'CR 118.12 (Costs)',
    'CR 118.12a (Costs)',
    'CR 118.3 (Costs)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'unless that player pays {1}',
    'unless that player pays {4}',
    'unless they pay {2}',
    'unless you pay {U}',
    'unless you pay {1}{G}',
    // Kazuul (CR 109.4, 118.12): the controller of the creature the trigger is about pays.
    "unless that creature's controller pays {3}",
    'unless its controller pays {1}',
    // Stage P51 (D-209, CR 107.14): energy counters.
    'unless you pay {E}{E}',
    'unless you pay {E}',
    // Nazgûl Battle-Mace (CR 119.4, 118.3): a payment of life.
    'unless that player pays 3 life',
    'unless you pay 2 life',
    "unless that creature's controller pays {3}",
    // Gitrog Monster (CR 701.21a, 118.12a): a permanent sacrificed to stop the instruction.
    'unless you sacrifice a land',
    'unless you sacrifice a creature',
    // Apocalypse Demon, Cosmic Larva, Hecatomb (CR 701.21a, 118.3, 118.12a): another creature, or two or more permanents of a kind, never the permanent itself.
    'unless you sacrifice another creature',
    'unless you sacrifice two lands',
    'unless you sacrifice four creatures',
    'unless you sacrifice two Mountains',
    // Mogis, God of Slaughter (CR 701.21a, 118.12a): the player the trigger is about sacrifices a permanent of their choice.
    'unless they sacrifice a creature of their choice',
    'unless they sacrifice a creature',
    'unless that player sacrifices a creature',
    'unless that player sacrifices a land of their choice',
    // Bellowing Mauler (CR 101.4, 118.12a): each player of a group answers for themselves.
    'unless they sacrifice a nontoken creature of their choice',
    // Indulgent Tormentor (CR 118.12a, 115.1): a target player or opponent, who may pay life instead.
    'unless target opponent sacrifices a creature of their choice or pays 3 life',
    'unless target player sacrifices a creature',
    'unless they sacrifice a creature or pay 2 life',
    'unless that player sacrifices a land or pays 1 life',
    // Torment of Hailfire (CR 118.12a, 701.9): or a card of the hand.
    'unless that player sacrifices a nonland permanent of their choice or discards a card',
    'unless they sacrifice a creature or discard a card',
    // Enchanter's Bane: the permanent the instruction named.
    'unless that player sacrifices it',
    // Painful Quandary (CR 701.9, 118.12a): the player the instruction was said of discards a card of their choice.
    'unless they discard a card',
    'unless that player discards a card',
    'unless they discard two cards',
    // Balduvian Horde, Fallow Wurm, Hidden Horror, Drekavac (CR 701.9, 701.9b): at random, or the cards of the hand a type names.
    'unless you discard a card at random',
    'unless you discard a land card',
    'unless you discard a creature card',
    'unless you discard a noncreature card',
    // Archfiend of Spite (CR 701.21a, 608.2c): as many permanents as the damage of the trigger.
    'unless they sacrifice that many permanents of their choice',
    'unless they sacrifice that many permanents',
    'unless that player sacrifices that many creatures of their choice',
  ],
  rejects: [
    'unless they sacrifice it',
    'unless target opponent sacrifices it',
    'unless target opponent sacrifices a creature or pays 0 life',
    'unless target opponent sacrifices a creature or pay 3 life',
    'unless they sacrifice a creature or pays 3 life',
    'unless target opponents sacrifice a creature',
    'unless another target player sacrifices a creature',
    'unless that player sacrifices its',
    'unless that player sacrifice it',
    'unless you sacrifice it',
    'unless they sacrifice another creature',
    'unless they sacrifice two creatures',
    'unless they sacrifice that many',
    'unless they sacrifice that many permanents you control',
    'unless they sacrifice that many permanents an opponent controls',
    'unless they sacrifice that many permanents of your choice',
    'unless they sacrifices that many permanents',
    'unless you sacrifice that many permanents',
    'unless they sacrifice that many permanent',
    'unless target opponent sacrifices that many permanents',
    'unless they sacrifice ~',
    'unless they sacrifice',
    'unless that player sacrifice a creature',
    'unless that player sacrifices',
    'unless they sacrifices a creature',
    'unless they sacrifice a creature of your choice',
    'unless you sacrifice ~',
    'unless you sacrifice a land and a creature',
    'unless you sacrifice',
    'unless that player pays {X}',
    'unless that player pays 0 life',
    'unless that player pays X life',
    'unless that player pays life',
    'unless that player pays',
    'unless they discards a card',
    'unless that player discard a card',
    'unless that player discards',
    'unless that player discards a planeswalker card',
    'unless you discard a land',
    'unless that player discards 0 cards',
    'unless you discards a card',
    'unless any opponent pays {1}',
    'unless an opponent pays {1}',
    'unless its owner pays {1}',
    'unless its controller pay {1}',
    'unless its controller pays {X}',
    'unless that player pays {R/W}',
    'unless that player pays {1} or discards a card',
    'unless that player sacrifices a creature or discards 0 cards',
    'unless that player sacrifices a creature or discard a card',
    'if that player pays {1}',
    'unless you pays {1}',
    'unless that player pay {1}',
  ],
  parse: (ctx, pos) => {
    // Gitrog Monster (CR 701.21a, 118.12a): "unless you sacrifice a land": the payer sacrifices a permanent they control that matches, which the engine's `unlessPays` asks as it
    // asks Ward—Sacrifice. One permanent of a kind, never the permanent itself, another permanent or several.
    // Mogis, God of Slaughter (CR 701.21a, 118.12a, 608.2d): "unless they sacrifice a creature of their choice", "unless that player sacrifices a creature": the same payment by the player the
    // text names, who chooses the permanent (the engine asks them as it asks Ward—Sacrifice). One permanent of a kind, never the permanent itself, another permanent or several.
    // Indulgent Tormentor (CR 118.12a, 115.1): "unless target opponent sacrifices a creature of their choice or pays 3 life": the player may also be a target of the ability, and may
    // stop the instruction with a payment of life instead (the engine's `orCosts`).
    const payer = choice(
      map(spanned(literal('unless they sacrifice ')), ({ span }) => ({
        who: anaphor(span, 'they'),
        orPays: ' or pay ',
        orDiscards: ' or discard ',
      })),
      map(spanned(literal('unless that player sacrifices ')), ({ span }) => ({
        who: anaphor(span, 'that player'),
        orPays: ' or pays ',
        orDiscards: ' or discards ',
      })),
      map(
        sequence(
          literal('unless '),
          satisfy(
            family<IrNoun>('noun', { only: ['noun.player'] }),
            (who) => who.det === 'target' && who.filter.player !== 'otherThanTriggerPlayer',
          ),
          literal(' sacrifices '),
        ),
        ([, who]) => ({ who, orPays: ' or pays ', orDiscards: ' or discards ' }),
      ),
    );
    const theirs = sequence(
      payer,
      satisfy(
        family<IrNoun>('noun', { only: ['noun.a-permanent'] }),
        (what) =>
          what.det === 'a' && what.count === undefined && !what.other && what.anyNumber !== true,
      ),
      optional(literal(' of their choice'), null),
    )(ctx, pos);
    if (theirs.ok) {
      const [{ who, orPays, orDiscards }, what] = theirs.value;
      const cost: IrCost = {
        kind: 'sacrifice',
        what,
        span: what.span,
        rule: 'condition.unless-pays',
      };
      // "... or pays 3 life": the other cost the player may pay.
      const life = sequence(
        literal(orPays),
        satisfy(
          family<IrAmount>('amount', { only: ['amount.number'] }),
          (amount) => amount.kind === 'number' && amount.value >= 1,
        ),
        literal(' life'),
      )(ctx, theirs.pos);
      // Torment of Hailfire (CR 118.12a, 701.9): "... or discards a card": cards of the hand, the player's choice, as the other cost.
      const discard = sequence(
        literal(orDiscards),
        satisfy(
          spanned(family<IrAmount>('amount', { only: ['amount.number', 'amount.article'] })),
          ({ value }) => value.kind === 'number' && value.value >= 1,
        ),
        pattern(/ cards?(?![\p{L}\p{N}])/iu),
      )(ctx, theirs.pos);
      const orCost: IrCost[] = life.ok
        ? [
            {
              kind: 'payLife',
              amount: life.value[1],
              span: life.value[1].span,
              rule: 'condition.unless-pays',
            },
          ]
        : discard.ok && !life.ok
          ? [
              {
                kind: 'discard',
                amount: discard.value[1].value,
                span: discard.value[1].span,
                rule: 'condition.unless-pays',
              },
            ]
          : [];
      const end = life.ok ? life.pos : discard.ok ? discard.pos : theirs.pos;
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: {
            kind: 'unlessPays',
            who: { ...who, span: who.span },
            cost: [cost],
            ...(orCost.length === 0 ? {} : { orCost }),
          },
          span: { start: pos, end },
          rule: 'condition.unless-pays',
        },
        pos: end,
      };
    }
    // Archfiend of Spite (CR 701.21a, 118.12a, 608.2c): "unless they sacrifice that many permanents of their choice": as many permanents as the damage that caused the trigger (the
    // "that much" of the instruction before it), a payer who controls fewer cannot pay (CR 118.3). The payer is the player the text named, an anaphor.
    const thatMany = sequence(
      choice(
        map(spanned(literal('unless they sacrifice ')), ({ span }) => anaphor(span, 'they')),
        map(spanned(literal('unless that player sacrifices ')), ({ span }) =>
          anaphor(span, 'that player'),
        ),
      ),
      literal('that many '),
      spanned(
        satisfy(
          map(permanentPhrase(true, 'all'), withoutZone),
          // The payer sacrifices permanents they control: a phrase that names a controller ("you control", "an opponent controls") says something else.
          (filter) => filter.controller === undefined,
        ),
      ),
      optional(literal(' of their choice'), null),
    )(ctx, pos);
    if (thatMany.ok) {
      const [who, , described] = thatMany.value;
      const what: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: described.value,
        upTo: false,
        plural: true,
        other: false,
        span: described.span,
        rule: 'condition.unless-pays',
      };
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: {
            kind: 'unlessPays',
            who,
            cost: [
              {
                kind: 'sacrifice',
                what,
                thatMany: true,
                span: described.span,
                rule: 'condition.unless-pays',
              },
            ],
          },
          span: { start: pos, end: thatMany.pos },
          rule: 'condition.unless-pays',
        },
        pos: thatMany.pos,
      };
    }
    // Enchanter's Bane (CR 701.21a, 118.12a): "unless that player sacrifices it", the permanent the instruction before it named, which the lowering reads as the target of the ability.
    const itself = sequence(
      map(spanned(literal('unless that player sacrifices ')), ({ span }) =>
        anaphor(span, 'that player'),
      ),
      map(
        spanned(pattern(/it(?![\p{L}\p{N}'’])/iu)),
        ({ span }): IrNoun => ({
          kind: 'noun',
          det: 'anaphor',
          filter: { raw: 'it' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: span.start, end: span.end },
          rule: 'condition.unless-pays',
        }),
      ),
    )(ctx, pos);
    if (itself.ok) {
      const [who, what] = itself.value;
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: {
            kind: 'unlessPays',
            who,
            cost: [{ kind: 'sacrifice', what, span: what.span, rule: 'condition.unless-pays' }],
          },
          span: { start: pos, end: itself.pos },
          rule: 'condition.unless-pays',
        },
        pos: itself.pos,
      };
    }
    const sacrificed = sequence(
      literal('unless you '),
      satisfy(
        spanned(family<IrCost>('cost', { only: ['cost.sacrifice'] })),
        ({ value }) =>
          value.kind === 'sacrifice' &&
          value.what.det === 'a' &&
          // "unless you sacrifice two lands" (Cosmic Larva, CR 701.21a, 118.3): a fixed number of 2 or more; "another creature" (Apocalypse Demon): never the permanent itself.
          (value.what.count === undefined ||
            (value.what.count.kind === 'number' && value.what.count.value >= 2)) &&
          value.also === undefined &&
          value.differentNames !== true &&
          value.thatMany !== true &&
          value.what.anyNumber !== true,
      ),
    )(ctx, pos);
    if (sacrificed.ok) {
      const [, cost] = sacrificed.value;
      const span = { start: pos + 'unless '.length, end: pos + 'unless you'.length };
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: {
            kind: 'unlessPays',
            who: {
              kind: 'noun',
              det: 'you',
              filter: { raw: 'you' },
              upTo: false,
              plural: false,
              other: false,
              span,
              rule: 'condition.unless-pays',
            },
            cost: [cost.value],
          },
          span: { start: pos, end: sacrificed.pos },
          rule: 'condition.unless-pays',
        },
        pos: sacrificed.pos,
      };
    }
    // Painful Quandary (CR 701.9, 118.12a, 118.3): "unless they discard a card", "unless that player discards a card": the payment is cards of the hand, the player's choice; a
    // player with too few cards is not asked (the engine's `unlessPays` with a `discard` cost, as Ward—Discard).
    const discarded = sequence(
      choice(
        map(spanned(literal('unless they discard ')), ({ span }) => anaphor(span, 'they')),
        map(spanned(literal('unless that player discards ')), ({ span }) =>
          anaphor(span, 'that player'),
        ),
        // Solitary Confinement (CR 701.9, 118.12a): "sacrifice ~ unless you discard a card": the controller of the ability is the payer.
        map(
          spanned(literal('unless you discard ')),
          ({ span }): IrNoun => ({
            kind: 'noun',
            det: 'you',
            filter: { raw: 'you' },
            upTo: false,
            plural: false,
            other: false,
            span: { start: span.start + 'unless '.length, end: span.start + 'unless you'.length },
            rule: 'condition.unless-pays',
          }),
        ),
      ),
      satisfy(
        spanned(family<IrAmount>('amount', { only: ['amount.number', 'amount.article'] })),
        ({ value }) => value.kind === 'number' && value.value >= 1,
      ),
      // Balduvian Horde (CR 701.9b): "a card at random"; Fallow Wurm (CR 701.9, 118.12a): "a land card", "a creature card", "a noncreature card" (Drekavac): the cards of the hand the word names.
      choice(
        map(pattern(/ cards? at random(?![\p{L}\p{N}])/iu), (): DiscardKind => ({ random: true })),
        map(
          pattern(/ (land|creature|noncreature) cards?(?![\p{L}\p{N}])/iu),
          (m): DiscardKind => ({ type: (m[1] ?? '').toLowerCase() }),
        ),
        map(pattern(/ cards?(?![\p{L}\p{N}])/iu), (): DiscardKind => ({})),
      ),
    )(ctx, pos);
    if (discarded.ok) {
      const [who, amount, kind] = discarded.value;
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: {
            kind: 'unlessPays',
            who,
            cost: [
              {
                kind: 'discard',
                amount: amount.value,
                ...(kind.random === true ? { random: true as const } : {}),
                ...(kind.type === 'noncreature'
                  ? { filter: { notTypes: ['creature'], raw: 'noncreature' } }
                  : kind.type !== undefined
                    ? { filter: { types: [kind.type], raw: kind.type } }
                    : {}),
                span: amount.span,
                rule: 'condition.unless-pays',
              },
            ],
          },
          span: { start: pos, end: discarded.pos },
          rule: 'condition.unless-pays',
        },
        pos: discarded.pos,
      };
    }
    const r = sequence(
      literal('unless '),
      PAYER,
      spanned(
        choice(
          family<IrCost>('cost', { only: ['cost.mana', 'cost.energy'] }),
          // "unless that player pays 3 life" (Nazgûl Battle-Mace, CR 119.4): the engine's `payLife`, which `unlessPays` runs for the player.
          map(
            sequence(
              satisfy(
                family<IrAmount>('amount', { only: ['amount.number'] }),
                (amount) => amount.kind === 'number' && amount.value >= 1,
              ),
              literal(' life'),
            ),
            ([amount]): IrCost => ({
              kind: 'payLife',
              amount,
              span: amount.span,
              rule: 'condition.unless-pays',
            }),
          ),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, who, cost] = r.value;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'unlessPays', who, cost: [cost.value] },
        span: { start: pos, end: r.pos },
        rule: 'condition.unless-pays',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.unless-pays-repeat`: "unless you pay {3} and repeat this process" (Crooked Scales; CR 118.12a, 608.2c): the payment that stops the instruction also runs the
 * whole process again, with the same targets. Read as the plain "unless you pay" with `repeat`. Not read: another payer ("unless that player pays ... and repeat"), more words after
 * "this process", "repeat the process".
 */
export const CONDITION_UNLESS_PAYS_REPEAT = defineRule<IrCondition>({
  id: 'condition.unless-pays-repeat',
  family: 'condition',
  leading: ['unless'],
  cites: ['CR 118.12a (Costs)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'unless you pay {3} and repeat this process',
    'unless you pay {1}{G} and repeat this process',
  ],
  rejects: [
    'unless you pay {3}',
    'unless that player pays {3} and repeat this process',
    'unless you pay {3} and repeat the process',
    'unless you pay {3} and repeat this process twice',
    'unless you pay {X} and repeat this process',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('unless you pay '),
      family<IrCost>('cost', { only: ['cost.mana'] }),
      pattern(/ and repeat this process(?![\p{L}\p{N}])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, cost] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'unlessPays',
          who: {
            kind: 'noun',
            det: 'you',
            filter: { raw: 'you' },
            upTo: false,
            plural: false,
            other: false,
            span: { start: pos + 'unless '.length, end: pos + 'unless you'.length },
            rule: 'condition.unless-pays-repeat',
          },
          cost: [cost],
          repeat: true,
        },
        span,
        rule: 'condition.unless-pays-repeat',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.unless-pays-x-power`: "unless that player pays {X}, where X is ~'s power" (Esper Sentinel; CR 107.3, 118.12a): the payment is as many generic mana as the power of the permanent
 * with the ability, worked out as the instruction resolves. Read as the plain "unless ... pays" with `xIsSourcePower`. Not read: another stat or object ("where X is its toughness", "where X
 * is that creature's power"), a bare {X}, another payer, more words after "power".
 */
export const CONDITION_UNLESS_PAYS_X_POWER = defineRule<IrCondition>({
  id: 'condition.unless-pays-x-power',
  family: 'condition',
  leading: ['unless'],
  cites: [
    'CR 107.3 (Mana Costs)',
    'CR 118.12a (Costs)',
    'CR 118.3 (Costs)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "unless that player pays {X}, where X is ~'s power",
    "unless they pay {X}, where X is ~'s power",
    "unless you pay {X}, where X is ~'s power",
  ],
  rejects: [
    'unless that player pays {X}',
    "unless that player pays {X}, where X is ~'s toughness",
    "unless that player pays {X}, where X is that creature's power",
    "unless that player pays {X}, where X is ~'s power plus one",
    "unless that player pays {1}, where X is ~'s power",
    "unless that player pays {X} where X is ~'s power",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('unless '),
      PAYER,
      spanned(literal('{X}')),
      pattern(/, where X is ~['’]s power(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, who, symbol] = r.value;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'unlessPays',
          who,
          cost: [
            {
              kind: 'mana',
              symbols: ['X'],
              span: symbol.span,
              rule: 'condition.unless-pays-x-power',
            },
          ],
          xIsSourcePower: true,
        },
        span: { start: pos, end: r.pos },
        rule: 'condition.unless-pays-x-power',
      },
      pos: r.pos,
    };
  },
});
