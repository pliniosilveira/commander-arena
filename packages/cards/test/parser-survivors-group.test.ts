// Exquisite Invention deck (Varchild, Betrayer of Kjeldor): the real Oracle lines read through the whole pipeline and the nodes they lower to, with SYNTHETIC variants and near
// misses. "Survivors your opponents control can't block, and they can't attack you or planeswalkers you control." is two static abilities of a group (CR 508.1a, 509.1a); "When ~
// leaves the battlefield, gain control of all Survivors." is a leaves-the-battlefield trigger whose `gainControl` names a group by creature type, with no duration (CR 613.1b, 611.2a).
// The CR text file was not in the worktree, so no rule was looked up. The engine runs these nodes in packages/engine/test/scenario-xx-survivor-restrictions.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const creature = (text: string) => readAll(text, 'creature', ['Human', 'Warrior']).abilities;
const survivors = { subtypes: ['Survivor'], controller: 'opponent' };

describe('Varchild, Betrayer of Kjeldor', () => {
  test("the real line: can't block, and they can't attack you or planeswalkers you control", () => {
    expect(
      creature(
        "Survivors your opponents control can't block, and they can't attack you or planeswalkers you control.",
      ),
    ).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'restriction',
          subject: { kind: 'filter', filter: survivors },
          restriction: 'cantBlock',
        },
      },
      {
        kind: 'static',
        static: { kind: 'cantAttackYou', creatures: survivors, planeswalkers: true },
      },
    ]);
  });

  test('the real line: when ~ leaves the battlefield, gain control of all Survivors', () => {
    expect(creature('When ~ leaves the battlefield, gain control of all Survivors.')).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'leavesBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'gainControl',
          objects: { kind: 'each', filter: { zone: 'battlefield', subtypes: ['Survivor'] } },
          duration: 'permanent',
        },
      },
    ]);
  });

  test('another creature type and a controller read the same way (SYNTHETIC)', () => {
    expect(creature('When ~ leaves the battlefield, gain control of all Elves.')).toMatchObject([
      { effect: { kind: 'gainControl', objects: { filter: { subtypes: ['Elf'] } } } },
    ]);
  });

  test.each([
    // The near misses are dropped whole, never half read.
    "Survivors your opponents control can't block, and they can't attack you or planeswalkers.",
    "Survivors your opponents control can't block, and they blink.",
    'When ~ leaves the battlefield, gain control of all creatures.',
    'When ~ leaves the battlefield, gain control of all Survivors until end of turn and untap them.',
  ])('is dropped (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature', ['Human']).text).toBe(text);
  });
});
