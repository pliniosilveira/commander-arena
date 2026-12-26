/**
 * "[Player] faces a villainous choice — [option], or [option]" (CR 701.55a): the header names who faces the choice, the two options are each a wording of
 * the list below. The lowering is in `lower/villainous.ts`, which writes the engine's `villainousChoice`.
 */
import { choice, map, type Parser, pattern, sequence } from '../../combinators';
import type { IrNoun, IrVillain, IrVillainAct } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.villainous-choice';

const NUMBERS: Readonly<Record<string, number>> = {
  a: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
};

const act = (re: RegExp, build: (m: RegExpExecArray) => IrVillainAct): Parser<IrVillainAct> =>
  map(pattern(re), build);

const createTokenAct: Parser<IrVillainAct> = map(
  sequence(
    pattern(/you (?=create )/i),
    family<Clauses>('effect', { only: ['effect.create-token'] }),
  ),
  ([, clauses]) => ({ kind: 'createToken', clauses }),
);

/** The wordings an option may have; anything else leaves the whole choice unread. */
const OPTION: Parser<IrVillainAct> = choice<IrVillainAct>(
  act(/that player sacrifices a creature of their choice/i, () => ({ kind: 'sacrificeCreature' })),
  // Before the general "create a token": "a copy of it" is the creature of this choice, not an "it" of the sentences before.
  act(/you create a token that['’]s a copy of (?:it|that card)(?![\p{L}\p{N}])/iu, () => ({
    kind: 'copyToken',
  })),
  createTokenAct,
  // Missy: longest first, "you draw a card" is its start.
  act(/you draw a card and chaos ensues/i, () => ({ kind: 'youDrawChaos' })),
  act(/each artifact creature you control deals 1 damage to that opponent/i, () => ({
    kind: 'artifactCreaturesDamage',
  })),
  act(/you draw a card/i, () => ({ kind: 'youDraw' })),
  act(
    /(?:that player|they) discards? (a|one|two|three|four|five) cards?(?![\p{L}\p{N}])/iu,
    (m) => ({
      kind: 'theyDiscard',
      count: NUMBERS[(m[1] ?? 'a').toLowerCase()] ?? 1,
    }),
  ),
  act(
    /that opponent discards all the cards in their hand, then draws that many cards minus one/i,
    () => ({ kind: 'discardHandDrawLess' }),
  ),
  act(/~ deals damage to that player equal to the number of cards in their hand/i, () => ({
    kind: 'damageHandSize',
  })),
  act(/you may cast a spell from your hand without paying its mana cost/i, () => ({
    kind: 'castFromHand',
  })),
  act(
    /destroy all (\p{Lu}[\p{L}'’-]*) creatures and each of your opponents loses life equal to the total power of \1s? that died this turn/iu,
    (m) => ({ kind: 'destroyAllOfType', subtype: m[1] ?? '', drain: true }),
  ),
  act(/destroy all non-(\p{Lu}[\p{L}'’-]*) creatures/iu, (m) => ({
    kind: 'destroyAllNotOfType',
    subtype: m[1] ?? '',
  })),
  act(
    /they exile cards from the top of their library until they exile a nonland card, then you may cast that card without paying its mana cost/i,
    () => ({ kind: 'exileUntilNonlandMayCast' }),
  ),
  act(
    /that player exiles the top (two|three|four|five) cards of their library and ~ deals damage equal to the total mana value of those exiled cards to that player/i,
    (m) => ({
      kind: 'exileTopDamageManaValue',
      count: NUMBERS[(m[1] ?? '').toLowerCase()] ?? 0,
    }),
  ),
  act(
    /you gain control of a creature of your choice that player controls until end of turn\. if you gain control of a creature this way, tap it, and it['’]s attacking that player/i,
    () => ({ kind: 'gainControlAttacking' }),
  ),
  act(/they lose (\d+) life/i, (m) => ({ kind: 'loseLife', count: Number(m[1]) })),
  act(/they shuffle another creature they own into their library/i, () => ({
    kind: 'shuffleAnotherCreature',
  })),
  act(/that creature becomes a 1\/1 white Human creature and loses all abilities/i, () => ({
    kind: 'becomesHuman',
  })),
);

const DASH = / faces a villainous choice — /i;

type Header = Pick<IrVillain, 'lostAtLeast' | 'perTarget' | 'chooseMostLife'> & {
  readonly who?: IrNoun;
  readonly shuffled?: IrNoun;
};

const HEADER: Parser<Header> = choice<Header>(
  map(
    pattern(
      /(?:then )?each opponent who lost (\d+) or more life this turn faces a villainous choice — /i,
    ),
    (m) => ({ lostAtLeast: Number(m[1]) }),
  ),
  map(
    sequence(
      pattern(/choose an opponent with the most life among your opponents\. that player/i),
      pattern(DASH),
    ),
    () => ({ chooseMostLife: true as const }),
  ),
  map(
    sequence(
      pattern(/choose /i),
      family<IrNoun>('noun'),
      pattern(/\. for each of them, that creature['’]s controller/i),
      pattern(DASH),
    ),
    ([, who]) => ({ who, perTarget: true as const }),
  ),
  map(
    sequence(
      family<IrNoun>('noun'),
      pattern(/['’]s owner shuffles it into their library, then faces a villainous choice — /i),
    ),
    ([shuffled]) => ({ shuffled }),
  ),
  map(sequence(pattern(/(?:then )?/i), family<IrNoun>('noun'), pattern(DASH)), ([, who]) => ({
    who,
  })),
);

/**
 * `effect.villainous-choice`: a villainous choice (CR 701.55) with one of the headers above and two options of the list. Not read: any other option, three
 * options, a header that gives no player, a clause after the second option.
 */
export const EFFECT_VILLAINOUS_CHOICE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each', 'target', 'defending', 'that', 'choose', 'then'],
  cites: ['CR 701.55a (Face a Villainous Choice)', 'CR 701.55d (Face a Villainous Choice)'],
  examples: [
    'each opponent faces a villainous choice — That player sacrifices a creature of their choice, or you draw a card',
    'target opponent faces a villainous choice — They lose 5 life, or you draw a card',
    'each opponent faces a villainous choice — Each artifact creature you control deals 1 damage to that opponent, or you draw a card and chaos ensues',
  ],
  rejects: [
    'each opponent faces a villainous choice — That player sacrifices a creature of their choice',
    'each opponent faces a villainous choice — That player gains 3 life, or you draw a card',
    'each opponent faces a choice — They lose 5 life, or you draw a card',
  ],
  parse: (ctx, pos) => {
    const header = HEADER(ctx, pos);
    if (!header.ok) return header;
    const first = spanned(OPTION)(ctx, header.pos);
    if (!first.ok) return first;
    const or = pattern(/, or /i)(ctx, first.pos);
    if (!or.ok) return or;
    const second = spanned(OPTION)(ctx, or.pos);
    if (!second.ok) return second;
    const span = { start: pos, end: second.pos };
    const option = (o: (typeof first)['value']) => {
      const words = ctx.text.slice(o.span.start, o.span.end);
      return { label: words.charAt(0).toUpperCase() + words.slice(1), act: o.value };
    };
    const { who, shuffled, ...marks } = header.value;
    const villain: IrVillain = {
      kind: 'villain',
      options: [option(first.value), option(second.value)],
      ...marks,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'villain',
          {
            villain,
            ...(who === undefined ? {} : { who }),
            ...(shuffled === undefined ? {} : { shuffled }),
          },
          span,
        ),
      ],
      pos: second.pos,
    };
  },
});
