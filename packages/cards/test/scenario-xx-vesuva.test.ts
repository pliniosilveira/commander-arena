// Tricky Terrain deck (issue 117), Vesuva read from its real Oracle text and run by the engine at three seats.
// "You may have ~ enter tapped as a copy of any land on the battlefield."
// Pins: CR 614.1c and 614.12 (enters as a copy, tapped), CR 707.2 (copiable values: not the tapped state), CR 603.6a (enters abilities of the copied land trigger),
// the rulings of the card: declining enters it untapped as itself; a land entering at the same time can't be chosen.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const VESUVA = real('Vesuva');
const GRAVE = real('Watery Grave');
const FILLER = Array.from({ length: 14 }, () => 'Island');

function board(extra: (b: ReturnType<typeof scenario>) => void, seats = 2): ScenarioGame {
  const b = scenario({ seats }).define(VESUVA).define(GRAVE);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0).hand(VESUVA.name);
  extra(b);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Vesuva', () => {
  test('the lowering is an entersAsCopy of any land that enters tapped', () => {
    const replacement = VESUVA.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(replacement).toMatchObject({
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        optional: true,
        duration: 'permanent',
        entersTapped: true,
      },
    });
  });

  test('the card is valid, and entersTapped is only ever true', () => {
    expect(validateCard(VESUVA)).toEqual([]);
    const face = VESUVA.faces[0];
    if (face === undefined) throw new Error('no face');
    const bad = {
      ...VESUVA,
      faces: [
        {
          ...face,
          abilities: face.abilities.map((a) =>
            a.kind === 'replacement' && a.replacement.kind === 'entersAsCopy'
              ? { ...a, replacement: { ...a.replacement, entersTapped: false } }
              : a,
          ),
        },
      ],
    } as never;
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });

  test('any land of any of three players may be chosen, and nothing else; the copy enters tapped', () => {
    const g = board((b) => {
      b.seat(1).battlefield('Mountain');
      b.seat(2).battlefield('Forest', { label: 'forest' });
      b.seat(2).battlefield('Grizzly Bears');
    }, 3);
    g.act(0).playLand(VESUVA.name);
    const d = g.state.pending;
    expect(d?.kind).toBe('choosePermanent');
    if (d?.kind !== 'choosePermanent') return;
    expect(d.purpose).toBe('entersCopy');
    expect(d.min).toBe(0);
    expect(d.legal).toHaveLength(2);
    g.act(0).choosePermanents('forest');
    const copy = { name: 'Forest', seat: 0 };
    g.expect.derived(copy, { types: ['land'], subtypes: ['Forest'] });
    g.expect.tapped(copy);
    g.expect.invariants();
  });

  test('what is copied is the printed land, not whether it is tapped: an untapped land is copied and the copy is tapped', () => {
    const g = board((b) => {
      b.seat(1).battlefield('Mountain', { label: 'mountain' });
    });
    g.act(0).playLand(VESUVA.name);
    g.act(0).choosePermanents('mountain');
    g.expect.derived({ name: 'Mountain', seat: 0 }, { subtypes: ['Mountain'] });
    g.expect.tapped({ name: 'Mountain', seat: 0 });
    g.expect.tapped({ name: 'Mountain', seat: 1 }, false);
  });

  test('declining enters it untapped as itself', () => {
    const g = board((b) => {
      b.seat(1).battlefield('Mountain');
    });
    g.act(0).playLand(VESUVA.name);
    g.act(0).choosePermanents();
    g.expect.derived(VESUVA.name, { types: ['land'] });
    g.expect.tapped(VESUVA.name, false);
  });

  test('with no land on the battlefield nothing is asked and it enters untapped', () => {
    const g = board(() => {});
    g.act(0).playLand(VESUVA.name);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.tapped(VESUVA.name, false);
  });

  test('a copy of a land that lets it enter untapped for life asks nothing more: it enters tapped as the copy', () => {
    const g = board((b) => {
      b.seat(1).battlefield(GRAVE.name, { label: 'grave' });
    });
    g.act(0).playLand(VESUVA.name);
    g.act(0).choosePermanents('grave');
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.life(0, 40);
    const copy = { name: GRAVE.name, seat: 0 };
    g.expect.derived(copy, { types: ['land'], subtypes: ['Island', 'Swamp'] });
    g.expect.tapped(copy);
  });
});
