/**
 * The permanent a cast returns to its owner's hand as part of an alternative cost (CR 118.9, 118.3, 601.2h), by the alternative: the unblocked attacker of a sneak cost (`sneak.ts`), the
 * tapped creature of web-slinging (CR 702.188a) and the permanent the card names ("return an Island you control to its owner's hand rather than pay this spell's mana cost", Daze).
 * `cast-additional.ts` asks for it and pays it; `legality.ts` offers the cast only with one to return.
 */
import type { CastAlternativeKind } from '../ast/features';
import type { ObjectFilter } from '../ast/types';
import type { CardFace } from '../cards/definition';
import { alternativeOf } from './alt-costs';
import { SNEAK_RETURN_FILTER } from './sneak';

/** CR 702.188a: "returning a tapped creature you control to its owner's hand". */
const WEB_SLINGING_RETURN_FILTER: ObjectFilter = { types: ['creature'], tapped: true };

/** The filter of the permanent the alternative returns, or null when it returns none. */
export function returnFilterOfAlternative(
  face: CardFace | null,
  alternative: CastAlternativeKind | undefined,
): ObjectFilter | null {
  if (alternative === 'sneak') return SNEAK_RETURN_FILTER;
  if (alternative === 'webSlinging') return WEB_SLINGING_RETURN_FILTER;
  if (alternative === 'returnPermanents') {
    return alternativeOf(face, 'returnPermanents')?.filter ?? null;
  }
  return null;
}
