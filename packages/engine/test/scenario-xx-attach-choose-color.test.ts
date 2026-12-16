// Sanctuary Blade (Commander 2020): "As this Equipment becomes attached to a creature, choose a color. Equipped creature gets +2/+0 and has protection from the last chosen color. Equip {3}"
// (the card of this file is SYNTHETIC: it carries the AST the real card lowers to).
// Pins: CR 614.12a by analogy (the CR has no rule for "as ... becomes attached"; the choice is made before the event), CR 701.3b (attaching to what it is already attached to
// does nothing, so nothing is asked), CR 701.3c (a new attachment is a new event: the color is chosen again), CR 702.16a (protection from a color), CR 607.2d (the choice is
// linked to the ability that reads it), CR 607.2d ("the last chosen [value]": the last choice is the one read), rulings 2020-04-17 (no color chosen: no protection, not even from colorless).
// Cards: the SYNTHETIC Equipment of this file, the real Grizzly Bears, Lightning Bolt and Plains.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BLADE = 'SYNTHETIC Sanctuary Blade';
const BEARS = 'Grizzly Bears';
const ELF = 'SYNTHETIC Elf';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const blade = singleFaceCard({
  name: BLADE,
  manaCost: ['2'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText:
    'As this Equipment becomes attached to a creature, choose a color. Equipped creature gets +2/+0 and has protection from the last chosen color. Equip {3}',
  abilities: [
    { kind: 'replacement', replacement: { kind: 'asAttachedChoose', what: 'color' } },
    {
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'attached', types: ['creature'] },
        power: 2,
        toughness: 0,
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached', types: ['creature'] },
        keyword: { kind: 'protection', from: 'chosenColor' },
      },
    },
    { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['3'] }] } },
  ],
});

