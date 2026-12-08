// Lunarch Veteran // Luminous Phantom (issue 839): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction.
// Pins: CR 702.146a (Disturb: cast the card transformed from your graveyard for its disturb cost), CR 712.11 and 712.14 (a card cast transformed is a spell with its back face up and enters
// with it up), CR 118.9 (an alternative cost replaces the mana cost), CR 614.1a and 614.6 (the back face's own "if it would be put into a graveyard from anywhere, exile it instead"),
// CR 603.10a (a permanent that leaves the battlefield is seen as it was). Cast from the hand it is the front face; from the graveyard it has no other way to be cast.
import { applyAction, getLegalActions, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

describe('Disturb: Lunarch Veteran // Luminous Phantom', () => {
  const veteran = real('Lunarch Veteran // Luminous Phantom');
  const NAME = veteran.name;

  const disturbOptions = (g: ScenarioGame, seat: 0 | 1 = 0) =>
    getLegalActions(g.state, seat).filter(
      (a) => a.kind === 'castSpell' && a.alternative === 'disturb',
    );

  const graveyardGame = (extra: (b: ReturnType<typeof scenario>) => void = () => undefined) => {
    const b = scenario({ seats: 2 })
      .define(veteran)
      .seat(0)
      .library('Plains', 'Plains', 'Plains')
      .graveyard(NAME)
      .battlefield('Plains', 'Plains', 'Plains');
    extra(b);
    return b
      .seat(1)
      .library('Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('it is valid', () => {
    expect(validateCard(veteran)).toEqual([]);
  });

  test('the engine refuses disturb off a transforming card, and a back face that is not a permanent spell', () => {
    const messages = (card: typeof veteran) => validateCard(card).map((issue) => issue.message);
    expect(messages({ ...veteran, layout: 'modal_dfc' }).join('\n')).toContain('disturb');
    const [front, back] = veteran.faces;
    if (front === undefined || back === undefined) throw new Error('two faces expected');
    const sorcery = {
      ...veteran,
      faces: [front, { ...back, types: ['sorcery' as const] }] as const,
    };
    expect(messages(sorcery as typeof veteran).join('\n')).toContain('permanent spell');
  });

  test('in the graveyard it is cast transformed for the disturb cost, and only that way', () => {
    const g = graveyardGame();
    const id = g.id({ name: NAME, zone: 'graveyard' });
    expect(disturbOptions(g)).toEqual([
      { kind: 'castSpell', object: id, face: 1, alternative: 'disturb' },
    ]);
    // Not for its mana cost, not the front face, not from another graveyard.
    expect(applyAction(g.state, 0, { kind: 'castSpell', object: id }).ok).toBe(false);
    expect(
      applyAction(g.state, 0, { kind: 'castSpell', object: id, alternative: 'disturb' }).ok,
    ).toBe(false);
    const theirs = scenario({ seats: 2 })
      .define(veteran)
      .seat(0)
      .battlefield('Plains', 'Plains', 'Plains')
      .seat(1)
      .graveyard(NAME)
      .at('precombatMain', { active: 0 })
      .build();
    expect(disturbOptions(theirs)).toEqual([]);
  });

  test('it needs the disturb cost: one mana short offers nothing', () => {
    const g = scenario({ seats: 2 })
      .define(veteran)
      .seat(0)
      .graveyard(NAME)
      .battlefield('Plains')
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    expect(disturbOptions(g)).toEqual([]);
  });

  test('cast from the hand it is the front face for {W}, with no disturb option', () => {
    const g = scenario({ seats: 2 })
      .define(veteran)
      .seat(0)
      .hand(NAME)
      .battlefield('Plains')
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    expect(disturbOptions(g)).toEqual([]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    expect(g.object({ name: NAME, zone: 'battlefield' }).face).toBe(0);
  });

  test('the disturb spell resolves as Luminous Phantom: back face up, flying, 1/1; the front mana was not paid', () => {
    const g = graveyardGame();
    g.act(0).cast(NAME, { alternative: 'disturb', face: 1, pay: true });
    // {1}{W}: two of the three Plains are tapped.
    expect(g.find({ name: 'Plains', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(2);
    g.passAll();
    const phantom = g.object({ name: NAME, zone: 'battlefield' });
    expect(phantom.face).toBe(1);
    const view = g.view(0).battlefield.find((p) => p.id === phantom.id);
    expect(view?.name).toBe('Luminous Phantom');
    expect(view?.keywords).toContain('flying');
    g.expect.invariants();
  });

  test('Luminous Phantom is exiled, never put into a graveyard, when it dies', () => {
    const g = graveyardGame((b) => {
      b.hand('Lightning Bolt');
      b.battlefield('Mountain');
    });
    g.act(0).cast(NAME, { alternative: 'disturb', face: 1, pay: true });
    g.passAll();
    g.act(0).cast('Lightning Bolt', { targets: [NAME], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'exile');
    expect(g.find({ name: NAME, zone: 'graveyard' })).toEqual([]);
    g.expect.invariants();
  });

  test('a countered disturb spell is exiled too: the replacement works while it is a spell on the stack', () => {
    const g = scenario({ seats: 2 })
      .define(veteran)
      .seat(0)
      .library('Plains', 'Plains', 'Plains')
      .graveyard(NAME)
      .battlefield('Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains', 'Plains')
      .hand('Counterspell')
      .battlefield('Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(NAME, { alternative: 'disturb', face: 1, pay: true });
    g.pass(0);
    g.act(1).cast('Counterspell', { targets: [NAME], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'exile');
    expect(g.find({ name: NAME, zone: 'graveyard' })).toEqual([]);
    g.expect.invariants();
  });
});
