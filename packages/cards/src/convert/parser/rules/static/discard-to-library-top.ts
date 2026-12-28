/**
 * Static ability rule of Library of Leng: "If an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard." (CR 614.1a,
 * 616.1, 701.9). The engine's static `discardToLibraryTop`.
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const ID = 'static.discard-to-library-top';

/**
 * `static.discard-to-library-top`: the whole sentence, word for word (CR 614.1a, 701.9). Not read: another player, a discard an opponent causes, a discard of any cause (a cost too),
 * a replacement that is not optional, another destination (the bottom, exile) and a missing period.
 */
export const STATIC_DISCARD_TO_LIBRARY_TOP = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
    'CR 701.9 (Discard)',
  ],
  examples: [
    'If an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard.',
    'if an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard.',
  ],
  rejects: [
    'If an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard',
    'If an effect causes an opponent to discard a card, discard it, but you may put it on top of your library instead of into your graveyard.',
    'If you would discard a card, discard it, but you may put it on top of your library instead of into your graveyard.',
    'If an effect causes you to discard a card, discard it, but put it on top of your library instead of into your graveyard.',
    'If an effect causes you to discard a card, discard it, but you may put it on the bottom of your library instead of into your graveyard.',
    'If an effect causes you to discard a card, discard it, but you may exile it instead of putting it into your graveyard.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /if an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: staticOf(
        ID,
        subjectNoun('self', '~', span, ID),
        [{ kind: 'discardToLibraryTop' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const DISCARD_TO_LIBRARY_TOP_STATIC_RULES = [STATIC_DISCARD_TO_LIBRARY_TOP];
