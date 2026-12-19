// What validateCard says about the multi-face layouts (SPEC 17.2 A7, D-007): the face count of each
// layout (CR 709, 712, 715), the Adventure being an instant or sorcery (CR 715.2), and the layouts
// and features of them the engine does not run, each refused with a reason that names the layout:
// a Fuse line that is not read, or Fuse on a half that is not plain (CR 702.102), an Aftermath line not read as the keyword (CR 702.127), the permanent split cards of CR 709.5 (Rooms), a
// transforming card with a battle back face (a planeswalker back face is run), flashback away from the front face,
// and the layouts flip and meld. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import {
  type CardDefinition,
  type CardFace,
  type CardLayout,
  SUPPORTED_FEATURES,
  syntheticCard,
  validateCard,
  validateCardStructure,
} from '../src/index';

const SPLIT = syntheticCard('SYNTHETIC Singe // Mend');
const AFTERMATH = syntheticCard('SYNTHETIC Rite // Toll');
const FUSE = syntheticCard('SYNTHETIC Flare // Rust');
const ADVENTURE = syntheticCard('SYNTHETIC Brawler Bear // Chop');
const MODAL = syntheticCard('SYNTHETIC Ridge Drake // Ridge Pass');
const TRANSFORM = syntheticCard('SYNTHETIC Moon Cub // Moon Beast');

const messages = (def: CardDefinition): string[] => validateCard(def).map((i) => i.message);
const withFace = (
  def: CardDefinition,
  index: number,
  patch: Partial<CardFace>,
): CardDefinition => ({
  ...def,
  faces: def.faces.map((f, i) => (i === index ? { ...f, ...patch } : f)),
});
const asLayout = (def: CardDefinition, layout: string): CardDefinition => ({
  ...def,
  layout: layout as CardLayout,
});

describe('the supported layouts', () => {
  test('each layout the registry lists has a card that validates clean', () => {
    expect(SUPPORTED_FEATURES.layouts).toEqual([
      'normal',
      'split',
      'adventure',
      'modal_dfc',
      'transform',
      'saga',
      // D-235: a Class (CR 716).
      'class',
      // CR 719 (Case); validated in scenario-xx-case-solved.test.ts.
      'case',
      // D-214: a preparation card (CR 722).
      'prepare',
      // D-277: a meld card (CR 701.42, 712.4).
      'meld',
      // CR 710: a flip card; validated in scenario-xx-flip.test.ts.
      'flip',
      // CR 711: a leveler card; validated in scenario-xx-leveler.test.ts.
      'leveler',
    ]);
    for (const def of [
      SPLIT,
      ADVENTURE,
      MODAL,
      TRANSFORM,
      syntheticCard('SYNTHETIC Rite of Three'),
      syntheticCard('SYNTHETIC Prepared Scout // Scout Tidings'),
      syntheticCard('SYNTHETIC Dusk Squire'),
      syntheticCard('SYNTHETIC Dawn Squire'),
    ]) {
      expect(validateCard(def), def.name).toEqual([]);
    }
    expect(validateCard(syntheticCard('SYNTHETIC Turn Over'))).toEqual([]);
  });

  test('a preparation card: an instant or sorcery prepare spell, "enters prepared" only on its first face (CR 722, D-214)', () => {
    const scout = syntheticCard('SYNTHETIC Prepared Scout // Scout Tidings');
    expect(validateCardStructure(scout)).toEqual([]);
    const creatureSpell = withFace(scout, 1, { types: ['creature'] });
    expect(validateCardStructure(creatureSpell).map((i) => i.path)).toContain('faces[1].types');
    // Not a card of the layout: "enters prepared" has no prepare spell to prepare.
    const normal = { ...scout, layout: 'transform' as const };
    expect(
      validateCardStructure(normal)
        .map((i) => i.message)
        .join(),
    ).toContain('enters prepared');
  });

  test('the face count of each layout', () => {
    // `normal` and `saga` have one face; the other four layouts have two.
    for (const def of [SPLIT, ADVENTURE, MODAL, TRANSFORM]) {
      const one = { ...def, faces: def.faces.slice(0, 1) };
      const issue = validateCardStructure(one).find((i) => i.path === 'faces');
      expect(issue?.message, def.name).toBe(`layout ${def.layout} needs 2 face(s), found 1`);
    }
    const normal = syntheticCard('SYNTHETIC Turn Over');
    const two = { ...normal, faces: [...normal.faces, ...SPLIT.faces.slice(0, 1)] };
    expect(validateCardStructure(two).map((i) => i.message)).toContain(
      'layout normal needs 1 face(s), found 2',
    );
    const three = { ...SPLIT, faces: [...SPLIT.faces, ...SPLIT.faces.slice(0, 1)] };
    expect(validateCardStructure(three).map((i) => i.message)).toContain(
      'layout split needs 2 face(s), found 3',
    );
  });

  test('the Adventure is an instant or sorcery (CR 715.2)', () => {
    const permanentAdventure = withFace(ADVENTURE, 1, { types: ['creature'], spell: null });
    const issues = validateCardStructure(permanentAdventure);
    expect(issues.map((i) => i.message)).toContain(
      'layout adventure needs faces[1] to be an instant or sorcery (CR 715.2)',
    );
  });
});

