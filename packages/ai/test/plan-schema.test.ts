// The check of a plan as it comes back from the model (issue 624): malformed plans are refused, with the reason.
import { describe, expect, test } from 'vitest';
import { PLAN_JSON_SCHEMA, parseCheck, parsePlan } from '../src/plan-schema';

const KNOWN = new Set(['o1', 'o2', 'o3']);

const step = {
  action: 'cast',
  object: 'o1',
  ability: null,
  targets: [{ object: 'o2', player: null }],
  modes: [],
  x: null,
  attacks: [],
};

const good = {
  rationale: '  Bolt the blocker, then swing.  ',
  steps: [
    step,
    {
      action: 'attack',
      object: null,
      ability: null,
      targets: [],
      modes: [],
      x: null,
      attacks: [{ attacker: 'o3', player: 1, permanent: null }],
    },
  ],
  responses: [
    {
      when: 'opponentCastsSpell',
      about: null,
      textContains: 'destroy all',
      action: 'cast',
      object: 'o1',
      ability: null,
      targets: [{ object: 'trigger', player: null }],
    },
  ],
  blocks: [{ blocker: 'o3', attacker: 'biggest' }],
};

describe('parsePlan', () => {
  test('a well-formed plan is accepted, its rationale trimmed', () => {
    const parsed = parsePlan(good, KNOWN);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.plan.rationale).toBe('Bolt the blocker, then swing.');
  });

  test.each([
    ['not an object', 'a plan'],
    ['an unknown field', { ...good, extra: 1 }],
    ['a missing rationale', { ...good, rationale: undefined }],
    ['steps that are not a list', { ...good, steps: 'cast everything' }],
    ['an unknown action', { ...good, steps: [{ ...step, action: 'win' }] }],
    ['a cast with no object', { ...good, steps: [{ ...step, object: null }] }],
    [
      'a target with both an object and a player',
      { ...good, steps: [{ ...step, targets: [{ object: 'o2', player: 1 }] }] },
    ],
    [
      'a target with neither',
      { ...good, steps: [{ ...step, targets: [{ object: null, player: null }] }] },
    ],
    ['a fractional X', { ...good, steps: [{ ...step, x: 1.5 }] }],
    [
      'an unknown response condition',
      { ...good, responses: [{ ...good.responses[0], when: 'always' }] },
    ],
    ['a block without an attacker', { ...good, blocks: [{ blocker: 'o3' }] }],
    ['too many steps', { ...good, steps: Array.from({ length: 40 }, () => step) }],
  ])('refuses %s', (_name, raw) => {
    const parsed = parsePlan(raw, KNOWN);
    expect(parsed.ok).toBe(false);
  });

  test('refuses a plan that names an object the summary does not hold (objects by id only)', () => {
    const parsed = parsePlan({ ...good, steps: [{ ...step, object: 'Lightning Bolt' }] }, KNOWN);
    expect(parsed).toEqual({
      ok: false,
      error: 'the plan names Lightning Bolt, which the summary does not hold',
    });
  });

  test('the schema closes every object and requires every property (structured outputs)', () => {
    const objects: Record<string, unknown>[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (typeof v === 'object' && v !== null) {
        const o = v as Record<string, unknown>;
        if (o.type === 'object') objects.push(o);
        Object.values(o).forEach(walk);
      }
    };
    walk(PLAN_JSON_SCHEMA);
    expect(objects.length).toBeGreaterThan(4);
    for (const o of objects) {
      expect(o.additionalProperties).toBe(false);
      expect([...(o.required as string[])].sort()).toEqual(
        Object.keys(o.properties as object).sort(),
      );
    }
  });
});

describe('parseCheck', () => {
  test('reads the three verdicts and refuses anything else', () => {
    expect(parseCheck({ verdict: 'holds', reason: ' fine ', patch: [] })).toEqual({
      holds: true,
      verdict: 'holds',
      reason: 'fine',
      patch: null,
    });
    const patch = [{ op: 'dropStep', step: 0 }];
    expect(parseCheck({ verdict: 'adjust', reason: 'target died', patch })).toEqual({
      holds: false,
      verdict: 'adjust',
      reason: 'target died',
      patch,
    });
    expect(parseCheck({ verdict: 'update', reason: 'x', patch: [] })?.verdict).toBe('update');
    // The older boolean answer still reads.
    expect(parseCheck({ holds: false, reason: ' changed ' })).toMatchObject({
      holds: false,
      verdict: 'update',
      reason: 'changed',
    });
    expect(parseCheck({ verdict: 'maybe', reason: '' })).toBeNull();
    expect(parseCheck({ holds: 'yes', reason: '' })).toBeNull();
    expect(parseCheck(null)).toBeNull();
  });
});
