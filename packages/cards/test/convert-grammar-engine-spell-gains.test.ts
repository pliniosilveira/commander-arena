// "Whenever you cast an instant or sorcery spell, choose one — • That spell gains deathtouch and lifelink. • Create a 2/2 red Imp creature token with \"When this token dies, it deals 2 damage
// to each opponent.\"" (the shape of a real card of the issue 948 corpus): the grammar reads the modal trigger, the engine runs both modes. Names start with SYNTHETIC.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const JUDGE = parsed(
  'SYNTHETIC Parsed Spell Judge',
  'Legendary Creature — Human Shaman',
  'Whenever you cast an instant or sorcery spell, choose one —\n• That spell gains deathtouch and lifelink.\n• Create a 2/2 red Imp creature token with "When this token dies, it deals 2 damage to each opponent."',
  { manaCost: '{3}{B}{R}', power: '3', toughness: '4', colors: ['B', 'R'] },
);
const SIMPLE = parsed(
  'SYNTHETIC Parsed Spell Booster',
  'Creature — Human',
  'Whenever you cast an instant or sorcery spell, that spell gains deathtouch and lifelink.',
  { manaCost: '{B}', power: '1', toughness: '1', colors: ['B'] },
);

describe('"that spell gains deathtouch and lifelink"', () => {
  test('is a grantKeyword of the spell of the trigger for each keyword', () => {
    const trigger = SIMPLE.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'castSpell', by: 'you' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'grantKeyword',
            objects: { kind: 'triggerSubject' },
            keyword: { kind: 'deathtouch' },
            duration: 'permanent',
          },
          {
            kind: 'grantKeyword',
            objects: { kind: 'triggerSubject' },
            keyword: { kind: 'lifelink' },
            duration: 'permanent',
          },
        ],
      },
    });
  });

  test('the spell deals damage with both: a 2/4 dies to a Lightning Bolt and its caster gains 3 life', () => {
    const g = scenario()
      .define(SIMPLE)
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield(SIMPLE.name, 'Mountain')
      .seat(1)
      .battlefield('Giant Spider', { label: 'spider' })
      .build();
    g.act(0).cast('Lightning Bolt').targets(['spider']).pay();
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    g.expect.life(0, 43);
    g.expect.invariants();
  });
});

describe('the modal trigger', () => {
  test('is "choose one" of two modes', () => {
    const trigger = JUDGE.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'castSpell' },
      chooseModes: { min: 1, max: 1 },
    });
  });

  const build = () =>
    scenario()
      .define(JUDGE)
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield(JUDGE.name, 'Mountain')
      .seat(1)
      .battlefield('Giant Spider', { label: 'spider' })
      .build();

  test('the first mode gives the spell both keywords', () => {
    const g = build();
    g.act(0).cast('Lightning Bolt').targets(['spider']).pay();
    g.act(0).chooseModes(0);
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    g.expect.life(0, 43);
  });

  test('the second mode makes the Imp, which hurts each opponent when it dies', () => {
    const g = build();
    g.act(0).cast('Lightning Bolt').targets(['spider']).pay();
    g.act(0).chooseModes(1);
    g.passAll();
    g.expect.zone('Giant Spider', 'battlefield', { seat: 1 });
    g.expect.life(0, 40);
    expect(g.find({ name: 'Imp', zone: 'battlefield' })).toHaveLength(1);
  });
});
