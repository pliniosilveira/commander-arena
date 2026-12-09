/**
 * The unit of "other permanents enter tapped" and "other permanents enter untapped" (Archelos, Lagoon Mystic; CR 614.1c, 614.12, 611.3a): what `static.conditional-prefix` reads after
 * its condition ("As long as ~ is tapped, other permanents enter tapped."). A replacement effect of the permanent for every other permanent that enters, whoever controls it.
 */
import { choice, literal, map, type Parser, quiet, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { family } from '../registry';
import type { StaticUnit } from './grants';

/** The group the words name: "other permanents" with no controller and no kind (the engine's filter then says only "other"). */
const SUBJECT = quiet(family<IrNoun>('noun', { only: ['noun.other-permanents'] }));

export const OTHER_PERMANENTS_ENTER_UNIT: Parser<StaticUnit> = map(
  sequence(
    SUBJECT,
    choice(
      map(literal(' enter tapped'), () => 'groupEntersTapped' as const),
      map(literal(' enter untapped'), () => 'groupEntersUntapped' as const),
    ),
  ),
  ([noun, kind]): StaticUnit => ({ noun, effects: [{ kind }] }),
);
