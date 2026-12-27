/**
 * Trigger rules of stage P18 (D-108, D-111): the events the engine's trigger slice runs besides the
 * ones of `index.ts`. The beginning of the steps and phases that have no kind of their own (the draw
 * step, the beginning of combat, the main phases, the end of combat), a card drawn, combat damage
 * dealt, leaving the battlefield. `upkeep` and `endStep` stay in `index.ts` (they also read "each
 * opponent's" now). Each rule says what the text says; what the engine can run is the lowering's
 * business (`lower/triggers.ts`).
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  sequence,
} from '../../combinators';
import type { IrNoun, IrTrigger, Span } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { makeNoun, permanentOrAttachedSubject, stepOwner, youNoun } from './subjects';

type Step = NonNullable<IrTrigger['step']>;

const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';

function stepTrigger(
  rule: string,
  span: { start: number; end: number },
  step: Step,
  actor: IrNoun,
  alsoStep?: IrTrigger['alsoStep'],
): IrTrigger {
  return {
    kind: 'trigger',
    event: 'step',
    step,
    ...(alsoStep === undefined ? {} : { alsoStep }),
    actor,
    args: {},
    span,
    rule,
  };
}

/** The phases that follow whose turn it is: "draw step", "precombat main phase", ... */
const PHASE_WORDS: readonly { readonly words: string; readonly step: Step }[] = [
  { words: 'draw step', step: 'draw' },
  { words: 'precombat main phase', step: 'main1' },
  { words: 'first main phase', step: 'main1' },
  { words: 'postcombat main phase', step: 'main2' },
  { words: 'second main phase', step: 'main2' },
];

/**
 * `trigger.step`: "the beginning of your draw step", "the beginning of each opponent's draw step",
 * "the beginning of your precombat main phase", "... postcombat main phase", "the beginning of
 * combat on your turn", "the beginning of each combat", "the beginning of the end of combat step" and
 * "end of combat" (CR 603.2b: it triggers as that step or phase begins; CR 500.2 the order of the
 * phases and steps; CR 505.1 the first main phase is the precombat main phase, the second the postcombat
 * one; CR 511.2 "at end of combat" triggers as the end of combat step begins). The turn it is about is
 * the actor ("your" is the controller of the ability, "each opponent's" a turn of another player). The
 * upkeep and the end step are `trigger.upkeep` and `trigger.end-step`.
 */
