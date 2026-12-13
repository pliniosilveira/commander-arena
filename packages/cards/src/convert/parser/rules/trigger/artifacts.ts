/**
 * Trigger rules of stage P31 (D-139, D-140): a group of creatures dealing combat damage at once ("one or more artifact creatures you
 * control deal combat damage to a player", CR 603.2c), tapping a permanent for mana (CR 106.12, 605.1b), a state trigger ("there are
 * four or more page counters on ~", CR 603.8) and entering in a step of combat ("~ enters during the declare attackers step"). Each
 * says what the text says; what the engine can run is the lowering's business (`lower/triggers.ts`).
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrCondition, IrNoun, IrTrigger } from '../../ir/types';
import { quantity } from '../amount/index';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { makeNoun, youNoun } from './subjects';

const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';

/** What "~ has N or more <kind> counters" or "~ has no <kind> counters" reads: the counter kind and the comparison (CR 603.8). */
type HasCounters = {
  readonly counter: RegExpExecArray;
  readonly compare: { readonly cmp: 'atLeast' | 'atMost'; readonly value: number };
};

/**
 * `trigger.combat-damage-batch`: "one or more artifact creatures you control deal combat damage to a player", "one or more Zombies you
 * control deal combat damage to an opponent", "two or more creatures you control deal combat damage to a player" (CR 603.2c: one
 * trigger for the whole event; CR 510.2: combat damage is dealt at once in a step). The creatures are a plural group the controller of
 * the ability controls; the player damaged is the antecedent of "that player".
 */
