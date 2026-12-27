/**
 * Checks of the layouts (CR 709 split, 712 double-faced, 715 adventure, 714 Saga), kept apart
 * from the per-node checks. `layoutStructureIssues` says whether the faces fit the layout, for any
 * card; `layoutSupportIssues` says what of a supported layout the engine does not run yet, for a card
 * marked `supported`. Every issue names the layout, so a player is told why the card is flagged.
 */
import type { CardDefinition, CardFace } from '../cards/definition';
import { isPermanentType } from '../characteristics';
import { isRoomDefinition } from '../rules/layouts';
import type { AstIssue } from './validate-parts';

const isSpellFace = (face: CardFace): boolean =>
  face.types.includes('instant') || face.types.includes('sorcery');

/** Whether the face's rules text starts a line with the keyword (Fuse, Aftermath). */
function hasKeywordLine(face: CardFace, keyword: string): boolean {
  return face.oracleText.split('\n').some((line) => new RegExp(`^${keyword}\\b`, 'i').test(line));
}

/** Whether the face carries the aftermath keyword (CR 702.127a). */
function hasAftermath(face: CardFace): boolean {
  return face.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'aftermath');
}

/** The chapter abilities of a face: the trigger's range and where the ability is. */
function chapterAbilities(
  face: CardFace,
): { from: number; to: number; only?: readonly number[]; index: number }[] {
  return face.abilities.flatMap((a, index) =>
    a.kind === 'triggered' && a.trigger.kind === 'chapter'
      ? [
          {
            from: a.trigger.from,
            to: a.trigger.to,
            ...(a.trigger.only === undefined ? {} : { only: a.trigger.only }),
            index,
          },
        ]
      : [],
  );
}

/**
 * Whether the face is a Saga the engine runs: the face of a `saga` card, or either face of a transforming double-faced card (Michiko's Reign of Truth; The Great Work, the back of
 * Urabrask; CR 714.1, 712.1, 712.8a). A permanent gets its first lore counter as it enters with a Saga face up (CR 714.3a).
 */
function isSagaFaceOf(def: CardDefinition, face: CardFace): boolean {
  if (!face.subtypes.includes('Saga')) return false;
  return def.layout === 'saga' || def.layout === 'transform';
}

/** CR 714.1: a Saga is an enchantment with the subtype Saga; only it has chapter abilities. */
function sagaStructureIssues(def: CardDefinition, out: AstIssue[]): void {
  def.faces.forEach((face, i) => {
    const isSagaFace = isSagaFaceOf(def, face);
    if (def.layout === 'saga' && i === 0 && !isSagaFace) {
      out.push({
        path: `faces[${i}].subtypes`,
        message: 'layout saga needs a face with the subtype Saga (CR 714.1)',
      });
    }
    if (isSagaFace && !face.types.includes('enchantment')) {
      out.push({
        path: `faces[${i}].types`,
        message: 'a Saga is an enchantment (CR 714.1)',
      });
    }
    if (!isSagaFace) {
      for (const { index } of chapterAbilities(face)) {
        out.push({
          path: `faces[${i}].abilities[${index}].trigger`,
          message:
            'only a Saga (layout saga, or a face of a transform card, subtype Saga) has chapter abilities (CR 714.2)',
        });
      }
    }
  });
}

/**
 * What the engine needs of a supported Saga (CR 714.2): the face states its final chapter number,
 * which is the greatest chapter number of its chapter abilities (CR 714.2d), and every chapter from
 * I up to it has exactly one chapter ability, since a card that skipped a chapter or gave one two
 * abilities is not a Saga the engine can run honestly (CR 714.2b, 714.2c).
 */