export const TRIGGER_STEP = defineRule<IrTrigger>({
  id: 'trigger.step',
  family: 'trigger',
  leading: ['the', 'end'],
  cites: [
    'CR 603.2b (Handling Triggered Abilities)',
    'CR 500.2 (Phases and Steps)',
    'CR 504.1 (Draw Step)',
    'CR 505.1 (Main Phase)',
    'CR 507.1 (Beginning of Combat Step)',
    'CR 511.2 (End of Combat Step)',
  ],
  examples: [
    'the beginning of your draw step',
    "the beginning of each opponent's draw step",
    // Well of Ideas (CR 102.2, 603.2b).
    "the beginning of each other player's draw step",
    "the beginning of each player's draw step",
    'the beginning of each draw step',
    'the beginning of your precombat main phase',
    'the beginning of your postcombat main phase',
    'the beginning of each of your postcombat main phases',
    // Frontier Siege (issue 103, CR 505.1): both main phases of the controller's turn.
    'the beginning of each of your main phases',
    'the beginning of each of your draw steps',
    'the beginning of your first main phase',
    'the beginning of your second main phase',
    'the beginning of combat on your turn',
    // D-522 (Hylda deck, group 2, Citadel Siege): the beginning of combat of a turn of an opponent.
    'the beginning of combat on each opponent’s turn',
    "the beginning of combat on each opponent's turn",
    'the beginning of each combat',
    // Kitt Kanto, Mayhem Diva (issue 147): every player's beginning of combat, the same step as "each combat".
    'the beginning of combat on each player’s turn',
    "the beginning of combat on each player's turn",
    // Overencumbered (CR 303.4m, 603.2b): the beginning of combat of the turn of the player the Aura enchants.
    "the beginning of combat on enchanted opponent's turn",
    'the beginning of combat on enchanted player’s turn',
    'the beginning of the end of combat step',
    'end of combat',
    'end of combat on your turn',
    // Righteous Authority (CR 303.4b, 603.2b): the draw step of the controller of the permanent the Aura is attached to.
    'the beginning of the draw step of enchanted creature’s controller',
    "the beginning of the precombat main phase of enchanted creature's controller",
  ],
  rejects: [
    'the beginning of the draw step of enchanted creature’s controllers',
    "the beginning of the draw step of enchanted land's controller",
    'the beginning of the draw step',
    'the beginning of your upkeep',
    'the beginning of your end step',
    'the beginning of combat',
    'the beginning of combat on each opponent’s turns',
    'the beginning of combat on each player’s turns',
    "the beginning of combat on enchanted opponents' turn",
    "the beginning of combat on each enchanted opponent's turn",
    "the beginning of combat on enchanted opponent's turns",
    'the beginning of your next draw step',
    'the beginning of your main phase',
    'the beginning of each of their main phases',
    'the beginning of each of your main phase',
    'the beginning of each of your postcombat main phase',
    'the beginning of each of their postcombat main phases',
    'the beginning of each of your postcombat main phases and',
    "the beginning of each opponent's precombat main phase and",
    'the beginning of the next end of combat step',
    'end of combat on target opponent’s turn',
    'end of turn',
    'the end of combat',
  ],
  parse: (ctx, pos) => {
    const at = (end: number) => ({ start: pos, end });
    // Righteous Authority (CR 303.4b, 603.2b): "the beginning of the draw step of enchanted creature's controller": the step of the turn of whoever controls the host of the Aura.
    const ofController = sequence(
      literal('the beginning of the '),
      choice(
        ...PHASE_WORDS.map(({ words, step }) =>
          map(
            pattern(
              new RegExp(`${words} of enchanted creature['’]s controller${NOT_IN_WORD}`, 'iu'),
            ),
            () => step,
          ),
        ),
      ),
    )(ctx, pos);
    if (ofController.ok) {
      const actor = makeNoun('trigger.step', at(ofController.pos), 'eachPlayer', {
        raw: 'eachPlayer',
      });
      return {
        ok: true,
        value: {
          ...stepTrigger('trigger.step', at(ofController.pos), ofController.value[1], actor),
          enchantedControllerTurn: true as const,
        },
        pos: ofController.pos,
      };
    }
    const phase = sequence(
      literal('the beginning of '),
      stepOwner(false),
      choice(
        ...PHASE_WORDS.map(({ words, step }) =>
          map(pattern(new RegExp(`${words}${NOT_IN_WORD}`, 'iu')), () => step),
        ),
      ),
    );
    // "each of your postcombat main phases" (CR 500.1, 505.1; D-356): the plural of "your postcombat main phase", for the turns of the controller.
    const plural = sequence(
      literal('the beginning of each of your '),
      choice(
        ...PHASE_WORDS.map(({ words, step }) =>
          map(pattern(new RegExp(`${words}s${NOT_IN_WORD}`, 'iu')), () => step),
        ),
      ),
    )(ctx, pos);
    // "each of your main phases" (CR 505.1): the precombat and the postcombat main phase of the turns of the controller.
    const bothMains = pattern(
      new RegExp(`the beginning of each of your main phases${NOT_IN_WORD}`, 'iu'),
    )(ctx, pos);
    if (bothMains.ok) {
      const actor = makeNoun('trigger.step', at(bothMains.pos), 'you', { raw: 'you' });
      return {
        ok: true,
        value: stepTrigger('trigger.step', at(bothMains.pos), 'main1', actor, 'main2'),
        pos: bothMains.pos,
      };
    }
    const owned = plural.ok
      ? ({ ok: true, value: [null, 'you' as const, plural.value[1]], pos: plural.pos } as const)
      : phase(ctx, pos);
    if (owned.ok) {
      const [, det, step] = owned.value;
      // A main phase is "your" or "each" player's, a turn of "each opponent" too (CR 505.1).
      const actor = makeNoun('trigger.step', at(owned.pos), det, { raw: det });
      return {
        ok: true,
        value: stepTrigger('trigger.step', at(owned.pos), step, actor),
        pos: owned.pos,
      };
    }
    const combat = sequence(
      literal('the beginning of '),
      choice(
        map(pattern(new RegExp(`combat on your turn${NOT_IN_WORD}`, 'iu')), () => 'you' as const),
        map(
          pattern(new RegExp(`combat on each opponent['’]s turn${NOT_IN_WORD}`, 'iu')),
          () => 'eachOpponent' as const,
        ),
        map(pattern(new RegExp(`each combat${NOT_IN_WORD}`, 'iu')), () => 'eachPlayer' as const),
        // Kitt Kanto, Mayhem Diva: "combat on each player's turn", the beginning of combat of every turn.
        map(
          pattern(new RegExp(`combat on each player['’]s turn${NOT_IN_WORD}`, 'iu')),
          () => 'eachPlayer' as const,
        ),
        // Overencumbered (CR 303.4m, 603.2b): "combat on enchanted opponent's turn", the turn of the player the Aura is attached to.
        map(
          pattern(
            new RegExp(`combat on enchanted (?:opponent|player)['’]s turn${NOT_IN_WORD}`, 'iu'),
          ),
          () => 'enchanted' as const,
        ),
      ),
    )(ctx, pos);
    if (combat.ok) {
      const enchanted = combat.value[1] === 'enchanted';
      const who = enchanted ? 'eachPlayer' : combat.value[1];
      const actor = makeNoun('trigger.step', at(combat.pos), who, { raw: who });
      const trigger = stepTrigger('trigger.step', at(combat.pos), 'beginCombat', actor);
      return {
        ok: true,
        value: enchanted ? { ...trigger, enchantedPlayerTurn: true as const } : trigger,
        pos: combat.pos,
      };
    }
    // "end of combat": nobody's in particular; "on your turn" says whose.
    const ending = choice(
      map(
        pattern(new RegExp(`the beginning of the end of combat step${NOT_IN_WORD}`, 'iu')),
        () => 'eachPlayer' as const,
      ),
      map(
        pattern(new RegExp(`end of combat on your turn${NOT_IN_WORD}`, 'iu')),
        () => 'you' as const,
      ),
      map(pattern(new RegExp(`end of combat${NOT_IN_WORD}`, 'iu')), () => 'eachPlayer' as const),
    )(ctx, pos);
    if (!ending.ok) return ending;
    const actor = makeNoun('trigger.step', at(ending.pos), ending.value, { raw: ending.value });
    return {
      ok: true,
      value: stepTrigger('trigger.step', at(ending.pos), 'combatEnd', actor),
      pos: ending.pos,
    };
  },
});

