/**
 * Conditions of the Niv-Mizzet deck program (issue 25, D-318): what the engine's per-seat count of spells cast tells. "You've cast three or more spells this
 * turn" (CR 601.2i: a spell is cast once it is on the stack with its costs paid; the count of the turn adds them up).
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY, typeChoice } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/** The card types a spell can have (CR 205.2a, 304, 307): "instant or sorcery", "creature", "artifact", the words of the spell phrases. */
const SPELL_TYPES = 'artifact|battle|creature|enchantment|instant|planeswalker|sorcery';

/** "an instant", "a creature": the article the first word of the types takes (CR 205.2a words, English "a" before a consonant). */
const articleOf = (word: string): string => (/^[aeiou]/iu.test(word) ? 'an' : 'a');

/**
 * `condition.spells-cast-this-turn`: "you've cast three or more spells this turn", "you have cast two or more spells this turn" (CR 602.5b, 601.2i: the spells
 * the controller has cast this turn, from every zone, a copy never counted, CR 707.10) and, since the Feather deck (D-444), "you've cast an instant or sorcery spell this
 * turn", "you've cast a creature spell this turn": one spell of one of the card types named (`ofTypes`), read from the types the spell was cast with; since Case of the Ransacked Lab with a count ("four or more instant and sorcery spells"). The engine's
 * `spellsCastThisTurn`, read as the ability is activated. Since Lyse Hext (Scions of Spellcraft deck) "you've cast two or more noncreature spells this turn" (CR 205.2a, 601.2i):
 * the spells with no creature type (`notOfTypes`), which a static ability may read as an "as long as" (the turn log, no layer changes it). Since Focus the Mind and Sage of the
 * Skies (Narset deck) "you've cast another spell this turn" (CR 601.2f, 601.2i, 603.4): one spell besides the source spell (`otherThanThis`: not yet cast while its cost is
 * determined, cast and left out in a "when you cast" trigger's intervening "if"). Not read: "or fewer", "an opponent has
 * cast", a color or a subtype ("a red spell", "a Dragon spell"), one noncreature spell, zero, a variable count, "a spell"
 * with no kind.
 */
