/**
 * Fuse (CR 702.102) in the cast chooser and the preview: the option one past the last half of a split card casts both halves as one spell, and is named for both. Views are made up for
 * the test (SYNTHETIC Leap // Kick). No DOM.
 */
import type { FaceView, ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { faceFacts, faceLabel, isFusedFace } from '../src/ui/decisions/layouts';

const face = (name: string, patch: Partial<FaceView> = {}): FaceView => ({
  name,
  manaCost: null,
  colors: [],
  supertypes: [],
  types: ['instant'],
  subtypes: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText: '',
  ...patch,
});

const card = {
  id: 'o1',
  name: 'Leap // Kick',
  controller: 0,
  owner: 0,
  zone: 'hand',
  types: ['instant'],
  subtypes: [],
  supertypes: [],
  colors: ['U', 'R'],
  keywords: [],
  oracleText: '',
  manaCost: ['1', 'U', '1', 'R'],
  tapped: false,
  layout: 'split',
  face: 0,
  faces: [face('Leap', { manaCost: ['1', 'U'] }), face('Kick', { manaCost: ['1', 'R'] })],
} as unknown as ObjectView;

describe('both halves of a card with Fuse', () => {
  test('the option one past the last half is the fused cast, named for both halves', () => {
    expect(isFusedFace(card, 2)).toBe(true);
    expect(isFusedFace(card, 1)).toBe(false);
    expect(faceLabel({ kind: 'castSpell', object: 'o1', face: 2 }, card)).toEqual({
      label: 'Cast both halves: Leap and Kick (fused)',
      detail: '{1}{U}{1}{R} · Instant',
    });
    expect(faceLabel({ kind: 'castSpell', object: 'o1', face: 0 }, card)?.label).toBe('Cast Leap');
  });

  test('the spell on the stack says it is both halves', () => {
    expect(faceFacts({ ...card, zone: 'stack', face: 2 })).toEqual([
      'Cast as both halves (fused): Leap and Kick',
    ]);
    expect(faceFacts({ ...card, zone: 'stack', face: 1 })).toEqual(['Cast as Kick']);
  });
});
