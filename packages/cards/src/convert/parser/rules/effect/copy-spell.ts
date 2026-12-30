/**
 * Copying a spell (stage P27; D-129): "Copy target instant or sorcery spell. You may choose new targets for the
 * copy.", its "you control" form and "copy that spell" after a spell was cast (CR 707.10: to copy a spell is to
 * put a copy of it on the stack; CR 707.10c: its controller may choose new targets for it). One clause,
 * `copySpell`, with the spell (a target or the spell of the cast trigger) and a flag, `newTargets`, that is true
 * when the second sentence "You may choose new targets for the copy." follows; the lowering builds the engine's
 * `copySpell` with `newTargets: 'may'` or `'no'`.
 *
 * The sentence about the new targets is read with the clause (it is a second sentence in the text, but only
 * means something next to the copy). ", then return it to its owner's hand" after a targeted spell (Narset's
 * Reversal) is a second instruction on the same target: the copy is made first, and the original then leaves the stack for
 * its owner's hand (CR 400.3, 608.2b). Also read: a target ability or permanent spell you control (Lithoform Engine, Strionic Resonator). Not read: "except" copies and "for each" counts. "it" is read
 * as the spell of a cast trigger (Quandrix Unlimited group E); the lowering refuses it anywhere the binding pass did not make it that spell.
 */
import {
  choice,
  literal,
  map,
  optional,
  type ParseContext,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrCondition, IrFilter, IrNoun } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { BOUNDARY, NO_PARTS, spellPhrase, toFilter } from '../noun/phrases';
import { defineRule, family, node, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause } from './operands';

/** " you control": the spell is one of the caster's. The only words after the spell phrase that are read. */
const YOU_CONTROL = pattern(new RegExp(` you control${BOUNDARY}`, 'iu'));

/**
 * ". You may choose new targets for the copy": the next sentence, taken with the clause. Not followed by more
 * of the same sentence ("... for the copy and ...").
 */
