/**
 * Static ability rules of stage P32 (D-145, D-147): what the engine's Dinosaurs slice reads. "~ can't attack or block unless you control
 * another creature with power 4 or greater" (a restriction of the permanent itself, lifted while a condition holds, CR 508.1a, 509.1a),
 * "Enchanted creature loses all abilities and is a green Elk creature with base power and toughness 3/3" (layers 4, 5, 6 and 7b, CR
 * 613.1d to 613.1f, 613.4b) and "Equipped creature gets +X/+X, where X is the greatest mana value among your commanders" (CR 613.4c).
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
  sequence,
} from '../../combinators';
import type {
  IrAmount,
  IrBasePt,
  IrCondition,
  IrNoun,
  IrStatic,
  IrStaticEffect,
} from '../../ir/types';
import { UNLESS_CONDITIONS } from '../condition/dinosaurs';
import { BASE_PT, COLOR, CREATURE_TYPE_LIST } from '../effect/becomes';
import { KEYWORD_WORDS } from '../keyword/list';
import { CARD_TYPES, typeWords } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { HAS_WHAT } from './grants';
import { restrictionEffects } from './restriction-words';

const PERIOD = literal('.');

function staticOf(
  rule: string,
  subject: IrNoun,
  effects: readonly IrStaticEffect[],
  start: number,
  end: number,
): IrStatic {
  return { kind: 'static', subject, effects, span: { start, end }, rule };
}

/**
 * `static.cant-attack-block-unless`: "~ can't attack or block unless you control another creature with power 4 or greater.", "~ can't
 * attack unless you control a Dragon.", "~ can't block unless you have 30 or more life." (CR 508.1a, 509.1a, 101.2: the permanent
 * can't, except while the condition holds). The subject is `~`; the condition is a test of the game read for its controller as the attack
 * or the block is declared. Not read: another subject, "can't attack you", "can't be blocked unless".
 */
