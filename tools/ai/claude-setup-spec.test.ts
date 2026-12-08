// The setup names of the Claude comparison tools (issue 846): a model, an optional effort, an optional "+profile".
import { describe, expect, test } from 'vitest';
import { clientOptionsOf, parseSetup } from './claude-setup-spec.ts';

const MODELS = ['haiku', 'sonnet', 'opus'];

describe('a setup name', () => {
  test('a model alone keeps the app’s effort and no profiles', () => {
    expect(parseSetup('sonnet', MODELS)).toEqual({
      ok: true,
      spec: { name: 'sonnet', model: 'sonnet', effort: null, profiles: false },
    });
  });

  test('an effort and the profiles may follow, in that order', () => {
    expect(parseSetup('opus@high+profile', MODELS)).toEqual({
      ok: true,
      spec: { name: 'opus@high+profile', model: 'opus', effort: 'high', profiles: true },
    });
    expect(parseSetup('haiku+profile', MODELS)).toMatchObject({
      ok: true,
      spec: { effort: null, profiles: true },
    });
  });

  test('an unknown model or effort, or a name out of order, is refused with the form to use', () => {
    const unknownModel = parseSetup('gpt', MODELS);
    expect(unknownModel.ok).toBe(false);
    expect(unknownModel.ok ? '' : unknownModel.error).toMatch(
      /unknown model "gpt".*sonnet@medium\+profile/,
    );
    const unknownEffort = parseSetup('sonnet@max', MODELS);
    expect(unknownEffort.ok ? '' : unknownEffort.error).toMatch(/unknown effort "max"/);
    const outOfOrder = parseSetup('sonnet+profile@high', MODELS);
    expect(outOfOrder.ok ? '' : outOfOrder.error).toMatch(/is not a setup/);
  });

  test('the client options: the effort for every role, the profiles only when asked', () => {
    const spec = (name: string) => {
      const parsed = parseSetup(name, MODELS);
      if (!parsed.ok) throw new Error(parsed.error);
      return parsed.spec;
    };
    expect(clientOptionsOf(spec('sonnet'))).toEqual({});
    expect(clientOptionsOf(spec('sonnet@medium+profile'))).toEqual({
      effort: { checker: 'medium', planner: 'medium', escalation: 'medium' },
      opponentProfiles: true,
    });
  });
});
