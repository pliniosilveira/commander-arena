/**
 * Obeka deck (issue 1130): the additional upkeep steps of Obeka, Splitter of Seconds in the screen. The ability in the words of the card, the chip of the top bar and what the pass
 * button says during an added upkeep step (CR 500.10, 500.11: its draw step is skipped, so the upkeep step ends the phase).
 */
import { type Ability, type StackAbility, syntheticCard } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { triggerGist } from '../src/ui/decisions/ability-label';
import { nextStepLabel } from '../src/ui/decisions/priority';

test('the ability is said in the words of the card', () => {
  for (const [name, words] of [
    ['SYNTHETIC Splitter Ogre', 'You get an additional upkeep step after this phase'],
    ['SYNTHETIC Upkeep Witness', 'You get 2 additional upkeep steps after this phase'],
  ] as const) {
    const card = syntheticCard(name);
    const face = card.faces[0];
    const trigger = face?.abilities.find(
      (a): a is Ability & { kind: 'triggered' } => a.kind === 'triggered',
    );
    if (face === undefined || trigger === undefined) throw new Error('no trigger');
    expect(
      triggerGist(trigger as unknown as StackAbility, { types: face.types } as never),
    ).toContain(words);
  }
});

test('the pass button: an added upkeep step leads to the next one, then to the second main phase', () => {
  const base = { viewer: 0, activeSeat: 0, battlefield: [], combat: null } as const;
  expect(
    nextStepLabel({
      ...base,
      step: 'upkeep',
      addedPhase: true,
      upkeepOnly: true,
      nextAddedPhase: 'beginning',
    }),
  ).toBe('To Extra Beginning Phase');
  expect(nextStepLabel({ ...base, step: 'upkeep', addedPhase: true, upkeepOnly: true })).toBe(
    'To Second Main',
  );
  // a whole added beginning phase still goes on to its draw step
  expect(nextStepLabel({ ...base, step: 'upkeep', addedPhase: true })).toBe('To Draw');
});
