/**
 * "As ~ transforms into ..., it becomes a copy of a creature card exiled with it" (Ludevic, Necrogenius; CR 607.2a, 701.27): the back face reads the cards the front face exiled
 * with its linked ability, so the two faces are linked. The front face must have exactly one activated ability whose cost exiles cards from the graveyard; its cost is then marked
 * `linked` (the engine remembers what it exiled). A back face that reads the link with no such single exiler on the front face is refused with a reason, never guessed.
 */
import type { Ability, CardFace } from '@commander-arena/engine';

const readsLink = (a: Ability): boolean =>
  a.kind === 'replacement' && a.replacement.kind === 'asTransforms';

const exilesFromGraveyard = (a: Ability): boolean =>
  a.kind === 'activated' && a.cost.some((c) => c.kind === 'exileFromGraveyard');

/** The faces with the exile cost of the front face linked, and the reasons the link could not be made. */
export function linkTransformExile(faces: readonly CardFace[]): {
  faces: CardFace[];
  reasons: string[];
} {
  const [front, back] = faces;
  if (front === undefined || back === undefined || !back.abilities.some(readsLink)) {
    return { faces: [...faces], reasons: [] };
  }
  const exilers = front.abilities.filter(exilesFromGraveyard);
  if (exilers.length !== 1) {
    return {
      faces: [...faces],
      reasons: [
        `face 1: the cards "exiled with it" are linked to one ability of the front face that exiles cards from the graveyard as a cost, and the front face has ${exilers.length}`,
      ],
    };
  }
  const linked: CardFace = {
    ...front,
    abilities: front.abilities.map((a) =>
      a.kind === 'activated' && exilesFromGraveyard(a)
        ? {
            ...a,
            cost: a.cost.map((c) =>
              c.kind === 'exileFromGraveyard' ? { ...c, linked: true as const } : c,
            ),
          }
        : a,
    ),
  };
  return { faces: [linked, ...faces.slice(1)], reasons: [] };
}
