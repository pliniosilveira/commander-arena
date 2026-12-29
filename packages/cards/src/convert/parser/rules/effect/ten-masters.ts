/**
 * Effect rules of the Masters of Evil deck (issues 1282-1290), group "masters".
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrFlag, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause, single } from './operands';

const SHUFFLE_ID = 'effect.owner-shuffles-target';

/**
 * `effect.owner-shuffles-target`: "target creature's owner shuffles it into their library" (Ominous Cemetery) and "choose target creature. its owner shuffles it into their library,
 * then investigates" (Blink) (CR 108.3, 701.24, 701.16a, 111.7: the owner of the creature, not its controller, shuffles it into their own library, which is shuffled even when a
 * token went nowhere; the owner then makes a Clue). The engine's `moveToZone`, `shuffle` and Clue of the owner of the target. Not read: another noun, "then draws", the controller.
 */
export const EFFECT_OWNER_SHUFFLES_TARGET = defineRule<Clauses>({
  id: SHUFFLE_ID,
  family: 'effect',
  leading: ['target', 'choose'],
  cites: ['CR 108.3 (Cards)', 'CR 701.24 (Shuffle)', 'CR 701.16a (Investigate)'],
  examples: [
    "target creature's owner shuffles it into their library",
    'target creature’s owner shuffles it into their library',
    'choose target creature. its owner shuffles it into their library, then investigates',
    // Deglamer, Unravel the Aether, Living Library: the owner only shuffles it.
    'choose target artifact or enchantment. its owner shuffles it into their library',
    'choose target creature or planeswalker an opponent controls. its owner shuffles it into their library',
  ],
  rejects: [
    "target creature's controller shuffles it into their library",
    "target creature's owner shuffles it into their library, then investigates",
    'choose target creature. its controller shuffles it into their library',
    'choose target creature. its owner shuffles it into their library, then draws a card',
    "target creature's owner puts it into their library",
  ],
  parse: (ctx, pos) => {
    const chosen = literal('choose ')(ctx, pos);
    const chosenForm = chosen.ok;
    const objects = satisfy(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      (noun) => noun.det === 'target' && !noun.plural && !noun.upTo && noun.count === undefined,
    )(ctx, chosen.ok ? chosen.pos : pos);
    if (!objects.ok) return objects;
    const rest = chosenForm
      ? sequence(
          pattern(
            /\. its owner shuffles it into their library(?:(, then investigates)|(?!, then))/iu,
          ),
          pattern(new RegExp(BOUNDARY, 'u')),
        )(ctx, objects.pos)
      : sequence(
          pattern(/['’]s owner shuffles it into their library/iu),
          pattern(new RegExp(`${BOUNDARY}(?!, then)`, 'u')),
        )(ctx, objects.pos);
    if (!rest.ok) return rest;
    // ", then investigates" is said only after the "choose target ..." form, and ends the clause with the Clue.
    const investigates =
      chosenForm && Array.isArray(rest.value) && rest.value[0]?.[1] !== undefined;
    const flag: IrFlag = {
      kind: 'flag',
      value: true,
      span: { start: pos, end: rest.pos },
      rule: SHUFFLE_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          SHUFFLE_ID,
          'ownerShufflesTarget',
          {
            objects: objects.value,
            ...(investigates ? { investigates: flag } : {}),
          },
          { start: pos, end: rest.pos },
        ),
      ],
      pos: rest.pos,
    };
  },
});

const GIVE_GOAD_ID = 'effect.offer-opponent-control-and-goad';

/**
 * `effect.offer-opponent-control-and-goad`: "you may have an opponent gain control of it. If you do, it's goaded for as long as they control it." (Vislor Turlough; CR 608.2d,
 * 613.1b, 701.15a, 611.2b). One instruction of two sentences, joined by the segmenter. Not read: another object, a duration of the control, another end of the goad.
 */