describe('what is refused, naming the layout', () => {
  test('Fuse and Aftermath on a split card', () => {
    const fuse = withFace(SPLIT, 0, {
      oracleText: 'Fuse (You may cast one or both halves.)\nSinge deals 2.',
    });
    // The line without the keyword: text the engine did not read.
    expect(messages(fuse)).toEqual([
      'layout split with a Fuse line that is not the keyword (CR 702.102)',
    ]);
    // With the keyword on both halves (two instants with plain text) the card validates clean (CR 702.102a).
    expect(messages(FUSE)).toEqual([]);
    // A half that is not an instant or sorcery, or has an additional cost, is not cast fused.
    expect(
      messages(withFace(FUSE, 1, { types: ['creature'] })).some((m) => m.includes('Fuse')),
    ).toBe(true);
    expect(
      messages(withFace(FUSE, 0, { additionalCosts: [{ kind: 'tap' }] })).some((m) =>
        m.includes('Fuse'),
      ),
    ).toBe(true);
    expect(
      messages(asLayout(FUSE, 'modal_dfc')).some((m) => m.includes('fuse on layout modal_dfc')),
    ).toBe(true);
    const aftermath = withFace(SPLIT, 1, {
      oracleText: 'Aftermath (Cast this spell only from your graveyard.)',
    });
    // The line without the keyword: text the engine did not read.
    expect(messages(aftermath)).toEqual([
      'layout split with an Aftermath line that is not the keyword (CR 702.127)',
    ]);
    // With the keyword on the half, the card validates clean (CR 702.127a).
    expect(messages(AFTERMATH)).toEqual([]);
    // The keyword is a half of a split card, nothing else.
    const elsewhere = asLayout(AFTERMATH, 'modal_dfc');
    expect(messages(elsewhere).some((m) => m.includes('aftermath on layout modal_dfc'))).toBe(true);
    // Reminder text in the middle of a line is not the keyword.
    expect(
      validateCard(withFace(SPLIT, 0, { oracleText: 'Draw a card. Aftermath is fun.' })),
    ).toEqual([]);
  });

  test('a split card with one permanent half is not a Room (CR 709.5)', () => {
    const half = withFace(SPLIT, 0, { types: ['enchantment'], spell: null });
    expect(messages(half)[0]).toContain('a split card is a Room (both halves permanents)');
  });

  test('a transforming card whose back face is a planeswalker validates, a battle back face does not yet', () => {
    const walker = withFace(TRANSFORM, 1, {
      types: ['planeswalker'],
      power: null,
      toughness: null,
      loyalty: 4,
      defense: null,
    });
    expect(messages(walker)).toEqual([]);
    const battle = withFace(TRANSFORM, 1, {
      types: ['battle'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: 3,
    });
    expect(messages(battle)).toEqual([
      'layout transform with a battle back face is not implemented by the engine yet',
    ]);
  });

  test('flashback away from the front face of a layout (it is read from face 0 only)', () => {
    const flashback = {
      kind: 'keyword',
      keyword: { kind: 'flashback', cost: [{ kind: 'mana', symbols: ['2'] }] },
    } as const;
    const back = withFace(MODAL, 1, {
      abilities: [...(MODAL.faces[1]?.abilities ?? []), flashback],
    });
    expect(messages(back)).toContain(
      'flashback on this face of layout modal_dfc is not implemented by the engine yet',
    );
    const split = withFace(SPLIT, 0, { abilities: [flashback] });
    expect(messages(split)).toEqual([
      'flashback on this face of layout split is not implemented by the engine yet',
    ]);
  });

  test('the layouts the engine does not model: fuse, aftermath', () => {
    for (const layout of ['fuse', 'aftermath']) {
      const def = asLayout(SPLIT, layout);
      expect(
        validateCard(def).some((i) => i.message.includes(`"${layout}"`)),
        layout,
      ).toBe(true);
    }
  });

  describe('a meld card (CR 701.42, 712.4, 712.8g; D-277, D-278)', () => {
    const DUSK = syntheticCard('SYNTHETIC Dusk Squire');
    const issues = (def: CardDefinition): string[] =>
      validateCard(def).map((i) => `${i.path}: ${i.message}`);
    const has = (def: CardDefinition, text: RegExp): boolean =>
      issues(def).some((m) => text.test(m));

    test('a meld card has two faces (its front and the combined face) and names its counterpart', () => {
      expect(validateCard(DUSK)).toEqual([]);
      expect(has({ ...DUSK, faces: [DUSK.faces[0] as CardFace] }, /needs 2 face/)).toBe(true);
      const { meld: _meld, ...noPartner } = DUSK;
      expect(has(noPartner, /needs the name of the other card/)).toBe(true);
      expect(
        has({ ...DUSK, meld: { partner: DUSK.name } }, /needs the name of the other card/),
      ).toBe(true);
    });

    test('only a card of layout meld names a counterpart or has the meld ability', () => {
      expect(
        has(
          { ...SPLIT, meld: { partner: 'X' } },
          /only a card of layout meld has a meld counterpart/,
        ),
      ).toBe(true);
      const withAbility = withFace(SPLIT, 0, { abilities: DUSK.faces[0]?.abilities ?? [] });
      expect(has(withAbility, /only a meld card has a meld ability/)).toBe(true);
    });

    test('the combined face is a permanent with no mana cost and a name of its own', () => {
      expect(
        has(
          withFace(DUSK, 1, { manaCost: ['5'] }),
          /combined face of a meld pair has no mana cost/,
        ),
      ).toBe(true);
      expect(
        has(
          withFace(DUSK, 1, { types: ['instant'] }),
          /combined face of a meld pair is a permanent/,
        ),
      ).toBe(true);
      expect(has(withFace(DUSK, 1, { name: DUSK.name }), /name of its own/)).toBe(true);
    });

    test('the meld ability names the counterpart and the combined face, with the intervening if', () => {
      const wrongPartner = withFace(DUSK, 0, {
        abilities: (DUSK.faces[0]?.abilities ?? []).map((a) =>
          a.kind === 'triggered' && a.effect.kind === 'meld'
            ? { ...a, effect: { ...a.effect, partner: 'Somebody Else' } }
            : a,
        ),
      });
      expect(has(wrongPartner, /must name this card's counterpart/)).toBe(true);
      const noIf = withFace(DUSK, 0, {
        abilities: (DUSK.faces[0]?.abilities ?? []).map((a) => {
          if (a.kind !== 'triggered') return a;
          const { interveningIf: _if, ...rest } = a;
          return rest;
        }),
      });
      expect(has(noIf, /intervening "if/)).toBe(true);
      // A meld effect that is only a part of a larger effect is not run.
      const nested = withFace(DUSK, 0, {
        abilities: (DUSK.faces[0]?.abilities ?? []).map((a) =>
          a.kind === 'triggered' && a.effect.kind === 'meld'
            ? { ...a, effect: { kind: 'sequence' as const, effects: [a.effect] } }
            : a,
        ),
      });
      expect(has(nested, /whole effect of a triggered ability/)).toBe(true);
    });

    test('a combined face that asks a question as it enters is refused (not run)', () => {
      const riot = withFace(DUSK, 1, {
        abilities: [{ kind: 'keyword', keyword: { kind: 'riot' } }],
      });
      expect(has(riot, /replacement effect, riot, unleash or devour on the combined face/)).toBe(
        true,
      );
    });
  });

  test('an unsupported card with a layout the engine models is structurally valid', () => {
    const unsupported: CardDefinition = { ...SPLIT, support: 'unsupported' };
    expect(validateCardStructure(unsupported)).toEqual([]);
    expect(validateCard(unsupported)).toEqual([]);
  });
});