export const CONDITION_SPELLS_CAST_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.spells-cast-this-turn',
  family: 'condition',
  leading: ["you've", 'you’ve', 'you'],
  cites: [
    'CR 602.5b (Activating Activated Abilities)',
    'CR 601.2i (Casting Spells)',
    'CR 707.10 (Copying Objects)',
    'CR 205.2a (Card Types)',
  ],
  examples: [
    "you've cast three or more spells this turn",
    'you’ve cast three or more spells this turn',
    'you have cast two or more spells this turn',
    "you've cast 3 or more spells this turn",
    "you've cast five or more spells this turn",
    "you've cast one or more spells this turn",
    // D-444: one spell of a kind.
    "you've cast an instant or sorcery spell this turn",
    // Lyse Hext: "noncreature" spells with a count.
    "you've cast two or more noncreature spells this turn",
    'you have cast three or more noncreature spells this turn',
    'you’ve cast an instant or sorcery spell this turn',
    'you have cast an instant or sorcery spell this turn',
    "you've cast a creature spell this turn",
    "you've cast an artifact spell this turn",
    "you've cast a creature or planeswalker spell this turn",
    // Mister Fantastic deck: one noncreature spell.
    "you've cast a noncreature spell this turn",
    'you have cast a noncreature spell this turn',
    // Case of the Ransacked Lab: a count of spells of the types named.
    "you've cast four or more instant and sorcery spells this turn",
    "you've cast three or more instant or sorcery spells this turn",
    "you've cast three or more instant and/or sorcery spells this turn",
    "you've cast two or more creature spells this turn",
    // Focus the Mind, Sage of the Skies: one spell besides this one.
    "you've cast another spell this turn",
    'you’ve cast another spell this turn',
    'you have cast another spell this turn',
  ],
  rejects: [
    "you've cast three or more spells",
    "you've cast three or more spells this turn.",
    "you've cast three or fewer spells this turn",
    "you've cast a spell this turn",
    "you've cast 0 or more spells this turn",
    "you've cast X or more spells this turn",
    'an opponent has cast three or more spells this turn',
    "you've cast three spells this turn",
    "you've cast three or more spells this game",
    'you cast three or more spells this turn',
    "you've cast three or more spells this turn and",
    // D-444: the article, the number of the noun, the words after it.
    "you've cast a instant or sorcery spell this turn",
    "you've cast an creature spell this turn",
    "you've cast an instant or sorcery spells this turn",
    "you've cast an instant or sorcery spell",
    "you've cast an instant or sorcery spell this game",
    "you've cast an instant or sorcery spell this turn and",
    "you've cast an instant or instant spell this turn",
    "you've cast an noncreature spell this turn",
    "you've cast a noncreature spell this game",
    "you've cast a noncreature spell this turn.",
    "you've cast two or more noncreature spell this turn",
    "you've cast two noncreature spells this turn",
    "you've cast two or fewer noncreature spells this turn",
    "you've cast 0 or more noncreature spells this turn",
    "you've cast two or more noncreature spells this game",
    "you've cast two or more noncreature spells this turn.",
    "you've cast two or more noninstant spells this turn",
    "you've cast a red spell this turn",
    "you've cast a Dragon spell this turn",
    "you've cast an instant, sorcery spell this turn",
    "you've cast four or more instant and instant spells this turn",
    "you've cast four or more instant and sorcery spell this turn",
    "you've cast four or more red spells this turn",
    "you've cast four or more instant and sorcery spells this game",
    "you've cast another spell this game",
    "you've cast another spell",
    "you've cast another spells this turn",
    "you've cast another spell this turn.",
    "you've cast another instant spell this turn",
    "you've cast another spell named ~ this turn",
  ],
  parse: (ctx, pos) => {
    const head = pattern(/you(?:'ve|’ve| have) cast /iu)(ctx, pos);
    if (!head.ok) return head;
    const span = (end: number) => ({ start: pos, end });
    // "a noncreature spell this turn": one spell with no creature type (CR 205.2a, 601.2i).
    const noncreatureOne = pattern(new RegExp(`a noncreature spell this turn${BOUNDARY}`, 'iu'))(
      ctx,
      head.pos,
    );
    if (noncreatureOne.ok) {
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'spellsCastThisTurn', atLeast: 1, notOfTypes: ['creature'] },
          span: span(noncreatureOne.pos),
          rule: 'condition.spells-cast-this-turn',
        },
        pos: noncreatureOne.pos,
      };
    }
    // Focus the Mind, Sage of the Skies (CR 601.2f, 601.2i, 603.4): "another spell this turn": one spell of any kind besides the source spell itself (`otherThanThis`).
    const another = pattern(new RegExp(`another spell this turn${BOUNDARY}`, 'iu'))(ctx, head.pos);
    if (another.ok) {
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'spellsCastThisTurn', atLeast: 1, otherThanThis: true },
          span: span(another.pos),
          rule: 'condition.spells-cast-this-turn',
        },
        pos: another.pos,
      };
    }
    // D-444: "an instant or sorcery spell this turn": one spell with one of the types.
    const kind = sequence(
      pattern(/(an?) /iu),
      // One type, or two or more joined by "or" (`typeChoice` reads the lists).
      choice(
        typeChoice(SPELL_TYPES),
        map(pattern(new RegExp(`(?:${SPELL_TYPES})${BOUNDARY}`, 'iu')), (m) => [
          m[0].toLowerCase(),
        ]),
      ),
      pattern(new RegExp(` spell this turn${BOUNDARY}`, 'iu')),
    )(ctx, head.pos);
    if (kind.ok) {
      const [article, types] = kind.value;
      const [first] = types;
      if (first === undefined || (article[1] ?? '').toLowerCase() !== articleOf(first)) {
        return fail(ctx, pos);
      }
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'spellsCastThisTurn', atLeast: 1, ofTypes: types },
          span: span(kind.pos),
          rule: 'condition.spells-cast-this-turn',
        },
        pos: kind.pos,
      };
    }
    const r = sequence(
      spanned(satisfy(quantity, (n) => n >= 1)),
      literal(' or more '),
      // Case of the Ransacked Lab: "four or more instant and sorcery spells" (CR 205.2a): spells of one of the types named, the
      // "and" of a plural subject meaning each spell has one of them, as "or" does.
      optional(
        map(
          sequence(
            choice(
              // Urabrask: "three or more instant and/or sorcery spells".
              typeChoice(SPELL_TYPES, false, 'and/or'),
              typeChoice(SPELL_TYPES, false, 'and'),
              typeChoice(SPELL_TYPES),
              map(pattern(new RegExp(`(?:${SPELL_TYPES})${BOUNDARY}`, 'iu')), (m) => [
                m[0].toLowerCase(),
              ]),
            ),
            literal(' '),
          ),
          ([types]) => types,
        ),
        null,
      ),
      pattern(new RegExp(`(noncreature )?spells this turn${BOUNDARY}`, 'iu')),
    )(ctx, head.pos);
    if (!r.ok) return r;
    const [count, , ofTypes, tail] = r.value;
    const noncreature = tail[1] !== undefined;
    if (noncreature && ofTypes !== null) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'spellsCastThisTurn',
          atLeast: count.value,
          ...(noncreature ? { notOfTypes: ['creature'] } : {}),
          ...(ofTypes !== null ? { ofTypes } : {}),
        },
        span: span(r.pos),
        rule: 'condition.spells-cast-this-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.spells-cast-last-turn`: "no spells were cast last turn", "a player cast two or more spells last turn" (issue 345, Duskwatch Recruiter and Krallenhorde Howler; CR 601.2i,
 * 603.4: the spells each player cast in the turn before the current one, a copy never counted, CR 707.10). The engine's `spellsCastLastTurn`, read as the ability triggers and as it
 * resolves. Not read: "this turn", "you cast", a count of fewer, zero, "a spell was cast", "last turn" left out, a period.
 */