export const TRIGGER_COMBAT_DAMAGE_BATCH = defineRule<IrTrigger>({
  id: 'trigger.combat-damage-batch',
  family: 'trigger',
  leading: [],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 510.2 (Combat Damage Step)',
    'CR 120.2a (Damage)',
  ],
  examples: [
    'one or more artifact creatures you control deal combat damage to a player',
    'one or more creatures you control deal combat damage to a player',
    'one or more Zombies you control deal combat damage to an opponent',
    'two or more creatures you control deal combat damage to a player',
    // Contaminant Grafter (CR 603.2c): "to one or more players" is one trigger for the whole event, whoever was damaged.
    'one or more creatures you control deal combat damage to one or more players',
    // Hordewing Skaab (CR 603.2c): one trigger for the event, counting the opponents damaged.
    'one or more Zombies you control deal combat damage to one or more of your opponents',
    // D-431 (CR 208.4b): the sources are creatures whose power is more than their base power (Kutzil).
    'one or more creatures you control each with power greater than its base power deals combat damage to a player',
    'one or more creatures you control with power greater than its base power deal combat damage to an opponent',
  ],
  rejects: [
    'one or more Zombies you control deal combat damage to one or more of your opponent',
    'one or more Zombies you control deal combat damage to one or more of the opponents',
    'one or more Zombies you control deal combat damage to one of your opponents',
    'one or more creatures you control each with power greater than its base power deal combat damage to a player',
    'one or more creatures you control with power greater than its base power deals combat damage to a player',
    'one or more creatures you control each with power greater than 3 deals combat damage to a player',
    'one or more creatures you control each with power greater than its toughness deal combat damage to a player',
    'one or more creatures you control each with greater power than its base power deal combat damage to a player',
    'one or more creatures deal combat damage to a player',
    'one or more creatures you control deal damage to a player',
    'one or more creatures you control deal combat damage to a creature',
    'one or more creatures you control deals combat damage to a player',
    'one or more creature you control deal combat damage to a player',
    'one or more creatures an opponent controls deal combat damage to a player',
    'a creature you control deals combat damage to a player',
  ],
  parse: (ctx, pos) => {
    // Quiet: "one or more creatures you control leave the battlefield" stops where it always did.
    const r = quiet(
      sequence(
        spanned(
          sequence(
            choice(
              map(literal('one or more '), () => 1),
              map(
                sequence(
                  satisfy(quantity, (n) => n >= 2),
                  literal(' or more '),
                ),
                ([n]) => n,
              ),
            ),
            satisfy(
              map(permanentPhrase(true, 'all'), withoutZone),
              (filter) => filter.controller === 'you',
            ),
          ),
        ),
        spanned(
          pattern(
            new RegExp(
              ` deals? combat damage to (a player|an opponent|one or more players|one or more of your opponents)${NOT_IN_WORD}`,
              'iu',
            ),
          ),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [group, words] = r.value;
    // "deal" for the group ("one or more creatures you control deal"), "deals" for the one each of them is ("... each with power greater than its base power deals", D-431).
    const each = / each with /iu.test(ctx.text.slice(group.span.start, group.span.end));
    if (/^ deals /iu.test(words.value[0]) !== each) return { ok: false };
    const [atLeast, filter] = group.value;
    const said = (words.value[1] ?? '').toLowerCase();
    const opponent = said === 'an opponent';
    const several = said === 'one or more players';
    // CR 603.2c (Hordewing Skaab): "one or more of your opponents" is one trigger for the whole event, counting the opponents damaged; no player is the antecedent of "that player".
    const opponents = said === 'one or more of your opponents';
    const subject: IrNoun = {
      ...makeNoun('trigger.combat-damage-batch', group.span, 'a', filter),
      plural: true,
    };
    const recipient = opponents
      ? undefined
      : makeNoun(
          'trigger.combat-damage-batch',
          { start: words.span.end - said.length, end: words.span.end },
          opponent ? 'eachOpponent' : 'eachPlayer',
          { raw: said },
        );
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'combatDamageBatch',
        subject,
        damaged: opponents ? 'opponents' : opponent ? 'opponent' : several ? 'players' : 'player',
        ...(recipient === undefined ? {} : { recipient }),
        ...(atLeast > 1 ? { atLeast } : {}),
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.combat-damage-batch',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.combat-damage-batch-to-you` (issue 81, Tamiyo, Upriser Crowned): "one or more creatures deal combat damage to you while you're the monarch", or without it (Witch-king of Angmar) (CR 603.2c, 510.2, 725.2:
 * one trigger for the creatures, of any controller, that damaged the controller in one damage event; "while you're the monarch" is part of the event: the controller was the monarch as
 * the damage was dealt). The engine's `combatDamageBatch` with `to: 'you'` and `whileMonarch`. Not read: other recipients, a group of one controller, without the condition.
 */
export const TRIGGER_COMBAT_DAMAGE_BATCH_TO_YOU = defineRule<IrTrigger>({
  id: 'trigger.combat-damage-batch-to-you',
  family: 'trigger',
  leading: ['one'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 510.2 (Combat Damage Step)',
    'CR 725.2 (The Monarch)',
  ],
  examples: [
    "one or more creatures deal combat damage to you while you're the monarch",
    'one or more creatures deal combat damage to you while you’re the monarch',
    // Witch-king of Angmar (CR 603.2c, 510.2): without the monarch.
    'one or more creatures deal combat damage to you',
  ],
  rejects: [
    "one or more creatures deal combat damage to a player while you're the monarch",
    "one or more creatures you control deal combat damage to you while you're the monarch",
    "one or more creatures deals combat damage to you while you're the monarch",
    "one or more creatures deal combat damage to you while you're not the monarch",
    "one or more creatures deal damage to you while you're the monarch",
    "two or more creatures deal combat damage to you while you're the monarch",
  ],
  parse: (ctx, pos) => {
    const r = quiet(
      sequence(
        spanned(
          sequence(
            literal('one or more '),
            satisfy(
              map(permanentPhrase(true, 'all'), withoutZone),
              (filter) =>
                filter.controller === undefined &&
                (filter.types ?? []).join() === 'creature' &&
                (filter.subtypes ?? []).length === 0,
            ),
          ),
        ),
        pattern(
          new RegExp(
            ` deal combat damage to you(?: while you['’]re the monarch)?${NOT_IN_WORD}`,
            'iu',
          ),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [group, tail] = r.value;
    const whileMonarch = /monarch/iu.test(tail[0]);
    const subject: IrNoun = {
      ...makeNoun('trigger.combat-damage-batch-to-you', group.span, 'a', group.value[1]),
      plural: true,
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'combatDamageBatch',
        subject,
        damaged: 'you',
        ...(whileMonarch ? { whileMonarch: true as const } : {}),
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.combat-damage-batch-to-you',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.tapped-for-mana`: "you tap a permanent for {C}", "you tap a land for mana", "you tap a Forest for mana", "you tap a creature
 * for mana" (CR 106.12: to "tap a permanent for mana" is to activate a mana ability of it with {T} in its cost; CR 605.1b: an ability
 * that triggers from it is a mana ability). "For {C}" names the type of mana the tapped ability made; "for mana" any.
 */
export const TRIGGER_TAPPED_FOR_MANA = defineRule<IrTrigger>({
  id: 'trigger.tapped-for-mana',
  family: 'trigger',
  leading: ['you'],
  cites: ['CR 106.12 (Mana)', 'CR 605.1b (Mana Abilities)'],
  examples: [
    'you tap a permanent for {C}',
    'you tap a land for mana',
    'you tap a Forest for mana',
    'you tap a creature for mana',
    'you tap an artifact for {C}',
    // Regal Behemoth (CR 725.2, 605.1b): only while the controller is the monarch.
    "you tap a land for mana while you're the monarch",
    'you tap a land for mana while you’re the monarch',
  ],
  rejects: [
    'you tap a permanent',
    'you tap a permanent for {C}{C}',
    'you tap a permanent for {2}',
    'a player taps a land for mana',
    'you tap two lands for mana',
    'you tap target land for mana',
    'you tap a land an opponent controls for mana',
    "you tap a land for mana while you're not the monarch",
    'you tap a land for mana while an opponent is the monarch',
    "you tap a land for {G} while you're the monarch",
    "you tap a land for mana while you're the monarch of the realm",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      youNoun('trigger.tapped-for-mana'),
      literal(' tap '),
      spanned(
        sequence(
          pattern(/an? /i),
          satisfy(
            map(permanentPhrase(false, 'all'), withoutZone),
            (filter) => filter.controller === undefined && filter.anyOf === undefined,
          ),
        ),
      ),
      choice(
        map(pattern(new RegExp(` for mana${NOT_IN_WORD}`, 'iu')), () => undefined),
        map(pattern(/ for \{([WUBRGC])\}/i), (m) => (m[1] ?? '').toUpperCase()),
      ),
      // Regal Behemoth: "while you're the monarch", read for "for mana" only.
      optional(pattern(new RegExp(` while you['’]re the monarch${NOT_IN_WORD}`, 'iu')), undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, , tapped, mana, monarch] = r.value;
    if (monarch !== undefined && mana !== undefined) return fail(ctx, pos);
    const subject = makeNoun('trigger.tapped-for-mana', tapped.span, 'a', tapped.value[1]);
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'tappedForMana',
        actor,
        subject,
        ...(mana === undefined ? {} : { mana }),
        ...(monarch === undefined ? {} : { whileMonarch: true as const }),
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.tapped-for-mana',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.land-adds-chosen-color`: "a land's ability causes you to add one or more mana of the chosen color" (Caged Sun; CR 106.12, 605.1b, 607.2d): a land of the controller is tapped
 * for mana and the mana it made includes the color the permanent with the ability chose as it entered. The engine's `tappedForMana` with `chosenColor`. Not read: another permanent,
 * "two or more", another color words, an opponent's land, "you add".
 */
export const TRIGGER_LAND_ADDS_CHOSEN_COLOR = defineRule<IrTrigger>({
  id: 'trigger.land-adds-chosen-color',
  family: 'trigger',
  leading: ['a'],
  cites: ['CR 106.12 (Mana)', 'CR 605.1b (Mana Abilities)', 'CR 607.2d (Linked Abilities)'],
  examples: ["a land's ability causes you to add one or more mana of the chosen color"],
  rejects: [
    "a land's ability causes you to add two or more mana of the chosen color",
    "a land's ability causes you to add one or more mana of any color",
    "a creature's ability causes you to add one or more mana of the chosen color",
    "a land's ability causes an opponent to add one or more mana of the chosen color",
    "a land's ability causes you to add one or more mana of the chosen colors",
    "a land's ability causes you to add mana of the chosen color",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /a land['’]s ability causes you to add one or more mana of the chosen color(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'tappedForMana',
        actor: makeNoun('trigger.land-adds-chosen-color', span, 'you', { raw: 'you' }),
        subject: makeNoun('trigger.land-adds-chosen-color', span, 'a', {
          types: ['land'],
          raw: 'land',
        }),
        chosenColor: true as const,
        args: {},
        span,
        rule: 'trigger.land-adds-chosen-color',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.state`: "there are four or more page counters on ~", "there are three or more +1/+1 counters on ~" (CR 603.8: a state
 * trigger triggers when a game state is true, once, and not again until it has left the stack). The state read is the number of
 * counters of one kind on the permanent itself, compared with a number.
 */
export const TRIGGER_STATE = defineRule<IrTrigger>({
  id: 'trigger.state',
  family: 'trigger',
  leading: ['there'],
  cites: ['CR 603.8 (Handling Triggered Abilities)', 'CR 122.1 (Counters)'],
  examples: [
    'there are four or more page counters on ~',
    'there are three or more +1/+1 counters on ~',
    'there are two or more charge counters on ~',
  ],
  rejects: [
    'there are four page counters on ~',
    'there are four or more page counters on target artifact',
    'there are no page counters on ~',
    'there is a page counter on ~',
    'there are four or more page counters',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('there are '),
      spanned(
        sequence(
          satisfy(quantity, (n) => n >= 1),
          literal(' or more '),
          pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i),
          literal(' counters on '),
          spanned(literal('~')),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, amountWords] = r.value;
    const [value, , counter, , self] = amountWords.value;
    const span = { start: pos, end: r.pos };
    const of = makeNoun('trigger.state', self.span, 'self', { raw: '~' });
    const condition: IrCondition = {
      kind: 'condition',
      test: {
        kind: 'amountIs',
        amount: {
          kind: 'countersOn',
          of,
          counter: counter[0].toLowerCase(),
          span: amountWords.span,
        },
        compare: { cmp: 'atLeast', value },
      },
      span,
      rule: 'trigger.state',
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'state',
        subject: of,
        condition,
        args: {},
        span,
        rule: 'trigger.state',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.state-has`: "~ has twenty or more charge counters on it" (Darksteel Reactor; CR 603.8, 122.1: the same state trigger as `trigger.state`, said of the permanent first). The state
 * read is the number of counters of one kind on the permanent itself, compared with a number, or "no" counters of the kind (Dark Depths: "~ has no ice counters on it", at most 0). Not read:
 * another permanent, "exactly", no "or more", the counters on a player.
 */
export const TRIGGER_STATE_HAS = defineRule<IrTrigger>({
  id: 'trigger.state-has',
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 603.8 (Handling Triggered Abilities)', 'CR 122.1 (Counters)'],
  examples: [
    '~ has twenty or more charge counters on it',
    '~ has three or more +1/+1 counters on it',
    '~ has 20 or more charge counters on it',
    // Dark Depths (CR 603.8, 122.1): the state is that the permanent has none.
    '~ has no ice counters on it',
    // Garruk Relentless (CR 603.8, 122.1): "or fewer", and the pronoun of a person's name.
    '~ has two or fewer loyalty counters on him',
    '~ has two or fewer loyalty counters on her',
    '~ has three or fewer charge counters on it',
  ],
  rejects: [
    '~ has twenty charge counters on it',
    '~ has two or fewer loyalty counters on them',
    '~ has two or fewer loyalty counters on him and her',
    '~ has or fewer loyalty counters on him',
    '~ has two or fewer loyalty counters on target planeswalker',
    '~ has twenty or more charge counters on target artifact',
    '~ has no charge counters on target artifact',
    '~ has no counters on it',
    '~ has twenty or more charge counters',
    'target artifact has twenty or more charge counters on it',
    '~ has twenty or more charge counters on it, you win the game',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.state-has';
    const r = sequence(
      spanned(literal('~')),
      literal(' has '),
      spanned(
        choice(
          map(
            sequence(
              satisfy(quantity, (n) => n >= 1),
              literal(' or more '),
              pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i),
              literal(' counters on it'),
            ),
            ([value, , counter]): HasCounters => ({
              counter,
              compare: { cmp: 'atLeast', value },
            }),
          ),
          // Garruk Relentless (CR 603.8, 122.1; rules text unchecked): "~ has two or fewer loyalty counters on him", the pronoun of the card's name, "it" for a thing.
          map(
            sequence(
              satisfy(quantity, (n) => n >= 1),
              literal(' or fewer '),
              pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i),
              pattern(/ counters on (?:it|him|her)(?![\p{L}\p{N}])/iu),
            ),
            ([value, , counter]): HasCounters => ({
              counter,
              compare: { cmp: 'atMost', value },
            }),
          ),
          // "~ has no ice counters on it" (Dark Depths, CR 603.8): at most none of that kind.
          map(
            sequence(
              literal('no '),
              pattern(/[+-]\d+\/[+-]\d+|(?!counters(?![\p{L}\p{N}]))[a-z]+/iu),
              literal(' counters on it'),
            ),
            ([, counter]): HasCounters => ({ counter, compare: { cmp: 'atMost', value: 0 } }),
          ),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [self, , amountWords] = r.value;
    const { counter, compare } = amountWords.value;
    const span = { start: pos, end: r.pos };
    const of = makeNoun(id, self.span, 'self', { raw: '~' });
    const condition: IrCondition = {
      kind: 'condition',
      test: {
        kind: 'amountIs',
        amount: {
          kind: 'countersOn',
          of,
          counter: counter[0].toLowerCase(),
          span: amountWords.span,
        },
        compare,
      },
      span,
      rule: id,
    };
    return {
      ok: true,
      value: { kind: 'trigger', event: 'state', subject: of, condition, args: {}, span, rule: id },
      pos: r.pos,
    };
  },
});

type CombatStep = NonNullable<IrTrigger['during']>;

/** The steps of combat by their names (CR 506.1). */
const COMBAT_STEP_WORDS: Parser<CombatStep> = choice(
  map(literal('the beginning of combat step'), () => 'beginningOfCombat' as const),
  map(literal('the declare attackers step'), () => 'declareAttackers' as const),
  map(literal('the declare blockers step'), () => 'declareBlockers' as const),
  map(literal('the combat damage step'), () => 'combatDamage' as const),
  map(literal('the end of combat step'), () => 'endOfCombat' as const),
);

/**
 * `trigger.enters-during`: "~ enters during the declare attackers step", "~ enters during the declare blockers step" (CR 603.4: the
 * words say when the event must happen, which the ability checks as it triggers and as it resolves; CR 506.1 the steps of combat).
 * Only the permanent itself.
 */
export const TRIGGER_ENTERS_DURING = defineRule<IrTrigger>({
  id: 'trigger.enters-during',
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 603.4 (Handling Triggered Abilities)', 'CR 506.1 (Combat Phase)'],
  examples: [
    '~ enters during the declare attackers step',
    '~ enters the battlefield during the declare blockers step',
    '~ enters during the beginning of combat step',
  ],
  rejects: [
    '~ enters',
    '~ enters during your turn',
    '~ enters during the draw step',
    'a creature enters during the declare attackers step',
    '~ enters during the declare attackers step or attacks',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('~')),
      pattern(/ enters(?: the battlefield)? during /iu),
      COMBAT_STEP_WORDS,
    )(ctx, pos);
    if (!r.ok) return r;
    const [self, , during] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'enters',
        subject: makeNoun('trigger.enters-during', self.span, 'self', { raw: '~' }),
        during,
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.enters-during',
      },
      pos: r.pos,
    };
  },
});

/** The rules of this file; `trigger.enters-during` comes before `trigger.enters`, whose phrase is a prefix of it. */
export const ARTIFACT_TRIGGER_RULES = [
  TRIGGER_COMBAT_DAMAGE_BATCH,
  TRIGGER_COMBAT_DAMAGE_BATCH_TO_YOU,
  TRIGGER_TAPPED_FOR_MANA,
  TRIGGER_LAND_ADDS_CHOSEN_COLOR,
  TRIGGER_STATE,
  TRIGGER_STATE_HAS,
  TRIGGER_ENTERS_DURING,
];