function sagaSupportIssues(def: CardDefinition, out: AstIssue[]): void {
  if (def.layout !== 'saga' && def.layout !== 'transform') return;
  def.faces.forEach((face, i) => {
    if (!isSagaFaceOf(def, face)) return;
    const path = `faces[${i}]`;
    const chapters = chapterAbilities(face);
    const final = face.finalChapter;
    if (final === undefined || !Number.isSafeInteger(final) || final < 1) {
      out.push({
        path: `${path}.finalChapter`,
        message: 'a Saga needs its final chapter number, a positive integer (CR 714.2d)',
      });
      return;
    }
    const covered = new Map<number, number>();
    for (const { from, to, only, index } of chapters) {
      for (let n = from; n <= to; n += 1) {
        if (only !== undefined && !only.includes(n)) continue;
        if (covered.has(n)) {
          out.push({
            path: `${path}.abilities[${index}].trigger`,
            message: `chapter ${n} has more than one chapter ability`,
          });
        }
        covered.set(n, index);
      }
    }
    for (let n = 1; n <= final; n += 1) {
      if (!covered.has(n)) {
        out.push({
          path: `${path}.abilities`,
          message: `chapter ${n} has no chapter ability, but the final chapter is ${final} (CR 714.2d)`,
        });
      }
    }
    const greatest = Math.max(0, ...chapters.map((c) => c.to));
    if (greatest > final) {
      out.push({
        path: `${path}.finalChapter`,
        message: `finalChapter is ${final} but a chapter ability reaches chapter ${greatest} (CR 714.2d)`,
      });
    }
  });
}

/**
 * CR 716.1, 716.2 (D-235): a Class is an enchantment with the subtype Class, one face; only it has class level bars (the `level` abilities and the effect `gainLevel`), and its
 * bars go 2, 3, ... each with the level bar that gains it before the abilities it adds.
 */
function classStructureIssues(def: CardDefinition, out: AstIssue[]): void {
  def.faces.forEach((face, i) => {
    const isClass = def.layout === 'class';
    if (isClass && i === 0 && !face.subtypes.includes('Class')) {
      out.push({
        path: `faces[${i}].subtypes`,
        message: 'layout class needs a face with the subtype Class (CR 716.1)',
      });
    }
    if (isClass && i === 0 && !face.types.includes('enchantment')) {
      out.push({ path: `faces[${i}].types`, message: 'a Class is an enchantment (CR 716.1)' });
    }
    const hasLevels = face.abilities.some(
      (a) => a.kind === 'level' || (a.kind === 'activated' && a.effect.kind === 'gainLevel'),
    );
    if (hasLevels && !isClass) {
      out.push({
        path: `faces[${i}].abilities`,
        message: 'only a Class (layout class) has class level bars (CR 716.2)',
      });
    }
    // The bars: each activated `gainLevel` for level N comes after the one for N-1 and before the `level` ability of N.
    let expected = 2;
    for (const [index, a] of face.abilities.entries()) {
      if (a.kind === 'activated' && a.effect.kind === 'gainLevel') {
        if (a.effect.level !== expected) {
          out.push({
            path: `faces[${i}].abilities[${index}].effect.level`,
            message: `the class level bars go in order: level ${expected} comes next (CR 716.2)`,
          });
        }
        expected = a.effect.level + 1;
      } else if (a.kind === 'level' && a.level !== expected - 1) {
        out.push({
          path: `faces[${i}].abilities[${index}].level`,
          message: `the abilities of a class level bar follow the bar of their level (CR 716.2a)`,
        });
      }
    }
  });
}

/**
 * CR 719.1-719.3 (Case): a Case is an enchantment with the subtype Case, one face; only it has "Solved" abilities (the `solved` abilities), and the effect `solve` and the condition
 * `thisSolved` are only its own.
 */