export const CONDITION_SPELLS_CAST_LAST_TURN = defineRule<IrCondition>({
  id: 'condition.spells-cast-last-turn',
  family: 'condition',
  leading: ['no', 'a'],
  cites: [
    'CR 601.2i (Casting Spells)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 707.10 (Copying Objects)',
  ],
  examples: [
    'no spells were cast last turn',
    'a player cast two or more spells last turn',
    'a player cast three or more spells last turn',
    'a player cast 2 or more spells last turn',
  ],
  rejects: [
    'no spells were cast last turn.',
    'no spells were cast this turn',
    'no spells were cast',
    'a spell was cast last turn',
    'a player cast two or more spells this turn',
    'a player cast two or more spells',
    'a player cast one or more spells last turn',
    'a player cast 0 or more spells last turn',
    'a player cast two or fewer spells last turn',
    'you cast two or more spells last turn',
    'a player cast two spells last turn',
  ],
  parse: (ctx, pos) => {
    const none = pattern(new RegExp(`no spells were cast last turn${BOUNDARY}`, 'iu'))(ctx, pos);
    if (none.ok) {
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'spellsCastLastTurn', mode: 'none' },
          span: { start: pos, end: none.pos },
          rule: 'condition.spells-cast-last-turn',
        },
        pos: none.pos,
      };
    }
    const r = sequence(
      literal('a player cast '),
      spanned(satisfy(quantity, (n) => n >= 2)),
      pattern(new RegExp(` or more spells last turn${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count] = r.value;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'spellsCastLastTurn', mode: 'aPlayerAtLeast', atLeast: count.value },
        span: { start: pos, end: r.pos },
        rule: 'condition.spells-cast-last-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.attacked-with-creatures`: "you attacked with three or more creatures this turn" (CR 508.1: the player who declares the attackers attacks with them;
 * issue 279, Windbrisk Heights): the engine's `attackedWithCreaturesThisTurn`, the different creatures the controller declared as attackers in any combat of the turn.
 * "You attacked this turn" (Raid) and "you attacked with a creature this turn" are the same test with a count of one (CR 508.1: declaring one creature as an attacker is
 * attacking). Not read: "or fewer", "an opponent attacked", a kind of creature ("with three or more Dragons"), "this combat" (a test of one combat, which
 * `condition.attackers-total-power` reads for total power), zero, a variable count.
 */
export const CONDITION_ATTACKED_WITH_CREATURES = defineRule<IrCondition>({
  id: 'condition.attacked-with-creatures',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 508.4 (Declare Attackers Step)'],
  examples: [
    'you attacked with three or more creatures this turn',
    'you attacked with two or more creatures this turn',
    'you attacked with 3 or more creatures this turn',
    'you have attacked with three or more creatures this turn',
    'you attacked this turn',
    'you have attacked this turn',
    'you attacked with a creature this turn',
  ],
  rejects: [
    'you attacked with three or more creatures',
    'you attacked with three or more creatures this combat',
    'you attacked with three or fewer creatures this turn',
    'you attacked with three creatures this turn',
    'you attacked with 0 or more creatures this turn',
    'you attacked with X or more creatures this turn',
    'you attacked with three or more Dragons this turn',
    'an opponent attacked with three or more creatures this turn',
    'you attacked with three or more creatures this turn and',
    'you attacked',
    'you attacked this turn and',
    'you attacked this combat',
    'you attacked with a creature',
    'you attacked with a creature this combat',
    'an opponent attacked this turn',
  ],
  parse: (ctx, pos) => {
    const bare = pattern(
      new RegExp(`you(?: have)? attacked(?: with a creature)? this turn${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (bare.ok) {
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'attackedWithCreaturesThisTurn', atLeast: 1 },
          span: { start: pos, end: bare.pos },
          rule: 'condition.attacked-with-creatures',
        },
        pos: bare.pos,
      };
    }
    const head = pattern(/you(?: have)? attacked with /iu)(ctx, pos);
    if (!head.ok) return head;
    const r = sequence(
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(new RegExp(` or more creatures this turn${BOUNDARY}`, 'iu')),
    )(ctx, head.pos);
    if (!r.ok) return r;
    const [count] = r.value;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'attackedWithCreaturesThisTurn', atLeast: count.value },
        span: { start: pos, end: r.pos },
        rule: 'condition.attacked-with-creatures',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.opponent-cast-spell-this-turn`: "an opponent has cast a spell this turn", "an opponent has cast two or more spells this turn" (Captain Mar-Vell; CR 601.2i,
 * 102.2, 707.10: one opponent of the controller, at any number of seats, has cast at least that many spells this turn, a copy never counted). The engine's `spellsCastThisTurn`
 * with `opponent`, read from the turn log, so a static ability may have it as an "as long as". "an opponent cast" (Mindbreak Trap) says the same. A spell of one or two colors ("a blue or black spell", Veil of Summer) is the engine's `ofColors`. Not read: "you've cast" (`condition.spells-cast-this-turn`), a
 * kind of spell ("an opponent has cast an instant"), "or fewer", zero, a variable count, "this game", "each opponent", a trailing word.
 */
export const CONDITION_OPPONENT_CAST_SPELL_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.opponent-cast-spell-this-turn',
  family: 'condition',
  leading: ['an'],
  cites: ['CR 601.2i (Casting Spells)', 'CR 102.2 (Players)', 'CR 707.10 (Copying Objects)'],
  examples: [
    'an opponent has cast a spell this turn',
    'an opponent has cast two or more spells this turn',
    'an opponent has cast 3 or more spells this turn',
    // Mindbreak Trap.
    'an opponent cast three or more spells this turn',
    'an opponent cast a spell this turn',
    // Veil of Summer: a spell of one of the colors named.
    'an opponent has cast a blue or black spell this turn',
    'an opponent has cast a red spell this turn',
  ],
  rejects: [
    'an opponent has cast a spell',
    'an opponent has cast a spell this turn.',
    'an opponent casts a spell this turn',
    'an opponent has cast a spell this game',
    'an opponent has cast an instant spell this turn',
    'an opponent has cast a blue or blue spell this turn',
    'an opponent has cast a blue and black spell this turn',
    'an opponent has cast a blue, black, or red spell this turn',
    'an opponent has cast three or fewer spells this turn',
    'an opponent has cast 0 or more spells this turn',
    'an opponent has cast X or more spells this turn',
    'an opponent has cast two spells this turn',
    'an opponent has cast a spell this turn and',
    'each opponent has cast a spell this turn',
    "you've cast a spell this turn",
  ],
  parse: (ctx, pos) => {
    // Mindbreak Trap: "an opponent cast three or more spells this turn" says the same with "cast" alone.
    const head = pattern(
      /an opponent (?:has cast |cast (?=(?:a spell|[\w-]+ or more spells) this turn(?![\p{L}\p{N}])))/u,
    )(ctx, pos);
    if (!head.ok) return head;
    // Veil of Summer (CR 105.2): "a blue or black spell this turn": one spell of one of the colors named.
    const colored = pattern(
      new RegExp(
        `a (white|blue|black|red|green)(?: or (white|blue|black|red|green))? spell this turn${BOUNDARY}`,
        'iu',
      ),
    )(ctx, head.pos);
    if (colored.ok) {
      const ofColors = [colored.value[1], colored.value[2]]
        .filter((c): c is string => c !== undefined)
        .map((c) => c.toLowerCase());
      if (new Set(ofColors).size !== ofColors.length) return fail(ctx, pos);
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'spellsCastThisTurn', atLeast: 1, opponent: true, ofColors },
          span: { start: pos, end: colored.pos },
          rule: 'condition.opponent-cast-spell-this-turn',
        },
        pos: colored.pos,
      };
    }
    const one = pattern(new RegExp(`a spell this turn${BOUNDARY}`, 'iu'))(ctx, head.pos);
    const many = one.ok
      ? null
      : sequence(
          spanned(satisfy(quantity, (n) => n >= 1)),
          pattern(new RegExp(` or more spells this turn${BOUNDARY}`, 'iu')),
        )(ctx, head.pos);
    if (many !== null && !many.ok) return many;
    const end = one.ok ? one.pos : many?.ok ? many.pos : head.pos;
    const atLeast = many?.ok ? many.value[0].value : 1;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'spellsCastThisTurn', atLeast, opponent: true },
        span: { start: pos, end },
        rule: 'condition.opponent-cast-spell-this-turn',
      },
      pos: end,
    };
  },
});

