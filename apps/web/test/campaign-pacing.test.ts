// How often a campaign fights: the frequency the player chooses, the battles counted as the story goes, and what the Dungeon
// Master is told about the pace. SYNTHETIC: every reply, name, deck and story here is made up; no card name is a real card's.
import { describe, expect, test } from 'vitest';
import { pack, unpack } from '../src/campaign/codec';
import { battleDue, paceText, plannedBattles } from '../src/campaign/pacing';
import { planBlock } from '../src/campaign/prompt';
import {
  type CampaignState,
  campaignStateSchema,
  newCampaignState,
  planReplySchema,
} from '../src/campaign/schema';
import { CampaignSession } from '../src/campaign/session';
import { acceptPlan, applyScene, newChapter, withProposal } from '../src/campaign/world';
import { PLAN, playing, RecordedDm, scene } from './campaign-fakes';

const battle = {
  title: 'Ambush',
  boss: false,
  enemy: 'Sea raiders.',
  commander: null,
  storyCards: [],
};

const dense = { ...PLAN, battles: 10, scenes: 30 };
const base = (plan = dense): CampaignState =>
  acceptPlan(withProposal(newCampaignState('short', 'x', 'many'), plan), 0);

/** Plays a whole chapter with a DM that fights exactly when a battle is due: the scenes that started one. */
function fightWhenDue(plan: typeof dense): number[] {
  let state = base(plan);
  for (let seq = 1; seq <= plan.scenes; seq += 1) {
    state = applyScene(state, scene(battleDue(state, seq) ? { battle } : {}), seq);
  }
  return state.battleScenes ?? [];
}

describe('the frequency', () => {
  test('one battle every 10, 5 or 3 scenes, whatever the length', () => {
    expect(['few', 'normal', 'many'].map((f) => plannedBattles('short', f as 'few'))).toEqual([
      3, 6, 10,
    ]);
    expect(['few', 'normal', 'many'].map((f) => plannedBattles('medium', f as 'few'))).toEqual([
      10, 20, 33,
    ]);
    expect(['few', 'normal', 'many'].map((f) => plannedBattles('long', f as 'few'))).toEqual([
      25, 50, 83,
    ]);
  });

  test('the DM plans from it, for a new chapter too, and a plan may hold that many', () => {
    const asked = planBlock(newCampaignState('long', 'x', 'many'), 'Synthetic Wanderer');
    expect(asked).toContain('about 250 scenes');
    expect(asked).toContain('about one every 3 scenes, so about 83 battles');
    expect(planReplySchema.safeParse({ ...PLAN, battles: 83, scenes: 250 }).success).toBe(true);
    const done = applyScene(base(), scene({ end: true }), 1);
    expect(planBlock(newChapter(done, 'More'), 'Synthetic Wanderer')).toContain(
      'about one every 3 scenes',
    );
  });
});

describe('the pace', () => {
  test('a DM that fights when told reaches the plan, never in an aftermath or the last scene', () => {
    for (const plan of [
      dense,
      { ...PLAN, battles: 6, scenes: 30 },
      { ...PLAN, battles: 3, scenes: 30 },
      { ...PLAN, battles: 83, scenes: 250 },
    ]) {
      const fought = fightWhenDue(plan);
      expect(fought).toHaveLength(plan.battles);
      expect(fought.at(-1)).toBeLessThan(plan.scenes);
      for (const [i, seq] of fought.entries()) {
        expect(seq - (fought[i - 1] ?? 0)).toBeGreaterThanOrEqual(2);
      }
    }
  });

  test('the DM is told the count, how long since the last battle, and when one is due', () => {
    const state = applyScene(base(), scene({ battle }), 2);
    expect(paceText(state, 3)).toContain('1 of the 10 planned battles started');
    expect(paceText(state, 3)).toContain('No battle in this scene');
    expect(paceText(state, 6)).toContain('4 scenes ago');
    expect(paceText(state, 6)).toContain('A battle is due');
    expect(paceText(base({ ...dense, battles: 1 }), 2)).not.toContain('is due');
    const over = applyScene(base({ ...dense, battles: 1 }), scene({ battle }), 2);
    expect(paceText(over, 20)).toContain('All planned battles have started');
  });

  test('a new chapter counts from zero', () => {
    const done = applyScene(
      applyScene(base(), scene({ battle }), 1),
      scene({ end: true, battle: null }),
      2,
    );
    expect(newChapter(done, 'More').battleScenes).toEqual([]);
  });
});

describe('a session', () => {
  test('counts its battles and tells the DM with each scene', async () => {
    const dm = new RecordedDm();
    const { session } = await playing(dm);
    dm.queue(scene(), scene({ battle }));
    await session.play(null);
    expect(dm.calls.at(-1)?.message).toContain('0 of the 3 planned battles started');
    await session.play('Go');
    expect(session.state.battleScenes).toEqual([2]);
  });

  test('a campaign saved before battles were counted counts them, and collects its codex, from its journal', async () => {
    const dm = new RecordedDm();
    const { session, campaigns, d1 } = await playing(dm);
    const mentions = [{ phrase: 'Sol Ring', card: 'Sol Ring' }];
    dm.queue(scene({ narration: 'Your Sol Ring hums.', mentions }), scene({ battle }));
    await session.play(null);
    await session.play('Go');
    const { campaign } = await campaigns.open(session.id);
    const old = (await unpack(campaign.state)) as Record<string, unknown>;
    delete old.battleScenes;
    delete old.codex;
    delete old.frequency;
    expect(campaignStateSchema.parse(old)).toMatchObject({
      battleScenes: null,
      frequency: 'normal',
    });
    await d1
      .prepare('UPDATE campaigns SET state = ? WHERE campaign_id = ?')
      .bind(await pack(old), session.id)
      .run();
    const reopened = await CampaignSession.open({ dm, campaigns }, session.id);
    expect(reopened.state.battleScenes).toEqual([2]);
    expect(reopened.state.codex).toEqual([{ card: 'Sol Ring', phrase: 'Sol Ring', scene: 1 }]);
  });
});