function caseStructureIssues(def: CardDefinition, out: AstIssue[]): void {
  def.faces.forEach((face, i) => {
    const isCase = def.layout === 'case';
    if (isCase && i === 0 && !face.subtypes.includes('Case')) {
      out.push({
        path: `faces[${i}].subtypes`,
        message: 'layout case needs a face with the subtype Case (CR 719.1)',
      });
    }
    if (isCase && i === 0 && !face.types.includes('enchantment')) {
      out.push({ path: `faces[${i}].types`, message: 'a Case is an enchantment (CR 719.1)' });
    }
    const text = JSON.stringify(face.abilities);
    if (
      !isCase &&
      (face.abilities.some((a) => a.kind === 'solved') ||
        text.includes('"kind":"solve"') ||
        text.includes('"kind":"thisSolved"'))
    ) {
      out.push({
        path: `faces[${i}].abilities`,
        message: 'only a Case (layout case) can be solved (CR 719.3)',
      });
    }
  });
}

/**
 * CR 711.1, 711.2, 702.87b (Leveler): a leveler card is a creature, one face, with its level up ability and its level symbols (the `levelBand` abilities); only it has level symbols. The
 * symbols go in order (CR 711.2: the first number of a symbol is above the last of the one before), and the card has the power and toughness of its uppermost box (CR 711.5) as its own.
 */
function levelerStructureIssues(def: CardDefinition, out: AstIssue[]): void {
  def.faces.forEach((face, i) => {
    const isLeveler = def.layout === 'leveler';
    const bands = face.abilities.flatMap((a, index) =>
      a.kind === 'levelBand' ? [{ a, index }] : [],
    );
    if (!isLeveler && bands.length > 0) {
      out.push({
        path: `faces[${i}].abilities`,
        message: 'only a leveler card (layout leveler) has level symbols (CR 711.2)',
      });
    }
    if (!isLeveler || i !== 0) return;
    if (!face.types.includes('creature')) {
      out.push({ path: `faces[${i}].types`, message: 'a leveler card is a creature (CR 711.1)' });
    }
    if (!face.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'levelUp')) {
      out.push({
        path: `faces[${i}].abilities`,
        message: 'layout leveler needs a level up ability (CR 702.87b)',
      });
    }
    let last = 0;
    for (const { a, index } of bands) {
      if (a.kind !== 'levelBand') continue;
      if (a.min <= last) {
        out.push({
          path: `faces[${i}].abilities[${index}].min`,
          message: 'the level symbols of a leveler go in order and do not overlap (CR 711.2)',
        });
      }
      last = a.max ?? Number.POSITIVE_INFINITY;
    }
  });
}

/** The meld effects among the effects a face's abilities have, anywhere in them (the effect nodes are the only ones of the kind `meld`). */
function meldEffectCount(face: CardFace): number {
  return JSON.stringify(face.abilities).split('"kind":"meld"').length - 1;
}

/**
 * CR 701.42, 712.4, 712.8g (D-277, D-278): a meld card has its front face and the combined back face of its pair (both permanent faces, the back one with no mana cost: the
 * mana value of a melded permanent is calculated from the two front faces, CR 202.3c), names its counterpart, and only a card of that layout names one. The meld
 * ability is the whole effect of a triggered ability of the front face and names the counterpart and the combined face the card has (CR 712.4a).
 */