const ORDINALS: Readonly<Record<string, number>> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
};

/**
 * `trigger.drawn`: "you draw a card", "an opponent draws a card", "a player draws a card", "enchanted player draws a card", "you draw
 * your second card each turn", "an opponent draws their second card each turn" (CR 121.1: drawing a
 * card; CR 603.2c: it triggers once for each card drawn), and, since Orcish Bowmasters, "a card except the first one they draw in each of their draw steps" (CR 504.1), and
 * since Wiretapping its opposite, "your first card during each of your draw steps". The card is not read.
 */
export const TRIGGER_DRAWN = defineRule<IrTrigger>({
  id: 'trigger.drawn',
  family: 'trigger',
  leading: ['you', 'an', 'a', 'enchanted'],
  cites: [
    'CR 121.1 (Drawing a Card)',
    'CR 121.2 (Drawing a Card)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: [
    'you draw a card',
    'an opponent draws a card',
    'a player draws a card',
    'you draw your second card each turn',
    'you draw your first card each turn',
    'an opponent draws their second card each turn',
    'a player draws their second card during their turn',
    'a player draws their third card each turn',
    // Curse of Fool's Wisdom (CR 303.4m): the player the Aura is attached to.
    'enchanted player draws a card',
    'enchanted player draws their second card each turn',
    // Orcish Bowmasters (CR 504.1): every draw but the first one of a draw step.
    'you draw a card except the first one you draw in each of your draw steps',
    'an opponent draws a card except the first one they draw in each of their draw steps',
    // Wiretapping (CR 504.1): only the first draw of a draw step.
    'you draw your first card during each of your draw steps',
    'an opponent draws their first card during each of their draw steps',
  ],
  rejects: [
    'you draw a card except the first one they draw in each of their draw steps',
    'an opponent draws a card except the first one you draw in each of your draw steps',
    'you draw a card except the first one you draw each turn',
    'you draw your first card during each of their draw steps',
    'you draw your second card during each of your draw steps',
    'you draw your second card during your turn',
    'a player draws their second card during your turn',
    'you draw your first card during your draw step',
    'you draw two cards',
    'you draw your second card',
    'you draw their second card each turn',
    'an opponent draws your second card each turn',
    'an opponent draw a card',
    'you drew a card',
    'you draw your sixth card each turn',
    'you draw a card or discard a card',
    'one or more players draw a card',
    'each opponent draws a card',
    'enchanted player draw a card',
    'enchanted players draw a card',
    'enchanted opponent draws a card',
    'the enchanted player draws a card',
    'enchanted player draws your second card each turn',
  ],
  parse: (ctx, pos) => {
    const who = choice(
      map(sequence(youNoun('trigger.drawn'), literal(' draw ')), ([you]) => ({
        actor: you,
        possessive: 'your',
      })),
      map(spanned(literal('an opponent draws ')), ({ span }) => ({
        actor: makeNoun(
          'trigger.drawn',
          { start: span.start, end: span.start + 'an opponent'.length },
          'eachOpponent',
          { raw: 'an opponent' },
        ),
        possessive: 'their',
      })),
      map(spanned(literal('a player draws ')), ({ span }) => ({
        actor: makeNoun(
          'trigger.drawn',
          { start: span.start, end: span.start + 'a player'.length },
          'eachPlayer',
          { raw: 'a player' },
        ),
        possessive: 'their',
      })),
      // Curse of Fool's Wisdom (CR 303.4m, 121.1, 603.2): the engine's `who: 'enchantedPlayer'`, the player the Aura is attached to.
      map(spanned(literal('enchanted player draws ')), ({ span }) => ({
        actor: makeNoun(
          'trigger.drawn',
          { start: span.start, end: span.start + 'enchanted player'.length },
          'eachPlayer',
          { raw: 'enchanted player', enchantedPlayer: true },
        ),
        possessive: 'their',
      })),
    );
    const subject = who(ctx, pos);
    if (!subject.ok) return subject;
    const { actor, possessive } = subject.value;
    const pronoun = possessive === 'your' ? 'you' : 'they';
    type Which =
      | number
      | undefined
      | 'exceptFirstInDrawStep'
      | 'firstInDrawStep'
      | `theirTurn${number}`;
    const count: Parser<Which> = choice<Which>(
      // Orcish Bowmasters (CR 504.1, 121.1): every draw but the first one the player makes in their draw step.
      map(
        pattern(
          new RegExp(
            `a card except the first one ${pronoun} draw in each of ${possessive} draw steps${NOT_IN_WORD}`,
            'iu',
          ),
        ),
        () => 'exceptFirstInDrawStep' as const,
      ),
      // Wiretapping (CR 504.1, 121.1): only the first draw the player makes in their draw step.
      map(
        pattern(
          new RegExp(
            `${possessive} first card during each of ${possessive} draw steps${NOT_IN_WORD}`,
            'iu',
          ),
        ),
        () => 'firstInDrawStep' as const,
      ),
      map(pattern(new RegExp(`a card${NOT_IN_WORD}`, 'iu')), () => undefined),
      // The Council of Four (CR 603.2): the nth card, only while the player who draws is the active player.
      map(
        pattern(
          new RegExp(
            `their (first|second|third|fourth|fifth) card during their turn${NOT_IN_WORD}`,
            'iu',
          ),
        ),
        (m) => `theirTurn${ORDINALS[(m[1] ?? '').toLowerCase()] ?? 0}` as const,
      ),
      map(
        pattern(
          new RegExp(
            `${possessive} (first|second|third|fourth|fifth) card each turn${NOT_IN_WORD}`,
            'iu',
          ),
        ),
        (m) => ORDINALS[(m[1] ?? '').toLowerCase()],
      ),
    );
    const r = count(ctx, subject.pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const theirTurn =
      typeof r.value === 'string' && r.value.startsWith('theirTurn')
        ? Number(r.value.slice('theirTurn'.length))
        : undefined;
    const trigger: IrTrigger = {
      kind: 'trigger',
      event: 'drawn',
      actor,
      ...(theirTurn === undefined ? {} : { nth: theirTurn, duringTheirTurn: true as const }),
      ...(typeof r.value === 'number' ? { nth: r.value } : {}),
      ...(r.value === 'exceptFirstInDrawStep' ? { exceptFirstInDrawStep: true as const } : {}),
      ...(r.value === 'firstInDrawStep' ? { firstInDrawStep: true as const } : {}),
      args: {},
      span,
      rule: 'trigger.drawn',
    };
    return { ok: true, value: trigger, pos: r.pos };
  },
});

type Damaged = { readonly damaged: IrTrigger['damaged']; readonly span: Span };

/** " deals combat damage to a player" and the like: what the damage went to, and the words read. */
function damagedWords(damaged: IrTrigger['damaged'], to: string): Parser<Damaged> {
  return map(
    spanned(pattern(new RegExp(` deals? combat damage${to}${NOT_IN_WORD}`, 'iu'))),
    ({ span }) => ({ damaged, span }),
  );
}

/**
 * `trigger.combat-damage`: "~ deals combat damage to a player", "a creature you control deals
 * combat damage to a player", "equipped creature deals combat damage to an opponent", "~ deals
 * combat damage to a creature", "~ deals combat damage" (CR 120.2a combat damage, CR 510.2 it is
 * dealt simultaneously; CR 603.2 it triggers for each source and recipient). "One or more creatures
 * deal combat damage" is one trigger for a group and is not read, nor is damage that is not combat
 * damage or damage to a planeswalker only ("to a player or planeswalker" is read, D-373).
 */
export const TRIGGER_COMBAT_DAMAGE = defineRule<IrTrigger>({
  id: 'trigger.combat-damage',
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an', 'equipped', 'enchanted', 'your'],
  cites: [
    'CR 120.2a (Damage)',
    'CR 510.2 (Combat Damage Step)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    '~ deals combat damage to a player',
    // Falcon and Redwing: the name is two names joined by "and", so its own text says "deal".
    '~ deal combat damage to a player',
    'a creature you control that was turned face up this turn deals combat damage to a player',
    '~ deals combat damage to an opponent',
    '~ deals combat damage to you',
    'a creature deals combat damage to you',
    'a creature deals combat damage to one of your opponents',
    '~ deals combat damage to a creature',
    '~ deals combat damage to a player or planeswalker',
    '~ deals combat damage to a player or battle',
    '~ deals combat damage to a player who controls more lands than you',
    'a creature you control deals combat damage to an opponent who controls more creatures than you',
    'a creature you control deals combat damage to a player or planeswalker',
    '~ deals combat damage',
    'a creature you control deals combat damage to a player',
    'another creature you control deals combat damage to an opponent',
    'equipped creature deals combat damage to a player',
    'enchanted creature deals combat damage to a player',
    'a creature deals combat damage to a creature',
    'a creature deals combat damage to its owner',
    // Archivist of Gondor (CR 903.3, 120.2a): the commander its owner designated, which the controller owns.
    'your commander deals combat damage to a player',
  ],
  rejects: [
    'your commanders deal combat damage to a player',
    'your creature deals combat damage to a player',
    '~ deals damage to a player',
    '~ deals combat damage to a player or a planeswalker',
    '~ deals combat damage to a player or planeswalkers',
    '~ deals combat damage to a player or battles',
    '~ deals combat damage to a player or a battle',
    '~ deals combat damage to an opponent or planeswalker',
    '~ deals combat damage to a creature or planeswalker',
    '~ deals combat damage to you and',
    '~ deals combat damage to your',
    '~ deals combat damage to a planeswalker',
    'a creature you control deal combat damage to a player',
    'one or more creatures you control deal combat damage to a player',
    '~ deals combat damage to a player and',
    '~ deals combat damage to a player who controls more lands',
    '~ deals combat damage to a player who controls more cards than you',
    '~ deals combat damage to a player who controls more lands than each opponent',
    '~ deals combat damage to a creature who controls more lands than you',
    '~ deals noncombat damage to a player',
    '~ or another creature deals combat damage to a player',
  ],
  parse: (ctx, pos) => {
    const dealt = sequence(
      map(
        sequence(
          permanentOrAttachedSubject('trigger.combat-damage'),
          // CR 701.40b, 400.7 (Kaust, Eyes of the Glade): "a creature you control that was turned face up this turn", read from the turn log.
          optional(
            map(pattern(/ that was turned face up this turn(?![\p{L}\p{N}])/iu), () => true),
            false,
          ),
        ),
        ([subject, turnedUp]): IrNoun =>
          turnedUp
            ? { ...subject, filter: { ...subject.filter, turnedFaceUpThisTurn: true } }
            : subject,
      ),
      choice(
        // D-373: "to a player or planeswalker" before "to a player", of which it is an extension.
        damagedWords('playerOrPlaneswalker', ' to a player or planeswalker'),
        // Furnace Reins (CR 120.2a, 506.3): a battle is damaged by an attacker like a planeswalker.
        damagedWords('playerOrBattle', ' to a player or battle'),
        damagedWords('player', ' to a player'),
        // The Beast, Deathless Prince (CR 108.3): the player who owns the creature.
        damagedWords('owner', ' to its owner'),
        damagedWords('opponent', ' to an opponent'),
        // Issue 101 (Gix, Yawgmoth Praetor): "one of your opponents" is an opponent of the controller.
        damagedWords('opponent', ' to one of your opponents'),
        // Teysa, Envoy of Ghosts (CR 113.7a): the controller of the ability is the player damaged.
        damagedWords('you', ' to you'),
        damagedWords('creature', ' to a creature'),
        damagedWords(undefined, ''),
      ),
    )(ctx, pos);
    if (!dealt.ok) return dealt;
    const [what, { damaged, span: words }] = dealt.value;
    // A card whose name is two names joined by "and" is plural in its own text ("Falcon and Redwing deal combat damage"): only `~` takes "deal".
    if (what.det !== 'self' && /^ deal /iu.test(ctx.text.slice(words.start, words.start + 6))) {
      return fail(ctx, pos);
    }
    // CR 603.2: "to a player who controls more lands than you" qualifies the player damaged; the lowering reads it as a condition of the event itself.
    const who =
      damaged === 'player' || damaged === 'opponent'
        ? spanned(
            pattern(
              new RegExp(` who controls more (lands|creatures) than you${NOT_IN_WORD}`, 'iu'),
            ),
          )(ctx, dealt.pos)
        : undefined;
    const whoRead = who?.ok === true ? who : undefined;
    const end = whoRead === undefined ? dealt.pos : whoRead.pos;
    const span = { start: pos, end };
    // The player hit is the antecedent of "that player" in the body.
    const recipient =
      damaged === 'player' || damaged === 'opponent'
        ? makeNoun(
            'trigger.combat-damage',
            {
              start: words.end - (damaged === 'player' ? 'a player'.length : 'an opponent'.length),
              end: words.end,
            },
            damaged === 'player' ? 'eachPlayer' : 'eachOpponent',
            { raw: damaged === 'player' ? 'a player' : 'an opponent' },
          )
        : undefined;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'dealsCombatDamage',
        subject: what,
        ...(damaged === undefined ? {} : { damaged }),
        ...(recipient === undefined ? {} : { recipient }),
        ...(whoRead === undefined
          ? {}
          : {
              whileCondition: {
                kind: 'condition',
                test: {
                  kind: 'subjectControllerHasMore',
                  stat: /creatures/iu.test(whoRead.value.value[1] ?? '')
                    ? ('creatures' as const)
                    : ('lands' as const),
                },
                span: whoRead.value.span,
                rule: 'trigger.combat-damage',
              },
            }),
        args: {},
        span,
        rule: 'trigger.combat-damage',
      },
      pos: end,
    };
  },
});

