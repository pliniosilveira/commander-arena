/** Trigger rules of the Doctor Who cards: each rule is one phrase; the lowering is the plain trigger lowering. */
import { map, pattern, sequence } from '../../combinators';
import type { IrNoun, IrTrigger } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { makeNoun } from './subjects';

const RULE = 'trigger.self-or-paired-dealt-damage';

/**
 * `trigger.self-or-paired-dealt-damage`: "~ or a creature it's paired with is dealt damage" (Donna Noble; CR 120.3, 603.2, 702.95b): the damage may be dealt to the
 * permanent or to its partner. The engine's `dealtDamage` with `selfOrPaired`. Not read: another subject, combat or noncombat damage, "each other".
 */
export const TRIGGER_SELF_OR_PAIRED_DEALT_DAMAGE = defineRule<IrTrigger>({
  id: RULE,
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 120.3 (Damage)', 'CR 603.2 (Handling Triggered Abilities)', 'CR 702.95b (Soulbond)'],
  examples: [
    "~ or a creature it's paired with is dealt damage",
    '~ or a creature it’s paired with is dealt damage',
  ],
  rejects: [
    "~ or a creature it's paired with is dealt combat damage",
    '~ or a creature you control is dealt damage',
    "~ or a creature it's paired with dies",
    '~ is dealt damage',
  ],
  parse: map(
    spanned(
      sequence(
        pattern(/~ or a creature it['’]s paired with is dealt damage(?![\p{L}\p{N}]| by )/iu),
      ),
    ),
    ({ span }): IrTrigger => {
      const subject: IrNoun = makeNoun(RULE, span, 'a', {
        raw: "~ or a creature it's paired with",
        selfOrPaired: true,
      });
      return { kind: 'trigger', event: 'dealtDamage', subject, args: {}, span, rule: RULE };
    },
  ),
});

/**
 * `trigger.self-becomes-untapped-in-untap-step`: "~ becomes untapped during your untap step" (The Ninth Doctor; CR 502.3, 603.2e): the engine's `becomesUntapped` with
 * `untapStep`. Not read: another subject or step.
 */
export const TRIGGER_SELF_UNTAPPED_IN_UNTAP_STEP = defineRule<IrTrigger>({
  id: 'trigger.self-becomes-untapped-in-untap-step',
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 502.3 (Untap Step)', 'CR 603.2e (Handling Triggered Abilities)'],
  examples: ['~ becomes untapped during your untap step'],
  rejects: ['~ becomes untapped', '~ becomes untapped during your upkeep'],
  parse: map(
    spanned(sequence(pattern(/~ becomes untapped during your untap step(?![\p{L}\p{N}])/iu))),
    ({ span }): IrTrigger => {
      const rule = 'trigger.self-becomes-untapped-in-untap-step';
      const subject: IrNoun = makeNoun(rule, span, 'self', { raw: '~' });
      return {
        kind: 'trigger',
        event: 'becomesUntapped',
        subject,
        untapStep: true,
        args: {},
        span,
        rule,
      };
    },
  ),
});

/**
 * `trigger.phase-out-or-exiled-batch`: "one or more other permanents phase out and whenever one or more other cards are put into exile from anywhere" (The War Doctor; CR 603.2,
 * 603.2c, 702.26, 406.1): two trigger events of one ability. Not read: one half alone, another player's, another zone.
 */
export const TRIGGER_PHASE_OUT_OR_EXILED_BATCH = defineRule<IrTrigger>({
  id: 'trigger.phase-out-or-exiled-batch',
  family: 'trigger',
  leading: ['one'],
  cites: ['CR 603.2c (Handling Triggered Abilities)', 'CR 702.26 (Phasing)', 'CR 406.1 (Exile)'],
  examples: [
    'one or more other permanents phase out and whenever one or more other cards are put into exile from anywhere',
  ],
  rejects: [
    'one or more other permanents phase out',
    'one or more other cards are put into exile from anywhere',
    'one or more permanents phase out and whenever one or more cards are put into exile from anywhere',
  ],
  parse: map(
    spanned(
      sequence(
        pattern(
          /one or more other permanents phase out and whenever one or more other cards are put into exile from anywhere(?![\p{L}\p{N}])/iu,
        ),
      ),
    ),
    ({ span }): IrTrigger => {
      const rule = 'trigger.phase-out-or-exiled-batch';
      const part = { kind: 'trigger' as const, args: {}, span, rule };
      return {
        ...part,
        event: 'exiledBatch',
        otherCards: true,
        alternatives: [{ ...part, event: 'phasedOutBatch' }],
      };
    },
  ),
});

/**
 * `trigger.opponent-with-named-acts`: "an opponent who controls an artifact named ~ draws a card during their turn" and "... gains life during their turn" (Wedding Ring; CR 121.1,
 * 119.9, 201.2, 603.2). Not read: another card type or name, another player or action, or no "during their turn".
 */
export const TRIGGER_OPPONENT_WITH_NAMED_ACTS = defineRule<IrTrigger>({
  id: 'trigger.opponent-with-named-acts',
  family: 'trigger',
  leading: ['an'],
  cites: ['CR 121.1 (Drawing a Card)', 'CR 119.9 (Life)', 'CR 201.2 (Name)'],
  examples: [
    'an opponent who controls an artifact named ~ draws a card during their turn',
    'an opponent who controls an artifact named ~ gains life during their turn',
  ],
  rejects: [
    'an opponent who controls an artifact named ~ draws a card',
    'an opponent draws a card during their turn',
    'a player who controls an artifact named ~ gains life during their turn',
  ],
  parse: map(
    spanned(
      sequence(
        pattern(
          /an opponent who controls an artifact named ~ (draws a card|gains life) during their turn(?![\p{L}\p{N}])/iu,
        ),
      ),
    ),
    ({ value, span }): IrTrigger => {
      const rule = 'trigger.opponent-with-named-acts';
      return {
        kind: 'trigger',
        event: value[0][1]?.toLowerCase() === 'draws a card' ? 'drawn' : 'lifeGained',
        actor: makeNoun(rule, span, 'a', { raw: 'an opponent', controller: 'opponent' }),
        actorControlsNamedSelf: true,
        args: {},
        span,
        rule,
      };
    },
  ),
});

export const TIMEY_TRIGGER_RULES = [
  TRIGGER_OPPONENT_WITH_NAMED_ACTS,
  TRIGGER_PHASE_OUT_OR_EXILED_BATCH,
  TRIGGER_SELF_OR_PAIRED_DEALT_DAMAGE,
];