function meldStructureIssues(def: CardDefinition, out: AstIssue[]): void {
  if (def.layout !== 'meld') {
    if (def.meld !== undefined) {
      out.push({ path: 'meld', message: 'only a card of layout meld has a meld counterpart' });
    }
    def.faces.forEach((face, i) => {
      if (meldEffectCount(face) > 0) {
        out.push({
          path: `faces[${i}].abilities`,
          message: 'only a meld card has a meld ability (CR 712.4a)',
        });
      }
    });
    return;
  }
  const partner = def.meld?.partner;
  if (typeof partner !== 'string' || partner === '' || partner === def.name) {
    out.push({
      path: 'meld.partner',
      message: 'layout meld needs the name of the other card of its meld pair',
    });
  }
  const [front, back] = def.faces;
  if (front !== undefined && !front.types.some((t) => isPermanentType(t))) {
    out.push({ path: 'faces[0].types', message: 'a meld card is a permanent card' });
  }
  if (back !== undefined) {
    if (!back.types.some((t) => isPermanentType(t))) {
      out.push({
        path: 'faces[1].types',
        message: 'the combined face of a meld pair is a permanent (CR 712.8g)',
      });
    }
    if (back.manaCost !== null) {
      out.push({
        path: 'faces[1].manaCost',
        message:
          'the combined face of a meld pair has no mana cost: its mana value comes from the two front faces (CR 202.3c)',
      });
    }
    if (back.name === def.name || back.name === partner) {
      out.push({
        path: 'faces[1].name',
        message: 'the combined face of a meld pair has a name of its own (CR 712.8)',
      });
    }
    if (meldEffectCount(back) > 0) {
      out.push({
        path: 'faces[1].abilities',
        message:
          'the combined face of a meld pair does not meld (CR 712.4a: the front half has the ability)',
      });
    }
  }
  if (front === undefined) return;
  // The meld ability: the whole effect of a triggered ability of the front face, naming this card's counterpart and combined face.
  const abilities = front.abilities.flatMap((a, index) =>
    a.kind === 'triggered' && a.effect.kind === 'meld' ? [{ a, index }] : [],
  );
  if (meldEffectCount(front) !== abilities.length) {
    out.push({
      path: 'faces[0].abilities',
      message:
        'a meld effect is the whole effect of a triggered ability of a meld card (CR 701.42a, 712.4a)',
    });
  }
  for (const { a, index } of abilities) {
    if (a.effect.kind !== 'meld') continue;
    if (a.effect.partner !== partner || a.effect.result !== back?.name) {
      out.push({
        path: `faces[0].abilities[${index}].effect`,
        message:
          "the meld ability must name this card's counterpart and the combined face its pair becomes (CR 712.5)",
      });
    }
    if (a.interveningIf?.kind !== 'ownsAndControlsNamed' || a.interveningIf.name !== partner) {
      out.push({
        path: `faces[0].abilities[${index}].interveningIf`,
        message:
          'the meld ability is an intervening "if you both own and control this creature and a creature named" its counterpart (CR 603.4, 701.42a)',
      });
    }
  }
}

/** Whether the trigger of a triggered ability is "When you unlock this door" (CR 709.5h). */
function unlocksDoor(face: CardFace): { index: number }[] {
  return face.abilities.flatMap((a, index) =>
    a.kind === 'triggered' && a.trigger.kind === 'doorUnlocked' ? [{ index }] : [],
  );
}

/**
 * CR 709.5, 709.5a, 709.5h: a split card whose halves are permanents has a shared type line (the two halves have the same card types and subtypes, a Room); its halves are
 * both permanents or neither; and only a Room has the abilities of "unlocking this door".
 */
function roomStructureIssues(def: CardDefinition, out: AstIssue[]): void {
  const isRoom = isRoomDefinition(def);
  if (def.layout === 'split') {
    const permanents = def.faces.filter((face) => face.types.some((t) => isPermanentType(t)));
    if (permanents.length > 0 && !isRoom) {
      out.push({
        path: 'faces',
        message:
          'a split card is a Room (both halves permanents) or has no permanent half (CR 709.5)',
      });
    }
    const [left, right] = def.faces;
    if (
      isRoom &&
      left !== undefined &&
      right !== undefined &&
      (left.types.join() !== right.types.join() || left.subtypes.join() !== right.subtypes.join())
    ) {
      out.push({
        path: 'faces[1].types',
        message: 'the halves of a Room share one type line (CR 709.5a)',
      });
    }
  }
  def.faces.forEach((face, i) => {
    if (isRoom) return;
    for (const { index } of unlocksDoor(face)) {
      out.push({
        path: `faces[${i}].abilities[${index}].trigger`,
        message: 'only a Room (a split card with permanent halves) has doors to unlock (CR 709.5h)',
      });
    }
  });
}

/** Structural rules of a layout that depend on what the faces are. */
/**
 * CR 702.145a, 702.145b, 702.145e: Daybound is found on the front face and Nightbound on the back face of a double-faced card that transforms. On any other
 * face the keyword would be accepted and its transformation never happen, so the card is refused.
 */