const elf = singleFaceCard({
  name: ELF,
  manaCost: ['G'],
  types: ['creature'],
  subtypes: ['Elf'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC',
  abilities: [],
});

const colorsProtectedFrom = (g: ReturnType<typeof board>, creature: string): string[] =>
  derive(g.state, g.object(creature))
    .abilities.flatMap((a) =>
      a.kind === 'keyword' && a.keyword.kind === 'protection' && a.keyword.from === 'color'
        ? a.keyword.colors
        : [],
    )
    .sort();

/** The permanents a Lightning Bolt cast by `seat` may target now (the targets decision is read, then the cast is cancelled). */
function boltTargets(g: ReturnType<typeof board>, seat: 0 | 1 | 2): string[] {
  g.act(seat).cast(BOLT);
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error('expected targets');
  const ids = (d.specs[0]?.legal ?? []).flatMap((t) => (t.kind === 'object' ? [t.id] : []));
  g.act(seat).cancel();
  return ids.map((id) => g.object(id).id);
}

function board(seats: 2 | 3 = 2) {
  const b = scenario({ seats })
    .seat(0)
    .define(blade)
    .define(elf)
    .library(...LIBRARY)
    .battlefield(BLADE, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
    .battlefield(BEARS)
    .battlefield(ELF)
    .seat(1)
    .hand(BOLT)
    .battlefield('Mountain')
    .library(...LIBRARY);
  return (
    seats === 3
      ? b
          .seat(2)
          .hand(BOLT)
          .battlefield('Mountain')
          .library(...LIBRARY)
      : b
  )
    .at('precombatMain', { active: 0 })
    .build();
}

describe('"As this Equipment becomes attached to a creature, choose a color." (Sanctuary Blade)', () => {
  test('the card is valid', () => {
    expect(validateCard(blade)).toEqual([]);
  });

  test('only a color is chosen as it becomes attached, and a color it reads must be one it asks (CR 607.2d)', () => {
    const bad = {
      ...blade,
      faces: blade.faces.map((f) => ({
        ...f,
        abilities: f.abilities.map((a) =>
          a.kind === 'replacement'
            ? { ...a, replacement: { kind: 'asAttachedChoose', what: 'creatureType' } }
            : a,
        ),
      })),
    };
    expect(validateCard(bad as unknown as typeof blade).length).toBeGreaterThan(0);
    const unasked = {
      ...blade,
      faces: blade.faces.map((f) => ({
        ...f,
        abilities: f.abilities.filter((a) => a.kind !== 'replacement'),
      })),
    };
    expect(validateCard(unasked as typeof blade).length).toBeGreaterThan(0);
  });

  test('equipping asks the controller for a color as the equip ability resolves, not when it is activated', () => {
    const g = board();
    g.act(0).activate(BLADE, { targets: [BEARS], pay: true });
    g.expect.pending('priority', 0);
    g.passAll();
    g.expect.pending('chooseOption', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected a color question');
    expect(d.purpose).toBe('resolvingColor');
    expect(d.options).toEqual(['W', 'U', 'B', 'R', 'G']);
    // It is asked before the Equipment is attached.
    g.expect.attached(BLADE, null);
  });

  test('the creature gets +2/+0 and protection from the color chosen', () => {
    const g = board();
    g.act(0).activate(BLADE, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('R');
    g.expect.attached(BLADE, BEARS);
    g.expect.pt(BEARS, 4, 2);
    expect(colorsProtectedFrom(g, BEARS)).toEqual(['R']);
    expect(colorsProtectedFrom(g, ELF)).toEqual([]);
    g.expect.invariants();
  });

  test('a red spell can not target the equipped creature, and a spell of another color can', () => {
    const g = board();
    g.act(0).activate(BLADE, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('R');
    g.act(0).pass();
    const legal = boltTargets(g, 1);
    expect(legal).not.toContain(g.id(BEARS));
    expect(legal).toContain(g.id(ELF));
  });

  test('with three seats the protection holds against every opponent', () => {
    const g = board(3);
    g.act(0).activate(BLADE, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('R');
    expect(colorsProtectedFrom(g, BEARS)).toEqual(['R']);
    g.act(0).pass();
    expect(boltTargets(g, 1)).not.toContain(g.id(BEARS));
    g.act(1).pass();
    expect(boltTargets(g, 2)).not.toContain(g.id(BEARS));
    expect(boltTargets(g, 2)).toContain(g.id(ELF));
  });

  test('equipping the creature it is attached to does nothing, and asks nothing (ruling 2020-04-17)', () => {
    const g = board();
    g.act(0).activate(BLADE, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('R');
    g.act(0).activate(BLADE, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
    expect(colorsProtectedFrom(g, BEARS)).toEqual(['R']);
  });

  test('moving it to another creature asks again, and the last color chosen is the one it gives (CR 701.3c)', () => {
    const g = board();
    g.act(0).activate(BLADE, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('R');
    g.act(0).activate(BLADE, { targets: [ELF], pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('U');
    g.expect.attached(BLADE, ELF);
    expect(colorsProtectedFrom(g, ELF)).toEqual(['U']);
    expect(colorsProtectedFrom(g, BEARS)).toEqual([]);
    g.expect.pt(ELF, 3, 1);
  });

  test('attached by another effect ("attach target Equipment you control to target creature") it asks too', () => {
    const g = scenario()
      .seat(0)
      .define(blade)
      .define(elf)
      .define(
        singleFaceCard({
          name: 'SYNTHETIC Handy Robot',
          manaCost: ['1'],
          types: ['artifact', 'creature'],
          subtypes: ['Robot'],
          colors: [],
          colorIdentity: [],
          power: 1,
          toughness: 1,
          oracleText:
            'SYNTHETIC: {T}: Attach target Equipment you control to target creature you control.',
          abilities: [
            {
              kind: 'activated',
              cost: [{ kind: 'tap' }],
              targets: [
                {
                  id: 't1',
                  what: {
                    kind: 'object',
                    filter: { zone: 'battlefield', subtypes: ['Equipment'], controller: 'you' },
                  },
                },
                {
                  id: 't2',
                  what: {
                    kind: 'object',
                    filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
                  },
                },
              ],
              effect: {
                kind: 'attach',
                object: { kind: 'target', id: 't1' },
                to: { kind: 'target', id: 't2' },
              },
            },
          ],
        }),
      )
      .library(...LIBRARY)
      .battlefield(BLADE, 'SYNTHETIC Handy Robot', ELF)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate('SYNTHETIC Handy Robot', { targets: [BLADE, ELF] });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('B');
    g.expect.attached(BLADE, ELF);
    expect(
      derive(g.state, g.object(ELF)).abilities.some(
        (a) =>
          a.kind === 'keyword' &&
          a.keyword.kind === 'protection' &&
          a.keyword.from === 'color' &&
          a.keyword.colors.join() === 'B',
      ),
    ).toBe(true);
  });

  test('"attach any number of Equipment ... to that creature" (attachChosen) asks too', () => {
    const mover = 'SYNTHETIC Equipment Mover';
    const g = scenario()
      .seat(0)
      .define(blade)
      .define(elf)
      .define(
        singleFaceCard({
          name: mover,
          manaCost: ['1'],
          types: ['artifact', 'creature'],
          subtypes: ['Robot'],
          colors: [],
          colorIdentity: [],
          power: 1,
          toughness: 1,
          oracleText:
            'SYNTHETIC: {T}: Attach any number of Equipment you control to target creature you control.',
          abilities: [
            {
              kind: 'activated',
              cost: [{ kind: 'tap' }],
              targets: [
                {
                  id: 't1',
                  what: {
                    kind: 'object',
                    filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
                  },
                },
              ],
              effect: {
                kind: 'attachChosen',
                filter: { subtypes: ['Equipment'], controller: 'you' },
                to: { kind: 'target', id: 't1' },
              },
            },
          ],
        }),
      )
      .library(...LIBRARY)
      .battlefield(BLADE, mover, ELF)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(mover, { targets: [ELF] });
    g.passAll();
    g.act(0).choosePermanents(BLADE);
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('G');
    g.expect.attached(BLADE, ELF);
    expect(g.object(BLADE).chosen?.color).toBe('G');
  });

  test('with no color chosen (attached some other way) the creature gets +2/+0 and no protection (ruling 2020-04-17)', () => {
    const g = scenario()
      .seat(0)
      .define(blade)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield(BLADE, { attachedTo: BEARS })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(BEARS, 4, 2);
    expect(
      derive(g.state, g.object(BEARS)).abilities.some(
        (a) => a.kind === 'keyword' && a.keyword.kind === 'protection',
      ),
    ).toBe(false);
  });
});
