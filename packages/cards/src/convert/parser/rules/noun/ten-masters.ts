/**
 * Noun rules of the Masters of Evil deck (issues 1282-1290), group "masters".
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY } from './phrases';

const FACE_UP_ID = 'noun.target-face-up-card-they-own-in-exile';

/**
 * `noun.target-face-up-card-they-own-in-exile`: "target face-up card they own in exile" (Time Reaper; CR 406.3, 108.3, 115.1): one card in exile that is not face down, owned by the
 * player the text named before ("they"). The player is an anaphor the binding pass resolves; in a trigger about a player it is the player of the event (the engine's
 * `controller: 'triggerPlayer'`, a card in exile being controlled by its owner, CR 108.4a). Not read: a face-down card, a card type, another owner, the plural, "up to".
 */
export const NOUN_TARGET_FACE_UP_CARD_THEY_OWN_IN_EXILE = defineRule<IrNoun>({
  id: FACE_UP_ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 406.3 (Exile)', 'CR 108.3 (Cards)', 'CR 115.1 (Targets)'],
  examples: ['target face-up card they own in exile'],
  rejects: [
    'target card they own in exile',
    'target face-down card they own in exile',
    'target face-up card you own in exile',
    'target face-up cards they own in exile',
    'target face-up creature card they own in exile',
    'up to one target face-up card they own in exile',
    'target face-up card in exile',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`target face-up card they own in exile${BOUNDARY}`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const start = pos + 'target face-up card '.length;
    const they: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'they' },
      upTo: false,
      plural: false,
      other: false,
      span: { start, end: start + 'they'.length },
      rule: FACE_UP_ID,
    };
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: {
          zone: 'exile',
          card: true,
          facing: 'up',
          controller: { noun: they },
          raw: ctx.text.slice(pos, r.pos),
        },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: r.pos },
        rule: FACE_UP_ID,
      },
      pos: r.pos,
    };
  },
});

export const TEN_MASTERS_NOUN_RULES = [NOUN_TARGET_FACE_UP_CARD_THEY_OWN_IN_EXILE];