function dayNightStructureIssues(def: CardDefinition, out: AstIssue[]): void {
  for (const [i, face] of def.faces.entries()) {
    for (const [index, a] of face.abilities.entries()) {
      if (a?.kind !== 'keyword') continue;
      const kind = a.keyword?.kind;
      if (kind !== 'daybound' && kind !== 'nightbound') continue;
      const wanted = kind === 'daybound' ? 0 : 1;
      if (def.layout !== 'transform' || def.faces.length !== 2 || i !== wanted) {
        out.push({
          path: `faces[${i}].abilities[${index}]`,
          message: `${kind === 'daybound' ? 'Daybound' : 'Nightbound'} is found on the ${wanted === 0 ? 'front' : 'back'} face of a transforming double-faced card (CR 702.145a)`,
        });
      }
    }
  }
}

/**
 * CR 710.1, 710.1a, 710.1b, 710.1c: a flip card has the top half, which is the card, and a bottom half whose alternative characteristics a flipped permanent has. The card is cast as its top
 * half, so a bottom half has no mana cost (its color and mana cost are the top half's) and no spell or cost to cast it; both halves are permanents, or the card could not flip.
 */
function flipStructureIssues(def: CardDefinition, out: AstIssue[]): void {
  if (def.layout !== 'flip') return;
  def.faces.forEach((face, i) => {
    if (!face.types.some((t) => isPermanentType(t))) {
      out.push({
        path: `faces[${i}].types`,
        message: 'both halves of a flip card are permanents (CR 710.1)',
      });
    }
    if (i === 0) return;
    if (face.manaCost !== null) {
      out.push({
        path: `faces[${i}].manaCost`,
        message:
          "the bottom half of a flip card has no mana cost: its mana cost is the top half's (CR 710.1c)",
      });
    }
    if (
      face.spell !== null ||
      (face.alternativeCosts?.length ?? 0) > 0 ||
      (face.additionalCosts?.length ?? 0) > 0 ||
      (face.additionalCostChoice?.length ?? 0) > 0
    ) {
      out.push({
        path: `faces[${i}]`,
        message:
          'the bottom half of a flip card is never cast: it has no spell text and no costs to cast it (CR 710.1b)',
      });
    }
  });
}

export function layoutStructureIssues(def: CardDefinition): AstIssue[] {
  const out: AstIssue[] = [];
  flipStructureIssues(def, out);
  sagaStructureIssues(def, out);
  meldStructureIssues(def, out);
  classStructureIssues(def, out);
  caseStructureIssues(def, out);
  levelerStructureIssues(def, out);
  roomStructureIssues(def, out);
  dayNightStructureIssues(def, out);
  // CR 715.2: the Adventure is an instant or sorcery card face; it resolves to exile, never onto
  // the battlefield (CR 715.3d).
  if (def.layout === 'adventure') {
    const adventure = def.faces[1];
    if (adventure !== undefined && !isSpellFace(adventure)) {
      out.push({
        path: 'faces[1].types',
        message: 'layout adventure needs faces[1] to be an instant or sorcery (CR 715.2)',
      });
    }
  }
  // CR 722.2 (D-214): the prepare spell is an instant or sorcery face, and "enters prepared" stands on the card face of a card that has one.
  if (def.layout === 'prepare') {
    const spell = def.faces[1];
    if (def.faces.length !== 2 || spell === undefined || !isSpellFace(spell)) {
      out.push({
        path: 'faces[1].types',
        message:
          'layout prepare needs faces[1] to be an instant or sorcery, its prepare spell (CR 722.2)',
      });
    }
    if (def.faces[0] !== undefined && !def.faces[0].types.includes('creature')) {
      out.push({
        path: 'faces[0].types',
        message: 'a preparation card is a creature in this engine (CR 722)',
      });
    }
  }
  for (const [i, face] of def.faces.entries()) {
    if (
      face.abilities.some(
        (a) => a.kind === 'replacement' && a.replacement.kind === 'entersPrepared',
      ) &&
      (def.layout !== 'prepare' || i !== 0)
    ) {
      out.push({
        path: `faces[${i}].abilities`,
        message:
          '"enters prepared" is an ability of the first face of a card of the layout prepare (CR 722.3a)',
      });
    }
    // CR 701.27, 712.18 (Ludevic, Necrogenius): "As this creature transforms into ..." is an ability of the back face of a transforming double-faced card.
    if (
      face.abilities.some(
        (a) =>
          a.kind === 'replacement' &&
          (a.replacement.kind === 'asTransforms' || a.replacement.kind === 'asTransformsEmblem'),
      ) &&
      (def.layout !== 'transform' || i !== 1)
    ) {
      out.push({
        path: `faces[${i}].abilities`,
        message:
          '"as this transforms into ..." is an ability of the back face of a card of the layout transform (CR 701.27)',
      });
    }
  }
  return out;
}