export const EFFECT_OFFER_CONTROL_AND_GOAD = defineRule<Clauses>({
  id: GIVE_GOAD_ID,
  family: 'effect',
  leading: ['you', 'have'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 613.1b (Interaction of Continuous Effects)',
    'CR 701.15a (Goad)',
    'CR 611.2b (Continuous Effects)',
  ],
  examples: [
    "you may have an opponent gain control of it. If you do, it's goaded for as long as they control it",
  ],
  rejects: [
    'you may have an opponent gain control of it',
    "you may have an opponent gain control of it. If you do, it's goaded",
    "you may have an opponent gain control of target creature. If you do, it's goaded for as long as they control it",
  ],
  parse: single(
    GIVE_GOAD_ID,
    pattern(
      /(?:you may )?have an opponent gain control of it\. if you do, it['’]s goaded for as long as they control it(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'offerControlAndGoad', args: {} }),
  ),
});

const NAME_GOAD_ID = 'effect.choose-name-then-goad';

/**
 * `effect.choose-name-then-goad`: "choose a creature card name, then goad all creatures with a name chosen for ~." (Day of the Moon; CR 201.4a, 608.2d, 607.2d, 701.15a): the
 * name joins those the permanent keeps, and every creature with one of them is goaded. Not read: another kind of name, a different group, another action on the group.
 */
export const EFFECT_CHOOSE_NAME_THEN_GOAD = defineRule<Clauses>({
  id: NAME_GOAD_ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 201.4a (Name)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 607.2d (Linked Abilities)',
    'CR 701.15a (Goad)',
  ],
  examples: ['choose a creature card name, then goad all creatures with a name chosen for ~'],
  rejects: [
    'choose a card name, then goad all creatures with a name chosen for ~',
    'choose a creature card name, then goad all creatures with that name',
  ],
  parse: single(
    NAME_GOAD_ID,
    pattern(
      /choose a creature card name, then goad all creatures with a name chosen for ~(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'chooseNameThenGoad', args: {} }),
  ),
});

const COPY_TAPPED_ID = 'effect.becomes-copy-while-that-creature-tapped';

/**
 * `effect.becomes-copy-while-that-creature-tapped`: "~ becomes a copy of that creature for as long as that creature remains tapped" (Zygon Infiltrator; CR 707.2, 611.2b, 613.2a):
 * the engine's `becomeCopy` with `whileCopiedRemainsTapped`. Not read: another duration or subject, an exception.
 */
export const EFFECT_BECOMES_COPY_WHILE_TAPPED = defineRule<Clauses>({
  id: COPY_TAPPED_ID,
  family: 'effect',
  leading: ['~'],
  cites: ['CR 707.2 (Copying Objects)', 'CR 611.2b (Continuous Effects)'],
  examples: ['~ becomes a copy of that creature for as long as that creature remains tapped'],
  rejects: [
    '~ becomes a copy of that creature for as long as ~ remains tapped',
    '~ becomes a copy of that creature while it remains tapped',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('~ becomes a copy of '),
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      pattern(/ for as long as that creature remains tapped(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, of] = r.value;
    if (of.det !== 'anaphor') return { ok: false };
    return {
      ok: true,
      value: [
        makeClause(COPY_TAPPED_ID, 'becomeCopyWhileTapped', { of }, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});

const IT_COPY_ID = 'effect.it-becomes-copy-of-self';
const IT_ISLAND_ID = 'effect.it-becomes-island';

/**
 * `effect.it-becomes-copy-of-self`: "it becomes a copy of ~" (The Flood of Mars; CR 707.2, 613.2a): the object the sentence before named gets the copiable values of this
 * permanent, with no duration. Not read: an exception, a duration, another subject.
 */
export const EFFECT_IT_BECOMES_COPY_OF_SELF = defineRule<Clauses>({
  id: IT_COPY_ID,
  family: 'effect',
  leading: ['it'],
  cites: ['CR 707.2 (Copying Objects)', 'CR 613.2a (Interaction of Continuous Effects)'],
  examples: ['it becomes a copy of ~'],
  rejects: ['it becomes a copy of that creature', 'it becomes a copy of ~ until end of turn'],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.it'] }),
      pattern(/ becomes a copy of ~(?![\p{L}\p{N}]| until| for| except)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [of] = r.value;
    return {
      ok: true,
      value: [makeClause(IT_COPY_ID, 'itBecomesCopyOfSelf', { of }, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

/**
 * `effect.it-becomes-island`: "it becomes an Island in addition to its other types" (The Flood of Mars; CR 205.1b, 305.7, 613.1d): the land has the type Island besides its own,
 * with no duration. Not read: another land type, a duration.
 */
export const EFFECT_IT_BECOMES_ISLAND = defineRule<Clauses>({
  id: IT_ISLAND_ID,
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 205.1b (Type Line)',
    'CR 305.7 (Lands)',
    'CR 613.1d (Interaction of Continuous Effects)',
  ],
  examples: ['it becomes an Island in addition to its other types'],
  rejects: ['it becomes a Swamp in addition to its other types', 'it becomes an Island'],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.it'] }),
      pattern(/ becomes an Island in addition to its other types(?![\p{L}\p{N}]| until)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [of] = r.value;
    return {
      ok: true,
      value: [makeClause(IT_ISLAND_ID, 'itBecomesIsland', { of }, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

const SHUFFLE_ENTRIES_ID = 'effect.shuffle-creatures-entering-from-exile';

/**
 * `effect.shuffle-creatures-entering-from-exile`: "until end of turn, if one or more creatures would enter from exile or after being cast from exile, their owners shuffle them
 * into their libraries instead" (Don't Blink; CR 614.1a, 614.12, 701.24). Not read: another zone, duration or destination.
 */
export const EFFECT_SHUFFLE_ENTRIES = defineRule<Clauses>({
  id: SHUFFLE_ENTRIES_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 701.24 (Shuffle)',
  ],
  examples: [
    'until end of turn, if one or more creatures would enter from exile or after being cast from exile, their owners shuffle them into their libraries instead',
  ],
  rejects: [
    'until end of turn, if one or more creatures would enter from your graveyard, their owners shuffle them into their libraries instead',
    'until end of turn, if one or more creatures would enter from exile, exile them instead',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /until end of turn, if one or more creatures would enter from exile or after being cast from exile, their owners shuffle them into their libraries instead(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(SHUFFLE_ENTRIES_ID, 'shuffleEntriesFromExile', {}, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});

const EXILE_TAKEOVER_ID = 'effect.exile-own-creature-with-takeover-counter';

/**
 * `effect.exile-own-creature-with-takeover-counter`: "exile a creature you control and put a takeover counter on it" (The Master, Formed Anew; CR 608.2d, 701.13, 122.1): a creature
 * chosen as the ability resolves, not a target, then the counter on the card in exile. Not read: a target, another permanent, another counter, a count.
 */
export const EFFECT_EXILE_OWN_WITH_TAKEOVER = defineRule<Clauses>({
  id: EXILE_TAKEOVER_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 701.13 (Exile)', 'CR 122.1 (Counters)'],
  examples: ['exile a creature you control and put a takeover counter on it'],
  rejects: [
    'exile target creature you control and put a takeover counter on it',
    'exile a creature you control and put a void counter on it',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /exile a creature you control and put a takeover counter on it(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(EXILE_TAKEOVER_ID, 'exileOwnWithTakeover', {}, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});

const NOT_CREATURE_ID = 'effect.self-isnt-creature';

/**
 * `effect.self-isnt-creature`: "~ isn't a creature until end of turn" (Weeping Angel; CR 205.1a, 613.1d): the permanent loses the creature type until end of turn, with the subtypes
 * only a creature has. The engine's `setTypes` with `removeTypes`. Not read: another subject, another type, another duration.
 */
export const EFFECT_SELF_ISNT_CREATURE = defineRule<Clauses>({
  id: NOT_CREATURE_ID,
  family: 'effect',
  leading: ['~'],
  cites: ['CR 205.1a (Card Types)', 'CR 613.1d (Interaction of Continuous Effects)'],
  examples: ["~ isn't a creature until end of turn", '~ isn’t a creature until end of turn'],
  rejects: [
    "~ isn't a creature",
    "it isn't a creature until end of turn",
    "~ isn't an artifact until end of turn",
    "~ isn't a creature until your next turn",
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`~ isn['’]t a creature until end of turn${BOUNDARY}`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(NOT_CREATURE_ID, 'selfIsntCreature', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

const SELF_SHUFFLE_ID = 'effect.owner-shuffles-self';

/**
 * `effect.owner-shuffles-self`: "~'s owner shuffles it into their library" (Cerulean Sphinx, Lightning Shrieker, Blitz Hellion, Lembas; CR 108.3, 701.24, 111.7: the owner of the permanent, not
 * its controller, shuffles it into their own library, which is shuffled even when a token went nowhere). The engine's `moveToZone` of the source and `shuffle` of its owner. Not read: another
 * subject, the controller, another place, text after it that the clause does not own ("then ...", Mirror-Mad Phantasm's "If that player does ...").
 */
export const EFFECT_OWNER_SHUFFLES_SELF = defineRule<Clauses>({
  id: SELF_SHUFFLE_ID,
  family: 'effect',
  leading: ["~'s", '~’s'],
  cites: ['CR 108.3 (Cards)', 'CR 701.24 (Shuffle)', 'CR 111.7 (Tokens)'],
  examples: [
    "~'s owner shuffles it into their library",
    '~’s owner shuffles it into their library',
  ],
  rejects: [
    "~'s controller shuffles it into their library",
    "~'s owner shuffles it into their graveyard",
    "~'s owner shuffles another creature into their library",
    "target creature's owner shuffles it into their library",
    "~'s owner shuffles it into their library, then draws a card",
    "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~ is revealed",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `~['’]s owner shuffles it into their library(?!, then)(?!\\. if that player does)${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(SELF_SHUFFLE_ID, 'ownerShufflesSelf', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

export const TEN_MASTERS_EFFECT_RULES = [
  EFFECT_OWNER_SHUFFLES_TARGET,
  EFFECT_OWNER_SHUFFLES_SELF,
  EFFECT_SELF_ISNT_CREATURE,
  EFFECT_OFFER_CONTROL_AND_GOAD,
  EFFECT_CHOOSE_NAME_THEN_GOAD,
  EFFECT_BECOMES_COPY_WHILE_TAPPED,
  EFFECT_IT_BECOMES_COPY_OF_SELF,
  EFFECT_IT_BECOMES_ISLAND,
  EFFECT_SHUFFLE_ENTRIES,
  EFFECT_EXILE_OWN_WITH_TAKEOVER,
];
