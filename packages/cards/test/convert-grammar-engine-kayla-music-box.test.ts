// Kayla's Music Box: "{W}, {T}: Look at the top card of your library, then exile it face down. (You may look at it any time.)" and "{T}: Until end of turn, you may play cards you own exiled
// with Kayla's Music Box." (CR 701.20, 406.3, 607.2a, 108.3, 601.2, 305.1). The wording is the real one under a SYNTHETIC name.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Plains', 'Swamp', 'Island'] as const;

const BOX = parsed(
  'SYNTHETIC Music Box',
  'Artifact',
  '{W}, {T}: Look at the top card of your library, then exile it face down. (You may look at it any time.)\n{T}: Until end of turn, you may play cards you own exiled with ~.',
  { manaCost: '{2}' },
);
const EXILE = { ability: 0 } as const;
const PLAY = { ability: 1 } as const;

const ready = (top: string) =>
  scenario()
    .define(BOX)
    .seat(0)
    .life(20)
    .battlefield(BOX.name, 'Plains', 'Forest', 'Forest')
    .library(top, ...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

/** Exile the top card with the first ability, then on to the next turn of seat 0 (the box untaps). */
const exiled = (top: string) => {
  const g = ready(top);
  g.act(0).activate(BOX.name, { ...EXILE, pay: true });
  g.passAll();
  g.advanceTo('precombatMain', { turn: 'next' });
  g.advanceTo('precombatMain', { turn: 'next' });
  return g;
};

describe('the parsed card', () => {
  test('has both abilities and is valid', () => {
    expect(BOX.faces[0]?.abilities.length).toBe(2);
    expect(validateCard(BOX)).toEqual([]);
  });
});

describe('look at the top card, then exile it face down (CR 701.20, 406.3, 607.2a)', () => {
  test('the top card is exiled face down with no choice, remembered by the permanent', () => {
    const g = ready('Grizzly Bears');
    g.act(0).activate(BOX.name, { ...EXILE, pay: true });
    g.passAll();
    const box = g.object(BOX.name);
    const bears = Object.values(g.state.objects).filter((o) => o.zone === 'exile');
    expect(bears).toHaveLength(1);
    expect(box.linkedExile).toEqual([bears[0]?.id]);
    expect(bears[0]?.hideaway).toBe(box.id);
    expect(g.state.seats[0]?.library.length).toBe(FILLER.length);
    g.expect.invariants();
  });
});

describe('until end of turn, you may play cards you own exiled with it (CR 607.2a, 601.2, 305.1)', () => {
  test('a spell is cast from exile for its ordinary cost', () => {
    const g = exiled('Grizzly Bears');
    g.act(0).activate(BOX.name, PLAY);
    g.passAll();
    g.act(0).cast({ name: 'Grizzly Bears', zone: 'exile' }, { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a land is played from exile as the land drop', () => {
    const g = exiled('Forest');
    g.act(0).activate(BOX.name, PLAY);
    g.passAll();
    g.act(0).playLand({ name: 'Forest', zone: 'exile' });
    g.expect.zone('Forest', 'battlefield', { seat: 0, count: 3 });
  });

  test('a card its controller does not own gets no permission (CR 108.3)', () => {
    const g = exiled('Grizzly Bears');
    const card = Object.values(g.state.objects).find((o) => o.zone === 'exile');
    if (card === undefined) throw new Error('no exiled card');
    // The box changed hands after it exiled the card, which another player owns: the permission skips it.
    (g.state.objects as Record<string, unknown>)[card.id] = { ...card, owner: 1 };
    g.act(0).activate(BOX.name, PLAY);
    g.passAll();
    expect(g.state.continuousEffects.filter((e) => e.change.kind === 'playPermission')).toEqual([]);
  });

  test('there is no permission before the ability resolves', () => {
    const g = exiled('Grizzly Bears');
    expect(g.act(0).try.cast({ name: 'Grizzly Bears', zone: 'exile' }).ok).toBe(false);
  });
});

describe('the validator reads ownedOnly', () => {
  const face = BOX.faces[0];
  if (face === undefined) throw new Error('no face');
  test('ownedOnly belongs to the cards exiled with this permanent', () => {
    const json = JSON.stringify(face.abilities).replace('"kind":"linkedExile"', '"kind":"moved"');
    const messages = validateCard({
      ...BOX,
      faces: [{ ...face, abilities: JSON.parse(json) }],
    }).map((i) => i.message);
    expect(messages.join('|')).toContain('ownedOnly');
  });
});