const NEW_TARGETS = quiet(
  pattern(
    /\. you may choose new targets for the cop(?:y|ies)(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
  ),
);

/**
 * ". You may choose a new target for the copy": the singular sentence (Ancestral Communion, CR 707.10c), read only of the spell itself ("copy ~"), whose own text says how many targets there
 * are. Not followed by more of the same sentence.
 */
const NEW_TARGET_ONE = quiet(
  pattern(/\. you may choose a new target for the copy(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
);

/**
 * " twice": two copies of a target ability of the controller on the stack (Mister Fantastic, CR 707.10). " three times": three copies of a target permanent spell (Myojin of Cryptic
 * Dreams, CR 707.10f). Each count is read only with its own kind of target.
 */
const TIMES = quiet(pattern(/ (?:twice|three times)(?![\p{L}\p{N}])/iu));

/**
 * ". The copy targets that token": the next sentence, taken with the clause (Frontline Heroism, CR 707.10e): the copy has the token the instruction before made as the target of
 * every instance of the word "target". Not followed by more of the same sentence.
 */
const COPY_TARGETS_TOKEN = quiet(
  pattern(/\. the copy targets that token(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
);

/** ", then return it to its owner's hand": the original goes back to its owner's hand once copied. Only after a target. */
const THEN_RETURN = quiet(pattern(/, then return it to its owner(?:'|’)s hand(?![\p{L}\p{N}])/iu));

/**
 * ". If it's a permanent spell, the copy gains haste and \"...\"": the next sentence (Nalfeshnee, CR 707.10f, 613.1f): the ability in quotes is read as an ability of its own. Only after
 * the copy of the spell of the trigger.
 */
const PERMANENT_GAINS = map(
  sequence(
    quiet(pattern(/\. if it['’]s a permanent spell, the copy gains haste and /iu)),
    (ctx: ParseContext, pos: number) => readQuotedAbility(ctx, pos, { mana: false }),
  ),
  ([, quoted]) => ({ forTarget: false, quoted }),
);

/**
 * ". The copy gains haste and \"...\"": the next sentence of the copy of a target creature spell (Choreographed Sparks, CR 707.10f, 613.1f): the copy of a creature spell is a token, which has
 * these abilities for as long as it stays on the battlefield. Only after a target spell.
 */
const TARGET_GAINS = map(
  sequence(quiet(pattern(/\. the copy gains haste and /iu)), (ctx: ParseContext, pos: number) =>
    readQuotedAbility(ctx, pos, { mana: false }),
  ),
  ([, quoted]) => ({ forTarget: true, quoted }),
);

/**
 * ". If you do, those spells gain wither": the next sentence (Spinerock Tyrant, CR 707.10, 613.1f), taken with the clause: the spell the trigger is about and its copy have these keywords
 * (without parameters). Only of the spell of the trigger.
 */
const BOTH_GAIN = map(
  sequence(quiet(pattern(/\. if you do, those spells gain /iu)), spanned(KEYWORD_WORDS)),
  ([, gained]) => gained,
);

/**
 * ", except the copy is a 1/1 Spirit in addition to its other types": the exceptions of the copy (Donal, Herald of Wings, CR 707.9b, 707.10f), read of the spell of a cast trigger only.
 * Only this wording of them.
 */
const EXCEPT_SPIRIT = quiet(
  pattern(/, except the copy is a 1\/1 spirit in addition to its other types(?![\p{L}\p{N}])/iu),
);
/** ", except the copy isn't legendary" (The Sixth Doctor, CR 707.9b, 205.4a). */
const EXCEPT_NOT_LEGENDARY = quiet(
  pattern(/, except the copy isn['’]t legendary(?![\p{L}\p{N}])/iu),
);
const COPY_EXCEPTIONS = choice(
  map(EXCEPT_SPIRIT, () => 'spirit' as const),
  map(EXCEPT_NOT_LEGENDARY, () => 'notLegendary' as const),
);

/** What may follow the copied spell on the same clause: a join says a second instruction, which is not read. */
const CLAUSE_END = pattern(/(?=\.|$)/u);

/** "target instant or sorcery spell [you control]": a target of the spells on the stack. */
const TARGET_SPELL = node<{ filter: IrFilter; yours: boolean }, IrNoun>(
  'effect.copy-spell',
  map(
    sequence(literal('target '), spellPhrase(), optional(YOU_CONTROL, null)),
    ([, filter, control]) => ({ filter, yours: control !== null }),
  ),
  ({ filter, yours }) => ({
    kind: 'noun',
    det: 'target',
    filter: yours ? { ...filter, controller: 'you' } : filter,
    upTo: false,
    plural: false,
    other: false,
  }),
);

/**
 * "any number of target instant and/or sorcery spells" (Display of Power, CR 115.1, 601.2c, 707.10): one slot of none, one or several instant and sorcery spells on the stack, each copied. The
 * engine's `copySpell` reads every spell the slot chose. Only these two types, and "and/or": the other plural forms of a spell are not read.
 */
const TARGET_SPELLS = node<RegExpExecArray, IrNoun>(
  'effect.copy-spell',
  pattern(new RegExp(`any number of target instant and/or sorcery spells${BOUNDARY}`, 'iu')),
  (m) => ({
    kind: 'noun',
    det: 'target',
    filter: {
      ...toFilter('stack', NO_PARTS, m[0]),
      stackKind: 'spell',
      anyOf: [
        { types: ['instant'], raw: 'instant' },
        { types: ['sorcery'], raw: 'sorcery' },
      ],
    },
    upTo: false,
    plural: true,
    other: false,
    anyNumber: true,
  }),
);

/**
 * "target instant spell, sorcery spell, activated ability, or triggered ability" (Return the Favor, CR 707.10, 113.3b, 113.3c): any instant or sorcery spell, or any activated or triggered ability, of
 * any controller. An ability on the stack is an activated or a triggered ability (the engine's `stackKind` 'ability'), so the last two words are one member.
 */
const TARGET_SPELL_OR_ABILITY = node<RegExpExecArray, IrNoun>(
  'effect.copy-spell',
  pattern(
    new RegExp(
      `target instant spell, sorcery spell, activated ability, or triggered ability${BOUNDARY}`,
      'iu',
    ),
  ),
  (m) => ({
    kind: 'noun',
    det: 'target',
    filter: {
      zone: 'stack',
      anyOf: [
        { stackKind: 'spell', types: ['instant'], raw: 'instant spell' },
        { stackKind: 'spell', types: ['sorcery'], raw: 'sorcery spell' },
        { stackKind: 'ability', raw: 'activated or triggered ability' },
      ],
      raw: m[0],
    },
    upTo: false,
    plural: false,
    other: false,
  }),
);

/**
 * "target activated or triggered ability you control", "target triggered ability you control" and "target permanent spell you control" (Lithoform Engine, Strionic Resonator; CR 707.10,
 * 113.3b, 113.3c, 405.1): a stack object of the controller that is an ability (`stackKind` 'ability': an activated or a triggered ability; 'triggeredAbility': one that a trigger put there,
 * CR 603.3) or a spell that will enter the battlefield as a permanent (neither an instant nor a sorcery, CR 110.4a). "You control" is required: the copies of the objects of other players
 * are not read.
 */
const TARGET_STACK_OBJECT = node<{ filter: IrFilter }, IrNoun>(
  'effect.copy-spell',
  map(
    pattern(
      new RegExp(
        `target (?:(activated or triggered ability)|(triggered ability)|(permanent spell)) you control${BOUNDARY}`,
        'iu',
      ),
    ),
    (m): { filter: IrFilter } => ({
      filter:
        m[1] !== undefined
          ? { zone: 'stack', stackKind: 'ability', controller: 'you', raw: m[0] }
          : m[2] !== undefined
            ? { zone: 'stack', stackKind: 'triggeredAbility', controller: 'you', raw: m[0] }
            : {
                zone: 'stack',
                stackKind: 'spell',
                notTypes: ['instant', 'sorcery'],
                controller: 'you',
                raw: m[0],
              },
    }),
  ),
  ({ filter }) => ({
    kind: 'noun',
    det: 'target',
    filter,
    upTo: false,
    plural: false,
    other: false,
  }),
);

/** "that spell" or "it": the spell whose casting triggered the ability, bound by the binding pass (the lowering reads "it" only there, CR 707.10). */
const THAT_SPELL = node<RegExpExecArray, IrNoun>(
  'effect.copy-spell',
  pattern(new RegExp(`(?:that spell|it)${BOUNDARY}`, 'iu')),
  (m) => ({
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: m[0] },
    upTo: false,
    plural: false,
    other: false,
  }),
);

/**
 * ". If ~ was cast from a graveyard, copy that spell twice instead": the next sentence (Increasing Vengeance, CR 601.2a, 608.2c, 707.10): when the spell with this text was cast from a
 * graveyard, the target spell is copied twice rather than once. Only after a target spell, and then the sentence about new targets says "the copies".
 */
const TWICE_IF_FROM_GRAVEYARD = quiet(
  pattern(
    /\. if ~ was cast from a graveyard, copy that spell twice instead(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
  ),
);

/**
 * The conditions of the state of the game that ". If <condition>, copy that spell twice instead" may be said under (Tomb of Horrors Adventurer, CR 608.2c, 707.10): tested as the
 * effect resolves, they choose two copies or one.
 */
const TWICE_IF_CONDITIONS = [
  'condition.completed-dungeon',
  'condition.designation',
  'condition.control-a',
  'condition.control-at-least',
];

/** ". If you've completed a dungeon, copy that spell twice instead": the next sentence with a condition of the state of the game (Tomb of Horrors Adventurer). Not followed by more of the sentence. */
const TWICE_IF_CONDITION = map(
  sequence(
    quiet(pattern(/\. if /iu)),
    family<IrCondition>('condition', { only: TWICE_IF_CONDITIONS }),
    quiet(pattern(/, copy (?:that spell|it) twice instead(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu)),
  ),
  ([, condition]) => condition,
);

/** " and you may choose new targets for the copy": the same permission as the next sentence, joined to the clause (CR 707.10c). */
const AND_NEW_TARGETS = quiet(
  pattern(/,? and you may choose new targets for the copy(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
);

/**
 * "~": the spell with the cast trigger, said by its own name (Ancestral Communion: "When you cast ~ while you control your commander, copy ~"): the same anaphor as "it" for the binding
 * pass, which makes it the spell of the trigger; the lowering refuses it anywhere that did not. Only before the end of the sentence.
 */
const SELF_SPELL = node<RegExpExecArray, IrNoun>(
  'effect.copy-spell',
  pattern(/~(?=\.|$)/u),
  () => ({
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: 'it' },
    upTo: false,
    plural: false,
    other: false,
  }),
);

/** "it": the spell whose casting triggered the ability (Quandrix Unlimited group E); the lowering refuses it anywhere the binding pass did not make it that spell. */
const IT_SPELL = node<RegExpExecArray, IrNoun>(
  'effect.copy-spell',
  pattern(new RegExp(`it${BOUNDARY}`, 'iu')),
  (m) => ({
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: m[0] },
    upTo: false,
    plural: false,
    other: false,
  }),
);

/** " if it targets a permanent or player": the copy is made only for a spell with such a target (CR 115.1). Only after "that spell". */
const IF_TARGETS = quiet(pattern(/ if it targets a permanent or player(?![\p{L}\p{N}])/iu));

/** ". If you don't copy a spell this way, draw a card": what happens when the condition did not hold (Shiko and Narset, Unified). Only after the condition. */
const ELSE_DRAW = quiet(
  pattern(/\. if you don['’]t copy a spell this way, draw a card(?![\p{L}\p{N}])/iu),
);

/**
 * `effect.copy-spell`: "copy target instant or sorcery spell", "copy target instant or sorcery spell you control"
 * and "copy that spell", each with or without the sentence "You may choose new targets for the copy." (CR 707.10,
 * 707.10c). A spell that is not an instant or a sorcery is as legal for the engine as for the rules; the words
 * decide the filter.
 */
export const EFFECT_COPY_SPELL = defineRule<Clauses>({
  id: 'effect.copy-spell',
  family: 'effect',
  leading: ['copy'],
  cites: [
    'CR 707.10 (Copying Objects)',
    'CR 707.10c (Copying Objects)',
    'CR 113.7a (Abilities)',
    'CR 601.2c (Casting Spells)',
  ],
  examples: [
    'copy target instant or sorcery spell. you may choose new targets for the copy',
    'copy target instant or sorcery spell you control. you may choose new targets for the copy',
    // Lithoform Engine, Strionic Resonator (CR 707.10, 707.10c): an ability or a permanent spell of the controller on the stack.
    'copy target activated or triggered ability you control. you may choose new targets for the copy',
    'copy target triggered ability you control. you may choose new targets for the copy',
    'copy target triggered ability you control',
    // Mister Fantastic (CR 707.10, 707.10c): two copies, with new targets for each.
    'copy target triggered ability you control twice. you may choose new targets for the copies',
    'copy target triggered ability you control twice',
    'copy target permanent spell you control',
    // Myojin of Cryptic Dreams (CR 707.10, 707.10f): three copies, each of which becomes a token.
    'copy target permanent spell you control three times',
    'copy target spell. you may choose new targets for the copy',
    'copy target instant or sorcery spell',
    'copy that spell',
    // Quandrix Unlimited group E (Owlin Spiralmancer): "it" is the spell of the cast trigger.
    'copy it',
    'copy it. you may choose new targets for the copy',
    // Ancestral Communion (CR 707.10, 707.10c): the spell with the cast trigger, said by its name, and a single new target.
    'copy ~',
    'copy ~. you may choose new targets for the copy',
    'copy ~. you may choose a new target for the copy',
    'copy it and you may choose new targets for the copy',
    'copy that spell if it targets a permanent or player, and you may choose new targets for the copy',
    "copy that spell if it targets a permanent or player, and you may choose new targets for the copy. if you don't copy a spell this way, draw a card",
    'copy that spell if it targets a permanent or player. if you don’t copy a spell this way, draw a card',
    'copy that spell and you may choose new targets for the copy',
    'copy target instant or sorcery spell and you may choose new targets for the copy',
    "copy target instant or sorcery spell, then return it to its owner's hand. you may choose new targets for the copy",
    'copy target instant or sorcery spell, then return it to its owner’s hand',
    // Issue 144 (Frontline Heroism, CR 707.10e): the copy targets the token the instruction before made.
    'copy that spell. the copy targets that token',
    'copy it. the copy targets that token',
    // Nalfeshnee (CR 707.10f, 613.1f): what the token a copy of a permanent spell becomes has.
    'copy it. you may choose new targets for the copy. if it’s a permanent spell, the copy gains haste and "at the beginning of the end step, sacrifice ~."',
    'copy it. if it\'s a permanent spell, the copy gains haste and "at the beginning of the end step, sacrifice ~."',
    // Donal, Herald of Wings (CR 707.9b, 707.10f): the copy of the spell is a 1/1 Spirit in addition to its other types.
    'copy it, except the copy is a 1/1 spirit in addition to its other types',
    // The Sixth Doctor (CR 707.9b, 205.4a).
    "copy it, except the copy isn't legendary",
    // Choreographed Sparks (CR 707.10f, 613.1f): the copy of a target creature spell becomes a token that has these.
    'copy target creature spell you control. the copy gains haste and "at the beginning of the end step, sacrifice ~."',
    // Spinerock Tyrant (CR 707.10, 613.1f): the spell of the trigger and its copy gain keywords.
    'copy it. if you do, those spells gain wither',
    'copy it. if you do, those spells gain wither. you may choose new targets for the copy',
    'copy that spell. if you do, those spells gain deathtouch and lifelink',
    // Return the Favor (CR 707.10, 113.3b, 113.3c): a spell or an ability of any controller.
    'copy target instant spell, sorcery spell, activated ability, or triggered ability. you may choose new targets for the copy',
    'copy target instant spell, sorcery spell, activated ability, or triggered ability',
    // Increasing Vengeance (CR 601.2a, 707.10, 707.10c): two copies when the spell with this text was cast from a graveyard.
    'copy target instant or sorcery spell you control. if ~ was cast from a graveyard, copy that spell twice instead. you may choose new targets for the copies',
    'copy target instant or sorcery spell you control. if ~ was cast from a graveyard, copy that spell twice instead',
    // Tomb of Horrors Adventurer (CR 608.2c, 707.10, 707.10c): two copies of the spell of the cast trigger under a condition of the game.
    "copy it. if you've completed a dungeon, copy that spell twice instead. you may choose new targets for the copies",
    "copy it. if you've completed a dungeon, copy that spell twice instead",
    "copy target instant or sorcery spell. if you've completed a dungeon, copy that spell twice instead",
    // Display of Power (CR 115.1, 707.10, 707.10c): a copy of each of any number of target spells.
    'copy any number of target instant and/or sorcery spells',
    'copy any number of target instant and/or sorcery spells. you may choose new targets for the copies',
  ],
  rejects: [
    'copy target instant or sorcery spell you control. if ~ was cast from a graveyard, copy that spell twice instead. you may choose new targets for the copy',
    'copy that spell. if ~ was cast from a graveyard, copy that spell twice instead',
    "copy it. if you've completed a dungeon, copy that spell twice instead. you may choose new targets for the copy",
    "copy it. if you've completed a dungeon, copy that spell three times instead",
    "copy it. if you've completed a dungeon, copy that spell twice instead and draw a card",
    "copy target triggered ability you control. if you've completed a dungeon, copy that spell twice instead",
    'copy target instant or sorcery spell you control. if ~ was cast from a graveyard, copy that spell three times instead',
    'copy target instant or sorcery spell you control. if ~ was kicked, copy that spell twice instead',
    'copy target triggered ability you control. if ~ was cast from a graveyard, copy that spell twice instead',
    'copy it. the copy gains haste and "at the beginning of the end step, sacrifice ~."',
    'copy target creature spell you control. if it’s a permanent spell, the copy gains haste and "at the beginning of the end step, sacrifice ~."',
    'copy target creature spell you control. the copy gains flying and "at the beginning of the end step, sacrifice ~."',
    'copy any number of target instant and/or sorcery spells. the copy gains haste and "at the beginning of the end step, sacrifice ~."',
    'copy any number of target instant and/or sorcery spells. you may choose new targets for the copy',
    'copy any number of target instant or sorcery spells',
    'copy any number of target spells',
    'copy any number of target instant and/or sorcery spells twice',
    'copy any number of target instant and/or sorcery spells and you may choose new targets for the copies',
    'copy target instant or sorcery spell. if you do, those spells gain wither',
    'copy it. if you do, those spells gain wither until end of turn',
    'copy it twice. if you do, those spells gain wither',
    'copy it. if you do, that spell gains wither',
    'copy it. if you do, those spells gain',
    "copy that spell, then return it to its owner's hand",
    'copy target instant or sorcery spell, then return it to your hand',
    'copy target instant or sorcery spell and draw a card',
    'copy target instant or sorcery spell. you may choose new targets for the copies',
    'copy target instant or sorcery spell twice',
    'copy target permanent spell you control twice',
    'copy target triggered ability you control three times',
    'copy target instant or sorcery spell you control three times',
    'copy that spell three times',
    'copy target permanent spell you control four times',
    'copy target triggered ability you control twice. you may choose new targets for the copy',
    'copy target triggered ability you control. you may choose new targets for the copies',
    'copy target triggered ability you control twice and you may choose new targets for the copies',
    'copy that spell twice',
    'copy target instant or sorcery spell. you may choose a new target for the copy',
    'copy it. you may choose a new target for the copy',
    'copy that spell. you may choose a new target for the copy',
    'copy ~. you may choose a new target for the copies',
    'copy ~. you may choose a new target for the copy. you may choose a new target for the copy',
    'copy ~ twice',
    'copy ~ and you may choose a new target for the copy',
    'copy ~ for each creature you control',
    'copy ~ itself',
    'copy target instant or sorcery spell you don’t control',
    'copy target instant or sorcery spell with mana value X or less',
    'copy target activated ability you control',
    'copy target triggered ability',
    'copy target permanent spell',
    'copy target activated or triggered ability',
    'copy target activated or triggered ability your opponents control',
    'copy target instant or sorcery',
    'copy target creature',
    'copy target spells',
    'copy that creature',
    'copy that spell for each creature you control',
    'copy it for each creature you control',
    'copy items',
    'copy itself',
    'copy it and you may choose new targets for the copy. you may choose new targets for the copy',
    'copy it and you may choose new targets for the copies',
    'copy it and you may choose new targets for the copy and draw a card',
    'copy this spell',
    'copy that spell if it targets a creature',
    'copy that spell if it targets a permanent or player and draw a card',
    "copy that spell. if you don't copy a spell this way, draw a card",
    "copy that spell if it targets a permanent or player. if you don't copy a spell this way, draw two cards",
    'copy target instant or sorcery spell if it targets a permanent or player',
    "copy that spell if it targets a permanent or player. if you don't copy a spell this way, draw a card and gain 1 life",
    'copy',
    'copy target instant or sorcery spell. the copy targets that token',
    'copy that spell. the copy targets that token and you may choose new targets for the copy',
    'copy that spell. you may choose new targets for the copy. the copy targets that token',
    'copy that spell. the copy targets that creature',
    'copy that spell. the copy targets that token. the copy targets that token',
    'copy that spell and the copy targets that token',
    'copy target instant or sorcery spell. if it’s a permanent spell, the copy gains haste and "at the beginning of the end step, sacrifice ~."',
    'copy target instant or sorcery spell, except the copy is a 1/1 spirit in addition to its other types',
    'copy it, except the copy is a 2/2 spirit in addition to its other types',
    'copy it, except the copy is a 1/1 spirit in addition to its other types. you may choose new targets for the copy',
    'copy it, except the copy is a 1/1 spirit',
    'copy it. if it’s a permanent spell, the copy gains flying and "at the beginning of the end step, sacrifice ~."',
    'copy it. if it’s a permanent spell, the copy gains haste and "at the beginning of the end step, sacrifice ~." you gain 1 life',
  ],
  parse: (ctx, pos) =>
    map(
      satisfy(
        spanned(
          sequence(
            literal('copy '),
            (c, p) => {
              const either = TARGET_SPELL_OR_ABILITY(c, p);
              if (either.ok) return either;
              const target = TARGET_SPELL(c, p);
              if (target.ok) return target;
              const targets = TARGET_SPELLS(c, p);
              if (targets.ok) return targets;
              const stackObject = TARGET_STACK_OBJECT(c, p);
              if (stackObject.ok) return stackObject;
              const that = THAT_SPELL(c, p);
              if (that.ok) return that;
              const self = SELF_SPELL(c, p);
              return self.ok ? self : IT_SPELL(c, p);
            },
            optional(TIMES, null),
            optional(THEN_RETURN, null),
            optional(IF_TARGETS, null),
            optional(AND_NEW_TARGETS, null),
            optional(COPY_EXCEPTIONS, null),
            CLAUSE_END,
            optional(
              choice<IrCondition | RegExpExecArray>(TWICE_IF_FROM_GRAVEYARD, TWICE_IF_CONDITION),
              null,
            ),
            optional(BOTH_GAIN, null),
            optional(NEW_TARGETS, null),
            optional(NEW_TARGET_ONE, null),
            optional(COPY_TARGETS_TOKEN, null),
            optional(ELSE_DRAW, null),
            optional(choice(PERMANENT_GAINS, TARGET_GAINS), null),
          ),
        ),
        ({ value }) => {
          const [
            ,
            spell,
            twice,
            returnIt,
            ifTargets,
            andNew,
            exceptSpirit,
            ,
            twiceIf,
            bothGain,
            nextNew,
            nextOne,
            onToken,
            elseDraw,
            gains,
          ] = value;
          // Increasing Vengeance (CR 707.10): "copy that spell twice instead" is said of one target spell with nothing else asked of the copies, and the new targets are those of "the copies".
          // Tomb of Horrors Adventurer: under a condition of the game, also of the spell of the cast trigger ("copy it").
          if (
            twiceIf !== null &&
            ((Array.isArray(twiceIf)
              ? spell.det !== 'target'
              : spell.det !== 'target' && spell.det !== 'anaphor') ||
              spell.anyNumber === true ||
              spell.filter.stackKind === 'ability' ||
              spell.filter.stackKind === 'triggeredAbility' ||
              twice !== null ||
              returnIt !== null ||
              ifTargets !== null ||
              andNew !== null ||
              exceptSpirit !== null ||
              bothGain !== null ||
              nextOne !== null ||
              onToken !== null ||
              elseDraw !== null ||
              gains !== null ||
              (nextNew !== null && !/copies/iu.test(nextNew[0])))
          ) {
            return false;
          }
          // Spinerock Tyrant (CR 707.10, 613.1f): "those spells" are the spell of the trigger and its one copy, with nothing else asked of the copy.
          if (
            bothGain !== null &&
            (spell.det !== 'anaphor' ||
              twice !== null ||
              returnIt !== null ||
              ifTargets !== null ||
              andNew !== null ||
              onToken !== null ||
              nextOne !== null ||
              elseDraw !== null ||
              gains !== null)
          ) {
            return false;
          }
          // Ancestral Communion (CR 707.10c): the singular permission is said of the spell itself only, once, and not beside the plural one.
          if (nextOne !== null && (!ctx.text.startsWith('copy ~', pos) || nextNew !== null)) {
            return false;
          }
          // The exceptions are said of the one copy of the spell of the trigger, with nothing else asked of the copy.
          if (
            exceptSpirit !== null &&
            (spell.det !== 'anaphor' ||
              twice !== null ||
              returnIt !== null ||
              ifTargets !== null ||
              andNew !== null ||
              nextNew !== null ||
              nextOne !== null ||
              onToken !== null ||
              elseDraw !== null ||
              gains !== null)
          ) {
            return false;
          }
          // "Twice" is said of a target ability, "three times" of a target permanent spell; the copies are then "the copies" (a single copy "the copy").
          if (twice !== null) {
            const rightKind = /twice/iu.test(twice[0])
              ? spell.filter.stackKind === 'triggeredAbility' ||
                spell.filter.stackKind === 'ability'
              : spell.filter.stackKind === 'spell' && spell.filter.notTypes !== undefined;
            if (
              spell.det !== 'target' ||
              !rightKind ||
              returnIt !== null ||
              ifTargets !== null ||
              andNew !== null ||
              onToken !== null ||
              elseDraw !== null ||
              gains !== null
            ) {
              return false;
            }
          }
          // "Any number of target ... spells" has a copy of each, so its sentence says "the copies" (Display of Power); a counted clause has several copies of one object.
          const several = twice !== null || twiceIf !== null || spell.anyNumber === true;
          if (nextNew !== null && several !== /copies/iu.test(nextNew[0])) return false;
          if (
            spell.anyNumber === true &&
            (returnIt !== null ||
              ifTargets !== null ||
              bothGain !== null ||
              gains !== null ||
              onToken !== null ||
              elseDraw !== null ||
              andNew !== null)
          )
            return false;
          // The rider is said of the one copy of the spell of the trigger and nothing else.
          if (
            gains !== null &&
            (spell.det !== (gains.forTarget ? 'target' : 'anaphor') ||
              (gains.forTarget && spell.anyNumber === true) ||
              twice !== null ||
              returnIt !== null ||
              ifTargets !== null ||
              onToken !== null ||
              elseDraw !== null)
          ) {
            return false;
          }
          // "The copy targets that token" is said of the spell of the trigger, with nothing else asked of the copy.
          if (
            onToken !== null &&
            (spell.det !== 'anaphor' ||
              returnIt !== null ||
              ifTargets !== null ||
              andNew !== null ||
              nextNew !== null ||
              elseDraw !== null)
          ) {
            return false;
          }
          // The condition is about the spell of the trigger, the "otherwise" sentence needs the condition, and the permission to choose new targets is given once.
          if (ifTargets !== null && (spell.det !== 'anaphor' || returnIt !== null)) return false;
          if (returnIt !== null && spell.det !== 'target') return false;
          if (elseDraw !== null && ifTargets === null) return false;
          return andNew === null || nextNew === null;
        },
      ),
      ({ value, span }): Clauses => {
        const [
          ,
          spell,
          twice,
          returnIt,
          ifTargets,
          andNew,
          exceptSpirit,
          ,
          twiceIf,
          bothGain,
          nextNew,
          nextOne,
          onToken,
          elseDraw,
          gains,
        ] = value;
        const newTargets = andNew ?? nextNew ?? nextOne;
        return [
          makeClause(
            'effect.copy-spell',
            'copySpell',
            {
              spell,
              newTargets: {
                kind: 'flag',
                value: newTargets !== null,
                span,
                rule: 'effect.copy-spell',
              },
              ...(twice === null
                ? {}
                : {
                    count: {
                      kind: 'number',
                      value: /twice/iu.test(twice[0]) ? 2 : 3,
                      span,
                    } as IrAmount,
                  }),
              ...(returnIt === null
                ? {}
                : { returnIt: { kind: 'flag', value: true, span, rule: 'effect.copy-spell' } }),
              ...(ifTargets === null
                ? {}
                : { ifTargets: { kind: 'flag', value: true, span, rule: 'effect.copy-spell' } }),
              ...(onToken === null
                ? {}
                : { newTarget: { kind: 'flag', value: true, span, rule: 'effect.copy-spell' } }),
              ...(elseDraw === null
                ? {}
                : { elseDraw: { kind: 'flag', value: true, span, rule: 'effect.copy-spell' } }),
              ...(gains === null ? {} : { quoted: gains.quoted }),
              ...(bothGain === null
                ? {}
                : {
                    bothGain: {
                      kind: 'keywordList',
                      names: bothGain.value,
                      span: bothGain.span,
                      rule: 'effect.copy-spell',
                    },
                  }),
              ...(exceptSpirit === null
                ? {}
                : {
                    [exceptSpirit === 'spirit' ? 'exceptSpirit' : 'exceptNotLegendary']: {
                      kind: 'flag',
                      value: true,
                      span,
                      rule: 'effect.copy-spell',
                    },
                  }),
              ...(twiceIf === null
                ? {}
                : Array.isArray(twiceIf)
                  ? {
                      twiceIfFromGraveyard: {
                        kind: 'flag',
                        value: true,
                        span,
                        rule: 'effect.copy-spell',
                      },
                    }
                  : {
                      twiceIf: {
                        kind: 'flag',
                        value: true,
                        condition: twiceIf,
                        span,
                        rule: 'effect.copy-spell',
                      },
                    }),
            },
            span,
          ),
        ];
      },
    )(ctx, pos),
});
