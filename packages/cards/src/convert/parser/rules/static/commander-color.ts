/**
 * "If ~ is your commander, choose a color before the game begins. ~ is the chosen color." (Clara Oswald, The Prismatic Piper, Faceless One; CR 604.3, 607.2p, 903.4b), the engine's
 * `chosenCommanderColor`.
 */
import { pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { staticOf } from './angels-words';

/**
 * `static.chosen-commander-color`: the two linked sentences of one paragraph (CR 607.2p), read together: the choice before the game begins and the characteristic-defining ability that reads
 * it. Not read: one sentence without the other, a choice made at another time, two colors, a color "in addition to" another, another subject in either sentence.
 */
export const STATIC_CHOSEN_COMMANDER_COLOR = defineRule<IrStatic>({
  id: 'static.chosen-commander-color',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 604.3 (Handling Static Abilities)',
    'CR 607.2p (Linked Abilities)',
    'CR 903.4b (Commander)',
  ],
  examples: [
    'If ~ is your commander, choose a color before the game begins. ~ is the chosen color.',
  ],
  rejects: [
    'If ~ is your commander, choose a color before the game begins. ~ is the chosen color',
    'If ~ is your commander, choose a color before the game begins.',
    '~ is the chosen color.',
    'If ~ is your commander, choose two colors before the game begins. ~ is the chosen colors.',
    'If ~ is your commander, choose a color as ~ enters. ~ is the chosen color.',
    'If ~ is your commander, choose a color before the game begins. ~ is the chosen color in addition to its other colors.',
    'If ~ is your commander, choose a color before the game begins. Creatures you control are the chosen color.',
    'If ~ isn’t your commander, choose a color before the game begins. ~ is the chosen color.',
    'Choose a color before the game begins. ~ is the chosen color.',
  ],
  parse: (ctx, pos) => {
    const self = quiet(family<IrNoun>('noun', { only: ['noun.self'] }));
    const r = sequence(
      pattern(/if /iu),
      self,
      pattern(/ is your commander, choose a color before the game begins\. /iu),
      self,
      pattern(/ is the chosen color\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        'static.chosen-commander-color',
        r.value[1],
        [{ kind: 'chosenCommanderColor' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const COMMANDER_COLOR_STATIC_RULES = [STATIC_CHOSEN_COMMANDER_COLOR].map(quietly);
