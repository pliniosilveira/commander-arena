/**
 * What the engine runs of Fuse (CR 702.102; rules text not checked in this repository): a split card of two instant or two sorcery halves, each with a spell text of its own that is not
 * modal and has no X, and with no ability but Fuse and no additional or alternative cost (the fused spell, `rules/fuse.ts`, is the two texts one after the other; costs, modes and an
 * X of both halves would have to be combined, which is not built). A line "Fuse" that the card does not carry as the keyword is text the engine did not read.
 */
import type { CardDefinition, CardFace } from '../cards/definition';
import type { AstIssue } from './validate-parts';

/** Whether the face's rules text has a line that starts with "Fuse". */
function hasFuseLine(face: CardFace): boolean {
  return face.oracleText.split('\n').some((line) => /^Fuse\b/i.test(line));
}

function isFuse(face: CardFace, index: number): boolean {
  const ability = face.abilities[index];
  return ability?.kind === 'keyword' && ability.keyword.kind === 'fuse';
}

function hasFuseKeyword(face: CardFace): boolean {
  return face.abilities.some((_, index) => isFuse(face, index));
}

/** The issues of a card with Fuse, or with a Fuse line, that the engine does not run. */
export function fuseSupportIssues(def: CardDefinition, out: AstIssue[]): void {
  const fused = def.faces.some((face) => hasFuseKeyword(face) || hasFuseLine(face));
  if (!fused) return;
  if (def.layout !== 'split' || def.faces.length !== 2) {
    out.push({
      path: 'layout',
      message: `fuse on layout ${def.layout} (it is on a split card of two halves, CR 702.102)`,
    });
    return;
  }
  // The real cards with Fuse have two instants or two sorceries; the timing of a fused spell of an instant and a sorcery half was not checked against the rules, so it is not run.
  const [left, right] = def.faces;
  if (left !== undefined && right !== undefined && left.types.join() !== right.types.join()) {
    out.push({
      path: 'faces[1].types',
      message: 'fuse is run for two halves of the same card type (CR 702.102, 709.4c)',
    });
  }
  def.faces.forEach((face, i) => {
    const path = `faces[${i}]`;
    if (hasFuseLine(face) !== hasFuseKeyword(face)) {
      out.push({
        path: `${path}.abilities`,
        message: 'layout split with a Fuse line that is not the keyword (CR 702.102)',
      });
    }
    if (!face.types.includes('instant') && !face.types.includes('sorcery')) {
      out.push({
        path: `${path}.types`,
        message: 'fuse is run for halves that are instants or sorceries only (CR 702.102)',
      });
    }
    face.abilities.forEach((_, index) => {
      if (!isFuse(face, index)) {
        out.push({
          path: `${path}.abilities[${index}]`,
          message: 'fuse is run for halves with no ability but Fuse (CR 702.102)',
        });
      }
    });
    const spell = face.spell;
    if (spell === null || spell.effect === undefined || spell.modes !== undefined) {
      out.push({
        path: `${path}.spell`,
        message: 'fuse is run for halves with a spell text that is not modal (CR 702.102, 700.2)',
      });
    } else if (spell.x === true || spell.xAtMost !== undefined) {
      out.push({
        path: `${path}.spell.x`,
        message: 'fuse is run for halves with no X (CR 702.102, 107.3)',
      });
    }
    if (
      (face.additionalCosts?.length ?? 0) > 0 ||
      (face.additionalCostChoice?.length ?? 0) > 0 ||
      (face.alternativeCosts?.length ?? 0) > 0
    ) {
      out.push({
        path: path,
        message:
          'fuse is run for halves with no additional or alternative cost (CR 702.102, 118.8, 118.9)',
      });
    }
  });
}