export const STATIC_CANT_ATTACK_BLOCK_UNLESS = defineRule<IrStatic>({
  id: 'static.cant-attack-block-unless',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 508.1a (Declare Attackers Step)',
    'CR 509.1a (Declare Blockers Step)',
    'CR 101.2 (Golden Rules)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "~ can't attack or block unless you control another creature with power 4 or greater.",
    '~ can’t attack or block unless you control another creature with power 4 or greater.',
    "~ can't attack unless you control a Dragon.",
    "~ can't block unless you control a Dragon.",
    "~ can't attack or block unless you control a commander.",
    "~ can't attack unless you have 30 or more life.",
    "~ can't attack or block unless you have the city's blessing.",
    // The Ancient One (Descend 8): a count of the cards of a zone.
    "~ can't attack or block unless there are eight or more permanent cards in your graveyard.",
    // Relic Golem, Hazoret the Fervent, Technodrome, Patchwork Beastie, Slumbering Dragon.
    "~ can't attack or block unless an opponent has eight or more cards in their graveyard.",
    "~ can't attack or block unless you have one or fewer cards in hand.",
    "~ can't attack or block unless its power is 6 or greater.",
    "~ can't attack or block unless there are four or more card types among cards in your graveyard.",
    "~ can't attack or block unless it has five or more +1/+1 counters on it.",
  ],
  rejects: [
    "~ can't attack or block unless a player has no cards in hand.",
    "~ can't attack or block unless there are eight permanent cards in your graveyard.",
    "~ can't attack or block unless you control another creature with power 4 or greater",
    "~ can't attack or block unless",
    "~ can't attack or block unless it is raining.",
    "~ can't attack or block.",
    "~ can't attack unless you control a Dragon and draw a card.",
    "~ can't be blocked unless you control a Dragon.",
    "~ can't attack or block unless an opponent controls a Dragon.",
    "~ can't block unless you control a Plains.",
    "Creatures you control can't attack unless you control a Dragon.",
    "~ can't attack, block, or crew unless you control a Dragon.",
    "~ can't block or attack unless you control a Dragon.",
  ],
  parse: (ctx, pos) => {
    // Read quietly up to the condition: a line the grammar still does not read ("~ can't block unless you control a Plains") stops
    // where the statements of `~` stopped before (at " unless").
    const r = sequence(
      quiet(
        sequence(
          spanned(literal('~')),
          pattern(/ can['’]t (attack or block|attack|block) unless /iu),
          family<IrCondition>('condition', { only: UNLESS_CONDITIONS }),
        ),
      ),
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    const [[self, words, unless]] = r.value;
    const which = (words[1] ?? '').toLowerCase();
    const restrictions: ('cantAttack' | 'cantBlock')[] =
      which === 'attack or block'
        ? ['cantAttack', 'cantBlock']
        : which === 'attack'
          ? ['cantAttack']
          : ['cantBlock'];
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: self.span,
      rule: 'static.cant-attack-block-unless',
    };
    return {
      ok: true,
      value: staticOf(
        'static.cant-attack-block-unless',
        subject,
        [{ kind: 'restrictUnless', restrictions, unless }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * What the permanent is: "a green Elk creature with base power and toughness 3/3". An article, a color word or "colorless" (optional), one
 * or more creature types, one or more card types, and base power and toughness (optional). At least one creature type: the types
 * listed replace the creature types the permanent has (CR 205.3d), and a text that names none would leave that to guesswork.
 */
interface IsA {
  readonly colors: readonly string[] | null;
  readonly subtypes: readonly string[];
  readonly cardTypes: readonly string[];
  readonly basePt: { readonly power: number; readonly toughness: number } | null;
  /** "... named Legitimate Businessperson" (Witness Protection, CR 612.8): the name it has instead of its own, as written; null when not said. */
  readonly name: string | null;
  readonly end: number;
}

/** "green and white": two color words (CR 105.1, 105.3); "colorless" is not one of them. */
const TWO_COLORS: Parser<readonly string[]> = (ctx, pos) => {
  const r = sequence(COLOR, literal(' and '), COLOR)(ctx, pos);
  if (!r.ok) return r;
  const [first, , second] = r.value;
  if (first.length !== 1 || second.length !== 1 || first[0] === second[0]) return fail(ctx, pos);
  return { ok: true, value: [...first, ...second], pos: r.pos };
};

/**
 * " named Legitimate Businessperson" before the period that ends the statement (CR 612.8, 201.2): a name of capitalized words, not the card's own (`~`), read up to the period.
 */
const NAMED: Parser<string> = map(pattern(/ named ([A-Z][^.~]*?)(?=\.)/u), (m) => m[1] ?? '');

const IS_A: Parser<IsA> = (ctx, pos) => {
  const r = sequence(
    pattern(/an? /iu),
    optional(
      // Witness Protection (CR 105.3): "a green and white Citizen creature".
      map(sequence(choice(TWO_COLORS, COLOR), literal(' ')), ([colors]) => colors),
      null,
    ),
    CREATURE_TYPE_LIST,
    // Eye of Nidhogg (CR 205.1a, 205.3d): "a black Dragon with base power and toughness 4/2" names no card type: the creature types are replaced and the
    // card types stay. Only with base power and toughness, so "is a green Elk." is still not read.
    choice(
      map(
        sequence(
          literal(' '),
          typeWords(CARD_TYPES, false),
          optional(
            map(sequence(literal(' with '), BASE_PT('static.attached-becomes')), ([, pt]) => pt),
            null,
          ),
        ),
        ([, cardTypes, basePt]) => ({ cardTypes, basePt }),
      ),
      map(sequence(literal(' with '), BASE_PT('static.attached-becomes')), ([, basePt]) => ({
        cardTypes: [] as string[],
        basePt: basePt as IrBasePt | null,
      })),
    ),
  )(ctx, pos);
  if (!r.ok) return r;
  const [, colors, subtypes, { cardTypes, basePt }] = r.value;
  // Witness Protection (CR 612.8): "... creature with base power and toughness 1/1 named Legitimate Businessperson.": only after card types, as the type line it has then.
  const named = cardTypes.length > 0 ? NAMED(ctx, r.pos) : null;
  const end = named?.ok ? named.pos : r.pos;
  return {
    ok: true,
    value: {
      colors,
      subtypes,
      cardTypes,
      basePt: basePt === null ? null : { power: basePt.power, toughness: basePt.toughness },
      name: named?.ok ? named.value : null,
      end,
    },
    pos: end,
  };
};

/**
 * `static.attached-becomes`: "Enchanted creature loses all abilities and is a green Elk creature with base power and toughness 3/3.",
 * "Enchanted creature is a blue Frog creature.", "Equipped creature loses all abilities." (CR 613.1d types, 613.1e colors, 613.1f
 * abilities, 613.4b base power and toughness, 303.4b, 301.5a: what the Aura or Equipment gives the permanent it is attached to). The
 * types and the creature types listed replace those the permanent has (CR 205.1a, 205.3d) and the color words replace its colors; "in
 * addition to its other types" is another statement and is not read. "... named Legitimate Businessperson" (Witness Protection, CR 612.8) sets the
 * name too. In the order of the layers: the abilities, the types, the colors, the base power and toughness.
 */
export const STATIC_ATTACHED_BECOMES = defineRule<IrStatic>({
  id: 'static.attached-becomes',
  family: 'static',
  leading: ['enchanted', 'equipped'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1a (Card Types)',
    'CR 205.3d (Subtypes)',
    'CR 612.8 (Text-Changing Effects)',
  ],
  examples: [
    'Enchanted creature loses all abilities and is a green Elk creature with base power and toughness 3/3.',
    'Enchanted creature loses all abilities.',
    'Equipped creature loses all abilities.',
    'Enchanted creature is a blue Frog creature.',
    'Enchanted creature is a Frog creature with base power and toughness 1/1.',
    'Enchanted creature loses all abilities and is a Frog creature.',
    // Stage P50 (D-207): and a restriction.
    "Enchanted creature loses all abilities and doesn't untap during its controller's untap step.",
    // Observed Stasis: two restrictions after the loss of abilities.
    "Enchanted creature loses all abilities and can't attack or block.",
    // Eye of Nidhogg: no card type named, the creature types replaced, keywords given and goaded.
    'Enchanted creature is a black Dragon with base power and toughness 4/2, has flying and deathtouch, and is goaded.',
    'Enchanted creature is a Dragon with base power and toughness 4/2 and is goaded.',
    // Issue 89 (D-642): what the effect gives is kept, everything else is lost.
    'Enchanted creature is an Insect artifact creature with base power and toughness 0/1 and has indestructible, and it loses all other abilities, card types, and creature types.',
    // Lignify: the loss of abilities written after what the creature is.
    'Enchanted creature is a Treefolk with base power and toughness 0/4 and loses all abilities.',
    // Kasmina's Transmutation: the loss of abilities and the base power and toughness alone.
    'Enchanted creature loses all abilities and has base power and toughness 1/1.',
    // Witness Protection (CR 105.3, 612.8): two colors, and the name it has instead of its own.
    'Enchanted creature loses all abilities and is a green and white Citizen creature with base power and toughness 1/1 named Legitimate Businessperson.',
    'Enchanted creature is a blue and black Frog creature.',
  ],
  rejects: [
    'Enchanted creature is a Treefolk with base power and toughness 0/4 and loses all abilities',
    'Enchanted creature is a Treefolk with base power and toughness 0/4 and loses flying.',
    'Enchanted creature is a Treefolk with base power and toughness 0/4 and loses all abilities and has flying.',
    'Enchanted creature is a black Dragon with base power and toughness 4/2, has flying and deathtouch, and is goaded',
    'Enchanted creature is a black Dragon with base power and toughness 4/2, has flying and flying.',
    'Enchanted creature is a black Dragon with base power and toughness 4/2 and has flying.',
    'Enchanted creature is an Insect artifact creature with base power and toughness 0/1 and has indestructible, and it loses all other abilities, card types, and creature types',
    'Enchanted creature is an Insect artifact creature with base power and toughness 0/1 and has indestructible and it loses all other abilities, card types, and creature types.',
    'Enchanted creature is an Insect artifact creature with base power and toughness 0/1 and has indestructible, and it loses all other abilities.',
    'Enchanted creature is an Insect artifact creature with base power and toughness 0/1 and has, and it loses all other abilities, card types, and creature types.',
    'Enchanted creature loses all abilities and is an Insect artifact creature and has indestructible, and it loses all other abilities, card types, and creature types.',
    'Enchanted creature loses all abilities and is a green Elk creature with base power and toughness 3/3',
    'Enchanted creature loses all abilities and is a green Elk.',
    'Enchanted creature loses all abilities and is a green creature.',
    'Enchanted creature loses all abilities and is green.',
    'Enchanted creature loses all abilities and is a green Elk creature in addition to its other types.',
    'Enchanted creature loses all abilities and gets +1/+1.',
    'Enchanted creature loses flying.',
    'Enchanted creature loses all abilities and is a green Elk creature with power and toughness 3/3.',
    'Enchanted creature is a green Elk creature and has flying.',
    'Enchanted creature is a green Banana creature.',
    '~ loses all abilities.',
    'Enchanted creatures lose all abilities.',
    "Enchanted creature loses all abilities and doesn't untap during its controller's untap step",
    "Enchanted creature loses all abilities and doesn't untap during your untap step.",
    "Enchanted creature loses all abilities and can't attack and doesn't untap during its controller's untap step.",
    'Enchanted creature loses all abilities and has base power and toughness 1/1',
    'Enchanted creature loses all abilities and has base power 1/1.',
    'Enchanted creature loses all abilities and has base power and toughness 1/1 and flying.',
    'Enchanted creature loses all abilities and is a green and white Citizen creature with base power and toughness 1/1 named Legitimate Businessperson',
    'Enchanted creature loses all abilities and is a green and green Citizen creature with base power and toughness 1/1.',
    'Enchanted creature loses all abilities and is a green and colorless Citizen creature with base power and toughness 1/1.',
    'Enchanted creature loses all abilities and is a green Citizen creature with base power and toughness 1/1 named ~.',
    'Enchanted creature loses all abilities and is a green Citizen creature with base power and toughness 1/1 named legitimate businessperson.',
    'Enchanted creature is a black Dragon with base power and toughness 4/2 named Smaug.',
  ],
  parse: (ctx, pos) => {
    const subject = family<IrNoun>('noun', { only: ['noun.attached-permanent'] })(ctx, pos);
    if (!subject.ok) return subject;
    const lose = pattern(/ loses all abilities(?![\p{L}\p{N}])/iu)(ctx, subject.pos);
    // "... and doesn't untap during its controller's untap step" (stage P50, D-207, CR 502.3): Enchanted River's Grasp. The restriction is the Aura's
    // own static ability about the creature, which losing its abilities does not take away (CR 613.11).
    const noUntap = lose.ok
      ? sequence(literal(' and '), restrictionEffects('attached'))(ctx, lose.pos)
      : null;
    if (lose.ok && noUntap?.ok) {
      const finish = PERIOD(ctx, noUntap.pos);
      if (!finish.ok) return finish;
      return {
        ok: true,
        value: staticOf(
          'static.attached-becomes',
          subject.value,
          [{ kind: 'loseAllAbilities' }, ...noUntap.value[1]],
          pos,
          finish.pos,
        ),
        pos: finish.pos,
      };
    }
    // Kasmina's Transmutation (CR 613.1f, 613.4b): "loses all abilities and has base power and toughness 1/1." The numbers alone, in layer 7b; the
    // types stay.
    const hasPt = lose.ok
      ? sequence(literal(' and has '), BASE_PT('static.attached-becomes'), PERIOD)(ctx, lose.pos)
      : null;
    if (hasPt?.ok) {
      const [, pt] = hasPt.value;
      return {
        ok: true,
        value: staticOf(
          'static.attached-becomes',
          subject.value,
          [
            { kind: 'loseAllAbilities' },
            { kind: 'basePt', power: pt.power, toughness: pt.toughness },
          ],
          pos,
          hasPt.pos,
        ),
        pos: hasPt.pos,
      };
    }
    const afterLose = lose.ok ? lose.pos : subject.pos;
    const is = pattern(lose.ok ? / and is / : / is /)(ctx, afterLose);
    // "loses all abilities" alone, or with "and is ...", or "is ..." alone.
    if (!lose.ok && !is.ok) return fail(ctx, subject.pos);
    let what: IsA | null = null;
    let end = afterLose;
    if (is.ok) {
      const parsed = IS_A(ctx, is.pos);
      if (!parsed.ok) return parsed;
      what = parsed.value;
      end = parsed.pos;
    }
    // D-642 (CR 613.1f, 613.1d): "... and has indestructible, and it loses all other abilities, card types, and creature types.": what the effect gives is kept and
    // everything else is lost, so the abilities are lost first and then the keywords given, in the order written (the layers keep that order for one permanent).
    let given: readonly string[] = [];
    let loseOthers = false;
    // Lignify (CR 613.1f, 613.4b): "is a Treefolk with base power and toughness 0/4 and loses all abilities." The loss of abilities is written after what
    // the permanent is; it is the same layer 6 effect as the one written first, and the types and the numbers stay in their own layers.
    let loseAfter = false;
    if (what !== null && !lose.ok) {
      const after = pattern(/ and loses all abilities(?![\p{L}\p{N}])/iu)(ctx, end);
      if (after.ok) {
        loseAfter = true;
        end = after.pos;
      }
    }
    if (what !== null && !lose.ok && !loseAfter) {
      const tail = sequence(
        literal(' and has '),
        KEYWORD_WORDS,
        literal(', and it loses all other abilities, card types, and creature types'),
      )(ctx, end);
      if (tail.ok) {
        given = tail.value[1];
        loseOthers = true;
        end = tail.pos;
      }
    }
    // Eye of Nidhogg (CR 613.1f, 701.15b): "..., has flying and deathtouch, and is goaded.": what the permanent has besides what it is, and that it is
    // goaded by the controller of the Aura (the `goaded` restriction of an attached permanent).
    let goaded = false;
    if (what !== null && !lose.ok && !loseOthers && !loseAfter) {
      const has = sequence(literal(', has '), KEYWORD_WORDS)(ctx, end);
      if (has.ok) {
        given = has.value[1];
        end = has.pos;
      }
      const goad = pattern(/(?:, and | and |, )is goaded(?![\p{L}\p{N}'’])/iu)(ctx, end);
      if (goad.ok) {
        goaded = true;
        end = goad.pos;
      }
    }
    const finish = PERIOD(ctx, end);
    if (!finish.ok) return finish;
    const effects: IrStaticEffect[] = [];
    if (lose.ok || loseOthers || loseAfter) effects.push({ kind: 'loseAllAbilities' });
    if (what !== null) {
      effects.push({
        kind: 'replaceTypes',
        cardTypes: what.cardTypes,
        subtypes: what.subtypes,
        ...(what.name === null ? {} : { name: what.name }),
      });
      for (const keyword of given) effects.push({ kind: 'grantKeyword', keyword });
      if (what.colors !== null) effects.push({ kind: 'setColors', colors: what.colors });
      if (what.basePt !== null) {
        effects.push({
          kind: 'basePt',
          power: what.basePt.power,
          toughness: what.basePt.toughness,
        });
      }
    }
    if (goaded) effects.push({ kind: 'restriction', restriction: 'goaded' });
    return {
      ok: true,
      value: staticOf('static.attached-becomes', subject.value, effects, pos, finish.pos),
      pos: finish.pos,
    };
  },
});

/**
 * `static.pt-amount`: "Equipped creature gets +X/+X, where X is the greatest mana value among your commanders.", "~ gets +X/+0, where
 * X is the number of artifacts you control." (CR 613.4c, 611.3a, 107.3c: X is what the text defines it as, and the bonus follows the
 * board). The subject is `~` or the permanent an Aura or Equipment is attached to; the stats that say X get the amount, the others
 * nothing. The lowering reads the commanders' mana value and a count of permanents, and refuses the other amounts.
 */
export const STATIC_PT_AMOUNT = defineRule<IrStatic>({
  id: 'static.pt-amount',
  family: 'static',
  leading: [],
  cites: [
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 611.3a (Continuous Effects)',
    'CR 107.3c (Numbers and Symbols)',
    'CR 903.3 (Commander)',
  ],
  examples: [
    'Equipped creature gets +X/+X, where X is the greatest mana value among your commanders.',
    'Enchanted creature gets +X/+0, where X is the greatest mana value among your commanders.',
    '~ gets +0/+X, where X is the number of artifacts you control.',
    'Equipped creature gets +X/+X, where X is the number of creatures you control.',
    // Issue 128 (Knowledge Is Power, CR 613.4c, 611.3a): a group of permanents gets the bonus.
    'Creatures you control get +X/+X, where X is the greatest mana value among your commanders.',
    "Creatures you control get +X/+X, where X is the number of cards you've drawn this turn.",
    // Hancock, Ghoulish Mayor (CR 613.4c, 122.1): "each" is one creature at a time.
    "Each other creature you control that's a Zombie or Mutant gets +X/+X, where X is the number of counters on ~.",
    'Each creature you control gets +X/+0, where X is the number of artifacts you control.',
    // Drach'Nyen (CR 607.2a, 613.1f, 613.4c): what the permanent has comes first, then the bonus.
    "Equipped creature has menace and gets +X/+0, where X is the exiled card's power.",
  ],
  rejects: [
    'Equipped creature has menace and gets +X/+0.',
    'Equipped creature has menace and gets +X/+Y, where X is the exiled card’s power.',
    'Equipped creature gets +X/+X, where X is the greatest mana value among your commanders',
    'Equipped creature gets +X/+X.',
    'Equipped creature gets +X/+X where X is the greatest mana value among your commanders.',
    'Equipped creature gets +0/+0, where X is the greatest mana value among your commanders.',
    'Equipped creature gets +X/-X, where X is the greatest mana value among your commanders.',
    'Equipped creature gets -X/-X, where X is the greatest mana value among your commanders.',
    'Equipped creature gets +X/+X until end of turn, where X is the greatest mana value among your commanders.',
    'Equipped creature get +X/+X, where X is the greatest mana value among your commanders.',
    'Creatures you control gets +X/+X, where X is the greatest mana value among your commanders.',
    'Equipped creature gets +X/+Y, where X is the greatest mana value among your commanders.',
    'Each creature you control get +X/+X, where X is the number of artifacts you control.',
  ],
  parse: (ctx, pos) => {
    const subject = quiet(
      family<IrNoun>('noun', {
        only: [
          'noun.self',
          'noun.attached-permanent',
          'noun.plain-permanents',
          // Hancock, Ghoulish Mayor (CR 613.4c): "Each other creature you control that's a Zombie or Mutant gets +X/+X, where X is the number of counters on ~."
          'noun.each-permanent',
          'noun.each-creature-that-is-subtype-or-subtype',
        ],
      }),
    )(ctx, pos);
    if (!subject.ok) return subject;
    // "Each creature" is one permanent at a time and takes "gets"; "Creatures you control" is plural and takes "get".
    const eachOne = subject.value.rule.startsWith('noun.each-');
    // Drach'Nyen: "Equipped creature has menace and gets +X/+0, where X is ...": what the permanent an Aura or Equipment is attached to has comes before what it gets.
    const given: IrStaticEffect[] = [];
    let at = subject.pos;
    if (subject.value.rule === 'noun.attached-permanent') {
      const has = sequence(pattern(/ has /u), HAS_WHAT, pattern(/ and(?= gets )/u))(ctx, at);
      if (has.ok) {
        given.push(...has.value[1]);
        at = has.pos;
      }
    }
    const stats = pattern(
      subject.value.det === 'each' && !eachOne
        ? / get \+(X|0)\/\+(X|0), (?=where X is )/u
        : / gets \+(X|0)\/\+(X|0), (?=where X is )/u,
    )(ctx, at);
    if (!stats.ok) return stats;
    const power = stats.value[1] === 'X';
    const toughness = stats.value[2] === 'X';
    if (!power && !toughness) return fail(ctx, subject.pos);
    const amount = family<IrAmount>('amount', { only: ['amount.where-x'] })(ctx, stats.pos);
    if (!amount.ok) return amount;
    const end = PERIOD(ctx, amount.pos);
    if (!end.ok) return end;
    return {
      ok: true,
      value: staticOf(
        'static.pt-amount',
        subject.value,
        [...given, { kind: 'ptAmount', power, toughness, amount: amount.value }],
        pos,
        end.pos,
      ),
      pos: end.pos,
    };
  },
});

/**
 * What a defending player's condition says in the words of the same condition said of "you": "controls an Island" is "you control an Island", "is the monarch" "you are the monarch",
 * "has seven or more cards in their graveyard" "you have seven or more cards in your graveyard". The engine reads the condition once for each player that may be attacked, as that player
 * (`restrictionUnless.defending`), so the same test serves. Null for any other wording.
 */
function asYou(tail: string): string | null {
  const controls = /^controls (.+)$/iu.exec(tail);
  if (controls?.[1] !== undefined) return `you control ${controls[1]}`;
  if (/^is the monarch$/iu.test(tail)) return 'you are the monarch';
  const graveyard = /^has (.+) in their graveyard$/iu.exec(tail);
  if (graveyard?.[1] !== undefined) return `you have ${graveyard[1]} in your graveyard`;
  return null;
}

/** The conditions a defending player's test may be: the ones of "you control ...", "you are the monarch" and "you have N or more cards in your graveyard". */
const DEFENDING_CONDITIONS = [
  'condition.control-a',
  'condition.control-land-type',
  'condition.designation',
  'condition.amount-count',
] as const;

/** Every span of the IR the parse of the rewritten text made, set to `span` (the rewritten text is not the card's text). */
function withSpan<T>(node: T, span: { start: number; end: number }): T {
  if (Array.isArray(node)) return node.map((n) => withSpan(n, span)) as T;
  if (node === null || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) out[k] = k === 'span' ? span : withSpan(v, span);
  return out as T;
}

/**
 * `static.cant-attack-unless-defending-player`: "~ can't attack unless defending player controls an Island.", "... is the monarch.", "... has seven or more cards in their graveyard."
 * (Serpent of the Endless Sea, Manta Ray; CR 508.1a, 508.5; "can't attack if defending player controls an untapped land" is the same with the condition negated): the creature may be declared attacking only a player (or a planeswalker's controller, a battle's protector) of whom the
 * condition holds, and may still attack another player. The condition is read in the words of "you" (`asYou`) and evaluated by the engine once for each player that may be attacked
 * (`restrictionUnless` with `defending`). Not read: "can't block", another subject, a condition `asYou` does not turn into one the grammar reads ("is poisoned"), a second instruction.
 */
export const STATIC_CANT_ATTACK_UNLESS_DEFENDING_PLAYER = defineRule<IrStatic>({
  id: 'static.cant-attack-unless-defending-player',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 508.1a (Declare Attackers Step)',
    'CR 508.5 (Declare Attackers Step)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "~ can't attack unless defending player controls an Island.",
    "~ can't attack unless defending player controls a creature with flying.",
    "~ can't attack unless defending player controls a blue permanent.",
    '~ can’t attack unless defending player controls a Swamp.',
    "~ can't attack unless defending player is the monarch.",
    "~ can't attack unless defending player has seven or more cards in their graveyard.",
    // CR 508.1a (Mogg Jailer, Goblin Mutant, Veteran Brawlers): the same restriction said the other way round, "if" the condition holds.
    "~ can't attack if defending player controls an untapped land.",
    "~ can't attack if defending player controls an untapped creature with power 2 or less.",
    "~ can't attack if defending player controls an untapped creature with power 3 or greater.",
  ],
  rejects: [
    "~ can't attack if defending player controls an untapped land",
    "~ can't attack if defending player is poisoned.",
    "~ can't attack if defending player controls an untapped land and draw a card.",
    "~ can't block if defending player controls an untapped land.",
    "~ can't attack or block if defending player controls an untapped land.",
    "~ can't attack unless defending player controls an Island",
    "~ can't attack unless defending player controls a",
    "~ can't attack or block unless defending player controls an Island.",
    "~ can't block unless defending player controls an Island.",
    "~ can't attack unless defending player is poisoned.",
    "~ can't attack unless defending player controls an Island and draw a card.",
    "~ can't attack unless an opponent controls an Island.",
    "Creatures you control can't attack unless defending player controls an Island.",
    "~ can't attack unless you control a Dragon.",
  ],
  parse: (ctx, pos) => {
    const head = pattern(/~ can['’]t attack (unless|if) defending player ([^.]+)\./iu)(ctx, pos);
    if (!head.ok) return head;
    const text = asYou((head.value[2] ?? '').trim());
    if (text === null) return fail(ctx, pos);
    // The condition is read from its own text; it must be the whole of it.
    const inner = { ...ctx, text };
    const c = quiet(family<IrCondition>('condition', { only: DEFENDING_CONDITIONS }))(inner, 0);
    if (!c.ok || c.pos !== text.length) return fail(ctx, pos);
    const span = { start: pos, end: head.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 1 },
      rule: 'static.cant-attack-unless-defending-player',
    };
    return {
      ok: true,
      value: staticOf(
        'static.cant-attack-unless-defending-player',
        subject,
        [
          {
            kind: 'restrictUnless',
            restrictions: ['cantAttack'],
            // "can't attack if C" is "can't attack unless not C".
            unless: withSpan(
              (head.value[1] ?? '').toLowerCase() === 'if'
                ? { ...c.value, test: { kind: 'not' as const, term: c.value } }
                : c.value,
              span,
            ),
            defending: true,
          },
        ],
        pos,
        head.pos,
      ),
      pos: head.pos,
    };
  },
});

export const DINOSAUR_STATIC_RULES = [
  STATIC_CANT_ATTACK_BLOCK_UNLESS,
  STATIC_CANT_ATTACK_UNLESS_DEFENDING_PLAYER,
  STATIC_ATTACHED_BECOMES,
  STATIC_PT_AMOUNT,
];