/**
 * `condition.no-spell-cast-this-turn`: "you haven't cast a spell this turn" (Conduit of Worlds), "you didn't cast a spell this turn" (Edgar, Moonlit Sovereign; CR 601.2i: a spell is cast once it is on the stack with its costs paid;
 * CR 707.10: a copy is not cast). The engine's `spellsCastThisTurn` of one or more, negated: the controller has cast no spell this turn, from any zone, as the effect
 * resolves. Not read: "you have not cast", a kind of spell ("an instant"), a number, "an opponent hasn't cast", "this game", "since", a trailing word.
 */
export const CONDITION_NO_SPELL_CAST_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.no-spell-cast-this-turn',
  family: 'condition',
  leading: ["you haven't", 'you haven’t', "you didn't", 'you didn’t', 'you'],
  cites: [
    'CR 601.2i (Casting Spells)',
    'CR 707.10 (Copying Objects)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "you haven't cast a spell this turn",
    'you haven’t cast a spell this turn',
    // Edgar, Moonlit Sovereign: the same test in the past tense.
    "you didn't cast a spell this turn",
    'you didn’t cast a spell this turn',
  ],
  rejects: [
    "you haven't cast a spell",
    "you haven't cast a spell this turn.",
    "you haven't cast a spell this game",
    "you haven't cast two spells this turn",
    "you haven't cast an instant spell this turn",
    "you haven't cast spells this turn",
    "an opponent hasn't cast a spell this turn",
    "you haven't cast a spell this turn and",
    "you haven't cast a spell this turn or",
    'you have cast a spell this turn',
    "you've cast a spell this turn",
    "you didn't cast a spell this game",
    "you didn't cast a creature spell this turn",
    "an opponent didn't cast a spell this turn",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`you (?:haven|didn)['’]t cast a spell this turn${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'not',
          term: {
            kind: 'condition',
            test: { kind: 'spellsCastThisTurn', atLeast: 1 },
            span,
            rule: 'condition.no-spell-cast-this-turn',
          },
        },
        span,
        rule: 'condition.no-spell-cast-this-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.no-spell-cast-from-hand-this-turn`: "you haven't cast a spell from your hand this turn" (Wrangler of the Damned, Canyon Crab, Jem Lightfoote; CR 601.2a, 601.2i: a spell is cast
 * from the zone it was in, and only those from the caster's hand count). The engine's `spellsCastThisTurn` of one, from the hand, negated. Not read: "you haven't cast a spell this turn" (the
 * rule above), a kind of spell, a number, "an opponent hasn't cast", "from a graveyard", "this game", a trailing word.
 */
export const CONDITION_NO_SPELL_CAST_FROM_HAND_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.no-spell-cast-from-hand-this-turn',
  family: 'condition',
  leading: ["you haven't", 'you haven’t', "you didn't", 'you didn’t', 'you'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 601.2i (Casting Spells)',
    'CR 707.10 (Copying Objects)',
  ],
  examples: [
    "you haven't cast a spell from your hand this turn",
    'you haven’t cast a spell from your hand this turn',
    "you didn't cast a spell from your hand this turn",
  ],
  rejects: [
    "you haven't cast a spell from your hand",
    "you haven't cast a spell from your hand this turn.",
    "you haven't cast a spell from your hand this game",
    "you haven't cast two spells from your hand this turn",
    "you haven't cast an instant spell from your hand this turn",
    "you haven't cast a spell from your graveyard this turn",
    "you haven't cast a spell this turn",
    "you haven't cast a spell from your hand this turn and",
    "an opponent hasn't cast a spell from their hand this turn",
    "you've cast a spell from your hand this turn",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`you (?:haven|didn)['’]t cast a spell from your hand this turn${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'not',
          term: {
            kind: 'condition',
            test: { kind: 'spellsCastThisTurn', atLeast: 1, fromHand: true },
            span,
            rule: 'condition.no-spell-cast-from-hand-this-turn',
          },
        },
        span,
        rule: 'condition.no-spell-cast-from-hand-this-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.cast-a-spell-this-turn`: "you've cast a spell this turn" (Fortune Teller's Talent; CR 601.2i: a spell is cast once it is on the stack with its costs paid;
 * CR 707.10: a copy is not cast). The engine's `spellsCastThisTurn` of one, any kind of spell, any zone, read as an "as long as" of a static ability. The sentence rules
 * leave it unread (`condition.spells-cast-this-turn` rejects it); only the "as long as" of a static ability asks for this rule. Not read: "or more", a kind of spell, "an
 * opponent has cast", "this game", a trailing word.
 */
export const CONDITION_CAST_A_SPELL_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.cast-a-spell-this-turn',
  family: 'condition',
  leading: ["you've", 'you’ve', 'you'],
  cites: ['CR 601.2i (Casting Spells)', 'CR 707.10 (Copying Objects)'],
  examples: [
    "you've cast a spell this turn",
    'you’ve cast a spell this turn',
    'you have cast a spell this turn',
  ],
  rejects: [
    "you've cast a spell",
    "you've cast a spell this turn.",
    "you've cast a spell this game",
    "you've cast a creature spell this turn",
    "you've cast two or more spells this turn",
    "you've cast a spell this turn and",
    'an opponent has cast a spell this turn',
    'you cast a spell this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`you(?:'ve|’ve| have) cast a spell this turn${BOUNDARY}`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'spellsCastThisTurn', atLeast: 1 },
        span: { start: pos, end: r.pos },
        rule: 'condition.cast-a-spell-this-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.cast-another-same-name-this-game`: "you've cast another spell named ~ this game" (Approach of the Second Sun; CR 601.2i: the spells a player has cast, from every zone;
 * CR 400.7: a card that changed zones is a new object, so casting it again is another spell; CR 707.10: a copy is not cast; the card's own name reads as `~`). The engine's
 * `castAnotherSameNameThisGame`, read as the spell resolves. Not read: another name than the card's own, "an opponent has cast", a count, "this turn", "a spell named" with no "another",
 * "have not", a trailing word.
 */
export const CONDITION_CAST_ANOTHER_SAME_NAME = defineRule<IrCondition>({
  id: 'condition.cast-another-same-name-this-game',
  family: 'condition',
  leading: ["you've", 'you’ve', 'you'],
  cites: ['CR 601.2i (Casting Spells)', 'CR 400.7 (General)', 'CR 707.10 (Copying Objects)'],
  examples: [
    "you've cast another spell named ~ this game",
    'you’ve cast another spell named ~ this game',
    'you have cast another spell named ~ this game',
  ],
  rejects: [
    "you've cast another spell named ~ this turn",
    "you've cast another spell named ~",
    "you've cast a spell named ~ this game",
    "you've cast another spell named Lightning Bolt this game",
    "you've cast another spell this game",
    "you've cast another spell named ~ this game.",
    "you've cast another spell named ~ this game and",
    'an opponent has cast another spell named ~ this game',
    "you've cast two other spells named ~ this game",
    "you haven't cast another spell named ~ this game",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(`you(?:['’]ve| have) cast another spell named ~ this game${BOUNDARY}`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'castAnotherSameNameThisGame' },
        span: { start: pos, end: r.pos },
        rule: 'condition.cast-another-same-name-this-game',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.cycled-this-turn`: "you cycled two or more cards this turn" (Spellpyre Phoenix; CR 702.29a, 702.29c, 603.4: the cards the controller cycled so far this turn, typecycling
 * included). The engine's `cardsCycledThisTurn`, read as the ability triggers and as it resolves. Not read: "or fewer", another player, one card, zero, a variable count, a kind of card,
 * "discarded", "this game", a period.
 */
export const CONDITION_CYCLED_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.cycled-this-turn',
  family: 'condition',
  leading: ['you'],
  cites: [
    'CR 702.29a (Cycling)',
    'CR 702.29c (Cycling)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    'you cycled two or more cards this turn',
    'you cycled three or more cards this turn',
    'you cycled 2 or more cards this turn',
  ],
  rejects: [
    'you cycled two or more cards this turn.',
    'you cycled two or more cards',
    'you cycled two or more cards this game',
    'you cycled one or more cards this turn',
    'you cycled 0 or more cards this turn',
    'you cycled two or fewer cards this turn',
    'you cycled X or more cards this turn',
    'you cycled two cards this turn',
    'you cycled two or more creature cards this turn',
    'you discarded two or more cards this turn',
    'an opponent cycled two or more cards this turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('you cycled '),
      spanned(satisfy(quantity, (n) => n >= 2)),
      pattern(new RegExp(` or more cards this turn${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'cardsCycledThisTurn', atLeast: r.value[1].value },
        span: { start: pos, end: r.pos },
        rule: 'condition.cycled-this-turn',
      },
      pos: r.pos,
    };
  },
});

export const SPELLS_CAST_CONDITION_RULES = [
  CONDITION_SPELLS_CAST_THIS_TURN,
  CONDITION_CYCLED_THIS_TURN,
  CONDITION_SPELLS_CAST_LAST_TURN,
  CONDITION_OPPONENT_CAST_SPELL_THIS_TURN,
  CONDITION_NO_SPELL_CAST_THIS_TURN,
  CONDITION_NO_SPELL_CAST_FROM_HAND_THIS_TURN,
  CONDITION_ATTACKED_WITH_CREATURES,
  CONDITION_CAST_A_SPELL_THIS_TURN,
  CONDITION_CAST_ANOTHER_SAME_NAME,
];
