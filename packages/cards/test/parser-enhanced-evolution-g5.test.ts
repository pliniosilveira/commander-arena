// Enhanced Evolution, group 5 (CR 607.2a, 110.2a, 702.140a): "Return each creature card exiled with ~ to the battlefield under its owner's control." (Endless Sands) and "... return target
// creature card with mutate from your graveyard to your hand." (Otrimi, the Ever-Playful). The real lines first (the golden corpus holds both cards), then SYNTHETIC variants and the near
// misses the grammar must not read. The engine runs what is lowered in convert-grammar-engine-enhanced-evolution-g5.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const EXILE = '{2}, {T}: Exile target creature you control.';
const SANDS =
  "{4}, {T}, Sacrifice ~: Return each creature card exiled with ~ to the battlefield under its owner's control.";
const OTRIMI =
  'Whenever ~ deals combat damage to a player, return target creature card with mutate from your graveyard to your hand.';

describe("each creature card exiled with ~ returns under its owner's control (CR 607.2a, 110.2a)", () => {
  test('the real line: the linked creature cards enter under their owners', () => {
    const { abilities } = readAll(`${EXILE}\n${SANDS}`, 'land');
    expect(abilities[1]).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'linkedExile', filter: { types: ['creature'] } },
        to: 'battlefield',
        controller: 'owner',
      },
    });
  });

  test.each(['artifact', 'enchantment', 'land', 'planeswalker', 'battle'])(
    'another card type: %s (SYNTHETIC)',
    (type) => {
      const text = SANDS.replace('creature', type);
      const { abilities } = readAll(`${EXILE}\n${text}`, 'land');
      expect(abilities[1]).toMatchObject({
        effect: { objects: { kind: 'linkedExile', filter: { types: [type] } } },
      });
    },
  );

  test('a trigger of a permanent reads "it" as well (SYNTHETIC)', () => {
    const exile =
      'Landfall — Whenever a land you control enters, you may exile target nonland permanent other than this creature.';
    const parsed = readAll(
      `${exile}\nWhen this creature dies, return each creature card exiled with it to the battlefield under its owner's control.`,
      'creature',
    );
    expect(JSON.stringify(parsed.abilities)).toContain('"controller":"owner"');
  });

  test('a face with no ability that exiles has nothing to return: the line is refused, not guessed', () => {
    expect(read(SANDS, 'land').unparsed.length).toBeGreaterThan(0);
  });

  test.each([
    "{4}, {T}, Sacrifice ~: Return each card exiled with ~ to the battlefield under its owner's control.",
    "{4}, {T}, Sacrifice ~: Return each instant card exiled with ~ to the battlefield under its owner's control.",
    "{4}, {T}, Sacrifice ~: Return each permanent card exiled with ~ to the battlefield under its owner's control.",
    '{4}, {T}, Sacrifice ~: Return each creature card exiled with ~ to the battlefield under your control.',
    '{4}, {T}, Sacrifice ~: Return each creature card exiled with ~ to the battlefield.',
    "{4}, {T}, Sacrifice ~: Return each creature card exiled with ~ to the battlefield tapped under its owner's control.",
    "{4}, {T}, Sacrifice ~: Return each creature card exiled with ~ to its owner's hand.",
    "{4}, {T}, Sacrifice ~: Return target creature card exiled with ~ to the battlefield under its owner's control.",
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(`${EXILE}\n${text}`, 'land').unparsed.length).toBeGreaterThan(0);
  });
});

describe('a creature card with mutate in a graveyard (CR 702.140a)', () => {
  test('the real line: a trigger with a target filtered on mutate, from your graveyard to your hand', () => {
    const { abilities } = readAll(OTRIMI, 'creature');
    expect(abilities).toHaveLength(1);
    expect(abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', to: 'player' },
      targets: [
        {
          what: {
            kind: 'object',
            filter: { zone: 'graveyard', controller: 'you', types: ['creature'], hasMutate: true },
          },
        },
      ],
      effect: { kind: 'moveToZone', to: 'hand' },
    });
  });

  test('"in your graveyard" and a spell say the same (SYNTHETIC)', () => {
    const { abilities, spell } = readAll(
      'Return target creature card with mutate from your graveyard to your hand.',
      'sorcery',
    );
    expect(abilities).toEqual([]);
    expect(JSON.stringify(spell)).toContain('"hasMutate":true');
  });

  test('without "with mutate" the filter does not say it, and foretell is still its own (SYNTHETIC)', () => {
    const plain = readAll(OTRIMI.replace(' with mutate', ''), 'creature').abilities;
    expect(JSON.stringify(plain)).not.toContain('hasMutate');
    const foretell = readAll(OTRIMI.replace('with mutate', 'with foretell'), 'creature').abilities;
    expect(JSON.stringify(foretell)).toContain('"hasForetell":true');
    expect(JSON.stringify(foretell)).not.toContain('hasMutate');
  });

  test('an engine that cannot filter on mutate drops the whole line (honesty, CR 702.140a)', () => {
    expect(withoutFeature('selector:hasMutate', OTRIMI, 'creature')).toMatchObject({
      reason: 'notRunnable',
    });
  });

  test.each([
    'Whenever ~ deals combat damage to a player, return target creature card with mutates from your graveyard to your hand.',
    'Whenever ~ deals combat damage to a player, return target creature card with mutate and flying from your graveyard to your hand.',
    'Whenever ~ deals combat damage to a player, return target creature with mutate from your graveyard to your hand.',
    'Whenever ~ deals combat damage to a player, return target creature card without mutate from your graveyard to your hand.',
  ])('another wording is not read (SYNTHETIC): %s', (text) => {
    expect(JSON.stringify(read(text, 'creature').abilities)).not.toContain('hasMutate');
    expect(dropped(text, 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});