/**
 * `trigger.leaves`: "~ leaves the battlefield", "a creature you control leaves the battlefield",
 * "equipped creature leaves the battlefield" (CR 603.6c: leaves-the-battlefield abilities trigger when a
 * permanent goes to another zone; CR 603.10a they look back in time). Where the permanent went ("and is
 * put into a graveyard") is not read; "dies" is `trigger.dies`; "without dying" (CR 700.4) is any zone but a graveyard.
 */
export const TRIGGER_LEAVES = defineRule<IrTrigger>({
  id: 'trigger.leaves',
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an', 'equipped', 'enchanted'],
  cites: [
    'CR 603.6c (Handling Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 700.4 (General)',
  ],
  examples: [
    '~ leaves the battlefield',
    'a creature you control leaves the battlefield',
    'another creature you control leaves the battlefield',
    'a creature leaves the battlefield',
    'equipped creature leaves the battlefield',
    'a permanent you control leaves the battlefield',
    'another creature you control leaves the battlefield without dying',
  ],
  rejects: [
    '~ leaves',
    '~ leaves the battlefield and',
    '~ leaves your graveyard',
    '~ leave the battlefield',
    '~ left the battlefield',
    '~ leaves the battlefield or dies',
    '~ or another creature leaves the battlefield',
    'one or more creatures you control leave the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      permanentOrAttachedSubject('trigger.leaves'),
      pattern(new RegExp(` leaves the battlefield${NOT_IN_WORD}`, 'iu')),
      // CR 700.4: "without dying": to any zone but a graveyard.
      optional(pattern(new RegExp(` without dying${NOT_IN_WORD}`, 'iu')), null),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'leavesBattlefield',
        subject: r.value[0],
        ...(r.value[2] === null ? {} : { withoutDying: true as const }),
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.leaves',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.dealt-damage`: "~ is dealt damage", "a creature you control is dealt damage", "~ is dealt combat damage"
 * (stage P29, D-133, CR 120.3, 603.2, 603.2g: it triggers once for each source that damages the permanent, in the moment
 * the damage is dealt, so it triggers for the damage that kills it, and not for damage that is entirely prevented).
 * "Is dealt noncombat damage" (CR 120.2b) and "is dealt excess damage" (CR 120.10: damage dealt that was more than lethal damage; the amount of the event is the excess, Fall of
 * Cair Andros) are read as well, with or without the other ("excess noncombat damage"). "For the first time each turn" (Hercules, Olympian Hero; CR 120.3) limits it to the first damage the
 * permanent is dealt in the turn. "Is dealt damage by a creature" says more, and is not read.
 */
export const TRIGGER_DEALT_DAMAGE = defineRule<IrTrigger>({
  id: 'trigger.dealt-damage',
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an', 'equipped', 'enchanted'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 603.2g (Handling Triggered Abilities)',
  ],
  examples: [
    '~ is dealt damage',
    '~ is dealt combat damage',
    'a creature you control is dealt damage',
    'another creature you control is dealt damage',
    'equipped creature is dealt damage',
    'a Zombie you control is dealt combat damage',
    '~ is dealt noncombat damage',
    'a creature is dealt excess damage',
    'a creature an opponent controls is dealt excess noncombat damage',
    'a creature you control is dealt excess combat damage',
    // Hercules, Olympian Hero (CR 120.3): only the first damage of the turn.
    '~ is dealt damage for the first time each turn',
    '~ is dealt combat damage for the first time each turn',
    'a creature you control is dealt damage for the first time each turn',
  ],
  rejects: [
    '~ is dealt damage for the first time',
    '~ is dealt damage for the second time each turn',
    '~ is dealt damage for the first time this turn',
    '~ is dealt damage each turn',
    '~ is dealt damage by a creature',
    '~ is dealt excess noncombat damage by a creature',
    '~ is dealt noncombat excess damage',
    '~ is dealt excess excess damage',
    '~ is dealt excess',
    '~ are dealt damage',
    '~ is dealt damage or dies',
    '~ is dealt',
    '~ deals damage',
    '~ was dealt damage',
    'you are dealt damage',
    '~ is dealt combat damage by a creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      permanentOrAttachedSubject('trigger.dealt-damage'),
      pattern(/ is dealt (excess )?(combat |noncombat )?damage(?![\p{L}\p{N}]| by )/iu),
      optional(
        map(pattern(/ for the first time each turn(?![\p{L}\p{N}])/iu), () => true),
        false,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const first = r.value[2];
    const excess = r.value[1][1] !== undefined;
    const kind = (r.value[1][2] ?? '').trim().toLowerCase();
    const combat = kind === 'combat';
    const noncombat = kind === 'noncombat';
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'dealtDamage',
        subject: r.value[0],
        ...(combat ? { combat: true as const } : {}),
        ...(noncombat ? { noncombat: true as const } : {}),
        ...(excess ? { excess: true as const } : {}),
        ...(first ? { firstEachTurn: true as const } : {}),
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.dealt-damage',
      },
      pos: r.pos,
    };
  },
});

export const EVENT_TRIGGER_RULES = [
  TRIGGER_STEP,
  TRIGGER_DRAWN,
  TRIGGER_COMBAT_DAMAGE,
  TRIGGER_DEALT_DAMAGE,
  TRIGGER_LEAVES,
];
