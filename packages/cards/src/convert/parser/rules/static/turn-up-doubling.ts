/**
 * Static rule of the Disguise deck: "If turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger, that ability triggers an additional
 * time." (Panoptic Projektor; CR 603.2d). The engine's `doubleTriggers` with the cause `permanentTurnedFaceUp`.
 */
import { literal, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { staticOf } from './angels-words';

/**
 * `static.triggers-additional-time-turned-face-up`: "If turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger, that ability triggers
 * an additional time." (CR 603.2d, 701.40b, 708.8: the cause is a face-down permanent turned face up, whoever turned it; the abilities that trigger on that event trigger once
 * more). The permanents are "a permanent you control". Not read: another player's permanents, another kind of permanent, another number of times, a second sentence, a different
 * action than turning up.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_TURNED_FACE_UP = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-turned-face-up',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 701.40b (Manifest)',
    'CR 708.8 (Face-Down Spells and Permanents)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If turning a face-down permanent face up causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If turning a face-down permanent face up causes a triggered ability of a permanent to trigger, that ability triggers an additional time.',
    'If turning a face-down permanent face up causes an activated ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
    'If turning a face-down creature face up causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If turning a face-down permanent face down causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-turned-face-up';
    const r = sequence(
      literal(
        'if turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger',
      ),
      literal(', that ability triggers an additional time.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(
        id,
        subject,
        [{ kind: 'doubleTriggers', causeTurnedFaceUp: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-drawn` (Krang, the All-Powerful): "If a player drawing a card causes a triggered ability of a permanent you control to trigger, that ability
 * triggers an additional time." (CR 603.2d, 121.1: the cause is any player drawing a card; the abilities that trigger on that draw trigger once more). The permanents are "a
 * permanent you control". Not read: "you" drawing, another kind of permanent, another number of times, a second sentence, drawing cards (plural).
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_DRAWN = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-drawn',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 121.1 (Drawing a Card)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a player drawing a card causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If a player drawing a card causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If a player drawing a card causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If a player drawing a card causes a triggered ability of a permanent to trigger, that ability triggers an additional time.',
    'If a player drawing a card causes an activated ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a player drawing a card causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
    'If you drawing a card causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a player drawing cards causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a player drawing a card causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-drawn';
    const r = sequence(
      literal(
        'if a player drawing a card causes a triggered ability of a permanent you control to trigger',
      ),
      literal(', that ability triggers an additional time.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(id, subject, [{ kind: 'doubleTriggers', causeDrawn: true }], pos, r.pos),
      pos: r.pos,
    };
  },
});

export const TURN_UP_DOUBLING_STATIC_RULES = [
  STATIC_TRIGGERS_ADDITIONAL_TIME_TURNED_FACE_UP,
  STATIC_TRIGGERS_ADDITIONAL_TIME_DRAWN,
].map(quietly);
