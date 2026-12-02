/**
 * The badge by a Claude opponent's name (issue 624): who decides for that seat right now. `planning` while a call
 * to Claude is in flight, `claude` while a valid plan is followed (with the model that made it), `offline` while the
 * offline AI (the HeuristicAgent) plays because a call failed or a plan could not be used, with the reason. Decisions
 * the design always leaves to the offline AI (mana payment, trigger order) never change it. Pure, tested.
 */
import type { AdvisorStatus } from '@commander-arena/ai';
import { failureWords, modelLabel } from '../../game/claude-host';

export interface ClaudeBadgeModel {
  readonly state: 'planning' | 'claude' | 'offline' | 'idle' | 'limit';
  readonly label: string;
  readonly detail: string;
}

export function claudeBadge(status: AdvisorStatus, planning: boolean): ClaudeBadgeModel {
  if (planning) {
    return { state: 'planning', label: 'Claude planning…', detail: 'Waiting for Claude’s answer.' };
  }
  switch (status.mode) {
    case 'idle':
      return { state: 'idle', label: 'Claude', detail: 'Claude has not made a plan yet.' };
    case 'claude':
      return {
        state: 'claude',
        label: `Claude · ${modelLabel(status.model)}`,
        detail: `Claude is playing: the opponent follows a plan made by ${modelLabel(status.model)}${status.role === 'escalation' ? ' (escalated: the turn may decide the game)' : ''}.`,
      };
    case 'limit':
      return {
        state: 'limit',
        label: 'Claude (call limit this turn)',
        detail: `Claude reached its limit of ${status.kind === 'plan' ? 'plans' : 'checks'} for this turn. The connection is fine: the plan in force stays, the built-in AI decides what it does not cover, and Claude plans again next turn.`,
      };
    case 'offline':
      return {
        state: 'offline',
        label: `Offline AI · ${failureWords(status.failure)}`,
        detail: `Claude is unavailable (${failureWords(status.failure)}): ${status.detail}. The offline AI is playing until Claude answers again.`,
      };
  }
}
