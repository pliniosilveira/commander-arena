/**
 * Effect rules of "For each player, choose friend or foe. Each friend creates a token that's a copy of a creature they control. Each foe returns a creature they control to its owner's hand."
 * (Zndrsplt's Judgment; CR 101.4, 608.2d, 111.2, 707.2). You answer for every player, each player who chose the first word picks one of their own creatures and gets a token copy of it under
 * their control, each player who chose the second returns one of theirs. Each sentence is one template, written whole: the engine's `eachPlayerChooses` with `controllerChooses`, `chooseObjects`
 * with `perChoice` and `byChoosingPlayer`, `createCopies` under the original's controller, and `moveToZone` with `player` (`lower/friend-or-foe.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrChoiceArg, IrNameArg, Span } from '../../ir/types';
import { defineRule } from '../registry';
import { NOT_AN_OPTION, VOTE_OPTION } from '../vote-words';
import type { Clauses } from './operands';

const WORD_END = '(?![\\p{L}\\p{N}-])';

function nameArg(name: string, span: Span, rule: string): IrNameArg {
  return { kind: 'name', name, span, rule };
}

/** `effect.controller-chooses-for-each-player`: "for each player, choose friend or foe" (CR 101.4, 608.2d). Not read: "each opponent", one option, "may", "a creature type", words after the list. */
export const EFFECT_CONTROLLER_CHOOSES_FOR_EACH_PLAYER = defineRule<Clauses>({
  id: 'effect.controller-chooses-for-each-player',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 101.4 (The Magic Golden Rules)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['for each player, choose friend or foe', 'For each player, choose gold or iron'],
  rejects: [
    'for each player, choose friend',
    'for each player, choose friend or',
    'for each player, choose friend or foe and',
    'for each player, you may choose friend or foe',
    'for each opponent, choose friend or foe',
    'for each player, choose a creature type',
    'for each player, choose a or an',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`[Ff]or each player, choose (${VOTE_OPTION}) or (${VOTE_OPTION})${WORD_END}`, 'u'),
    )(ctx, pos);
    if (!r.ok) return r;
    const options = [r.value[1] ?? '', r.value[2] ?? ''];
    if (options.some((o) => NOT_AN_OPTION.has(o.toLowerCase()))) return fail(ctx, pos);
    const rule = 'effect.controller-chooses-for-each-player';
    const span = { start: pos, end: r.pos };
    const optionsArg: IrChoiceArg = { kind: 'choiceKind', what: 'option', options, span, rule };
    return {
      ok: true,
      value: [
        {
          kind: 'clause',
          verb: 'controllerChoosesForEachPlayer',
          args: { options: optionsArg },
          optional: false,
          span,
          rule,
        },
      ],
      pos: r.pos,
    };
  },
});

/** `effect.each-chooser-copies-own-creature`: "each friend creates a token that's a copy of a creature they control" (CR 101.4, 608.2d, 111.2, 707.2). */
export const EFFECT_EACH_CHOOSER_COPIES_OWN_CREATURE = defineRule<Clauses>({
  id: 'effect.each-chooser-copies-own-creature',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (The Magic Golden Rules)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 111.2 (Tokens)',
    'CR 707.2 (Copiable Values)',
  ],
  examples: [
    "each friend creates a token that's a copy of a creature they control",
    "Each ally creates a token that's a copy of a creature they control",
  ],
  rejects: [
    "each friend creates a token that's a copy of a creature you control",
    "each friend creates a token that's a copy of a creature they control, except it's blue",
    "each friend creates a token that's a copy of target creature they control",
    "each friend creates a tapped token that's a copy of a creature they control",
    "each friend creates a token that's a copy of a creature they control and draws a card",
    "each player creates a token that's a copy of a creature they control",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `[Ee]ach (${VOTE_OPTION}) creates a token that['’]s a copy of a creature they control${WORD_END}`,
        'u',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const option = r.value[1] ?? '';
    if (NOT_AN_OPTION.has(option.toLowerCase()) || option.toLowerCase() === 'player') {
      return fail(ctx, pos);
    }
    const rule = 'effect.each-chooser-copies-own-creature';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        {
          kind: 'clause',
          verb: 'chooserCopiesOwnCreature',
          args: { option: nameArg(option, span, rule) },
          optional: false,
          span,
          rule,
        },
      ],
      pos: r.pos,
    };
  },
});

/** `effect.each-chooser-returns-own-creature`: "each foe returns a creature they control to its owner's hand" (CR 101.4, 608.2d, 400.3). */
export const EFFECT_EACH_CHOOSER_RETURNS_OWN_CREATURE = defineRule<Clauses>({
  id: 'effect.each-chooser-returns-own-creature',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (The Magic Golden Rules)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 400.3 (General)',
  ],
  examples: [
    "each foe returns a creature they control to its owner's hand",
    "Each enemy returns a creature they control to its owner's hand",
  ],
  rejects: [
    "each foe returns a creature you control to its owner's hand",
    "each foe returns a creature they control to its owner's library",
    "each foe returns a creature they control to its owner's hand and draws a card",
    "each foe returns two creatures they control to its owner's hand",
    "each foe returns target creature they control to its owner's hand",
    "each player returns a creature they control to its owner's hand",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `[Ee]ach (${VOTE_OPTION}) returns a creature they control to its owner['’]s hand${WORD_END}`,
        'u',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const option = r.value[1] ?? '';
    if (NOT_AN_OPTION.has(option.toLowerCase()) || option.toLowerCase() === 'player') {
      return fail(ctx, pos);
    }
    const rule = 'effect.each-chooser-returns-own-creature';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        {
          kind: 'clause',
          verb: 'chooserReturnsOwnCreature',
          args: { option: nameArg(option, span, rule) },
          optional: false,
          span,
          rule,
        },
      ],
      pos: r.pos,
    };
  },
});

export const FRIEND_OR_FOE_EFFECT_RULES = [
  EFFECT_CONTROLLER_CHOOSES_FOR_EACH_PLAYER,
  EFFECT_EACH_CHOOSER_COPIES_OWN_CREATURE,
  EFFECT_EACH_CHOOSER_RETURNS_OWN_CREATURE,
];