/** Whether the face carries the fuse keyword (CR 702.102a). */
function hasFuseKeyword(face: CardFace): boolean {
  return face.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'fuse');
}

/**
 * CR 702.102a (Fuse): a split card with Fuse is cast as both halves at once, which the engine runs for halves that are instants or sorceries with plain spell text: no modes, X, additional or
 * alternative costs, and no keyword but fuse (the combined spell would have to join those, `fusedFace` in `rules/layouts.ts`). A Fuse line that is not the keyword is text the engine
 * did not read.
 */
function fuseSupportIssues(def: CardDefinition, out: AstIssue[]): void {
  def.faces.forEach((face, i) => {
    if (hasKeywordLine(face, 'Fuse') && !hasFuseKeyword(face)) {
      out.push({
        path: `faces[${i}].abilities`,
        message: 'layout split with a Fuse line that is not the keyword (CR 702.102)',
      });
    }
  });
  if (!def.faces.some(hasFuseKeyword)) return;
  def.faces.forEach((face, i) => {
    const path = `faces[${i}]`;
    const spell = face.spell;
    if (!isSpellFace(face)) {
      out.push({
        path: `${path}.types`,
        message: 'Fuse (CR 702.102) is run for halves that are instants or sorceries only',
      });
    }
    if (
      spell?.modes !== undefined ||
      spell?.chooseModes !== undefined ||
      spell?.x === true ||
      spell?.xAtMost !== undefined ||
      (face.additionalCosts?.length ?? 0) > 0 ||
      (face.additionalCostChoice?.length ?? 0) > 0 ||
      (face.alternativeCosts?.length ?? 0) > 0 ||
      face.abilities.some((a) => !(a.kind === 'keyword' && a.keyword.kind === 'fuse'))
    ) {
      out.push({
        path,
        message:
          'a half cast fused with modes, X, an additional or alternative cost or an ability besides Fuse is not implemented by the engine yet (CR 702.102)',
      });
    }
  });
}

/** What the engine does not run of the layouts it supports. */
export function layoutSupportIssues(def: CardDefinition): AstIssue[] {
  const out: AstIssue[] = [];
  sagaSupportIssues(def, out);
  if (def.layout === 'split') {
    fuseSupportIssues(def, out);
    // CR 702.127a (Aftermath) is run when its keyword is on the half; a line of that name that the
    // card does not carry as the keyword is text the engine did not read.
    def.faces.forEach((face, i) => {
      if (hasKeywordLine(face, 'Aftermath') && !hasAftermath(face)) {
        out.push({
          path: `faces[${i}].abilities`,
          message: 'layout split with an Aftermath line that is not the keyword (CR 702.127)',
        });
      }
    });
  }
  if (def.layout === 'meld') {
    // CR 712.14c (D-278): the two cards enter as one permanent as the ability resolves, which does not stop to ask a question; a combined face with a
    // replacement effect (it may ask, CR 614.12) or riot or devour (CR 702.136a, 702.82a) is not run.
    def.faces.forEach((face, i) => {
      if (i === 0) return;
      face.abilities.forEach((a, index) => {
        if (
          a.kind === 'replacement' ||
          (a.kind === 'keyword' &&
            (a.keyword.kind === 'riot' ||
              a.keyword.kind === 'unleash' ||
              a.keyword.kind === 'devour'))
        ) {
          out.push({
            path: `faces[${i}].abilities[${index}]`,
            message:
              'layout meld with a replacement effect, riot, unleash or devour on the combined face is not implemented by the engine yet',
          });
        }
      });
    });
  }
  if (def.layout === 'transform') {
    // CR 310.4b: a battle gets its defense counters as it enters, not as it transforms. A planeswalker back face is run: it gets its loyalty as it transforms
    // (CR 306.5b, 712.18; `turnedOverPatch` in `rules/layouts.ts`) or enters transformed (CR 712.14a).
    def.faces.forEach((face, i) => {
      if (i > 0 && face.types.includes('battle')) {
        out.push({
          path: `faces[${i}].types`,
          message: 'layout transform with a battle back face is not implemented by the engine yet',
        });
      }
    });
  }
  // The flashback cost is read from the front face of a card that is not split (rules/legality.ts).
  def.faces.forEach((face, i) => {
    const flashback = face.abilities.some(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'flashback',
    );
    if (flashback && (i > 0 || def.layout === 'split')) {
      out.push({
        path: `faces[${i}].abilities`,
        message: `flashback on this face of layout ${def.layout} is not implemented by the engine yet`,
      });
    }
    // CR 702.102a: fuse is printed on a split card.
    if (hasFuseKeyword(face) && def.layout !== 'split') {
      out.push({
        path: `faces[${i}].abilities`,
        message: `fuse on layout ${def.layout} (it is on a split card, CR 702.102a)`,
      });
    }
    // CR 702.127a: aftermath is a half of a split card.
    if (hasAftermath(face) && def.layout !== 'split') {
      out.push({
        path: `faces[${i}].abilities`,
        message: `aftermath on layout ${def.layout} (it is a half of a split card, CR 702.127a)`,
      });
    }
    // CR 702.146a (Disturb; the rules text was not available to check the number): the disturb cost is printed on the front face of a transforming card, and the back face is the permanent it
    // is cast as, so it is not an instant, a sorcery or a land.
    if (face.alternativeCosts?.some((a) => a?.kind === 'disturb') === true) {
      const back = def.faces[1];
      if (i > 0 || def.layout !== 'transform') {
        out.push({
          path: `faces[${i}].alternativeCosts`,
          message: `disturb on this face of layout ${def.layout} (it is on the front face of a transforming card, CR 702.146a)`,
        });
      } else if (
        back === undefined ||
        back.types.some((t) => t === 'instant' || t === 'sorcery' || t === 'land')
      ) {
        out.push({
          path: 'faces[1].types',
          message:
            'the back face of a disturb card is a permanent spell, not an instant, a sorcery or a land (CR 702.146a)',
        });
      }
    }
    // D-667 (CR 702.81a): retrace is read from the front face of a card that is not split, as the flashback cost is.
    const retrace = face.abilities.some(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'retrace',
    );
    if (retrace && (i > 0 || def.layout === 'split')) {
      out.push({
        path: `faces[${i}].abilities`,
        message: `retrace on this face of layout ${def.layout} is not implemented by the engine yet`,
      });
    }
    // CR 702.133a: jump-start is read from the front face of a card that is not split, like retrace.
    const jumpStart = face.abilities.some(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'jumpStart',
    );
    if (jumpStart && (i > 0 || def.layout === 'split')) {
      out.push({
        path: `faces[${i}].abilities`,
        message: `jump-start on this face of layout ${def.layout} is not implemented by the engine yet`,
      });
    }
  });
  return out;
}
