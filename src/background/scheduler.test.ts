import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../storage/settings';
import type { AgentSettings } from '../types';
import {
  computeNextAlarmUtcMs,
  evaluateScheduleDecision,
  getZonedParts,
  zonedTimeToUtcMs,
} from './scheduler';

function makeSettings(overrides: Partial<AgentSettings> = {}): AgentSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...overrides,
  };
}

describe('Africa/Lagos timezone scheduler', () => {
  it('converts Africa/Lagos (UTC+1) 09:00 AM to exact 08:00:00Z UTC', () => {
    // Tuesday Dec 15, 2026 at 09:00 Africa/Lagos -> 08:00 UTC
    const utcMs = zonedTimeToUtcMs(2026, 12, 15, 9, 0, 'Africa/Lagos');
    expect(new Date(utcMs).toISOString()).toBe('2026-12-15T08:00:00.000Z');

    const parts = getZonedParts(new Date(utcMs), 'Africa/Lagos');
    expect(parts.dateStr).toBe('2026-12-15');
    expect(parts.hour).toBe(9);
    expect(parts.minute).toBe(0);
    expect(parts.weekday).toBe(2); // Tuesday
  });

  it('does nothing when Chrome opens at 7:00 AM Lagos and schedules 9:00 AM today', () => {
    const settings = makeSettings();
    const sevenAmLagos = new Date('2026-12-15T06:00:00.000Z'); // 07:00 WAT

    const decision = evaluateScheduleDecision(settings, sevenAmLagos);
    expect(decision.action).toBe('before_window');
    expect(decision.nextAlarmUtcMs).toBe(Date.parse('2026-12-15T08:00:00.000Z'));
  });

  it('triggers workflow when Chrome is open at 9:00 AM Lagos', () => {
    const settings = makeSettings();
    const nineAmLagos = new Date('2026-12-15T08:00:00.000Z'); // 09:00 WAT (Tue)

    const decision = evaluateScheduleDecision(settings, nineAmLagos);
    expect(decision.action).toBe('trigger_now');
    if (decision.action === 'trigger_now') {
      expect(decision.todayDateStr).toBe('2026-12-15');
      expect(decision.isMissedRecovery).toBe(false);
      // Next alarm should be Wednesday Dec 16, 09:00 WAT = 08:00 UTC
      expect(decision.nextAlarmUtcMs).toBe(Date.parse('2026-12-16T08:00:00.000Z'));
    }
  });

  it('triggers workflow when Chrome opens at 9:15 AM Lagos (within 30m grace window)', () => {
    const settings = makeSettings({ graceWindowMinutes: 30 });
    const nineFifteenLagos = new Date('2026-12-15T08:15:00.000Z'); // 09:15 WAT

    const decision = evaluateScheduleDecision(settings, nineFifteenLagos);
    expect(decision.action).toBe('trigger_now');
  });

  it('skips missed session when Chrome opens at 11:00 AM Lagos with skipMissedSessions=true', () => {
    const settings = makeSettings({ skipMissedSessions: true, graceWindowMinutes: 30 });
    const elevenAmLagos = new Date('2026-12-15T10:00:00.000Z'); // 11:00 WAT

    const decision = evaluateScheduleDecision(settings, elevenAmLagos);
    expect(decision.action).toBe('skip_missed');
    expect(decision.nextAlarmUtcMs).toBe(Date.parse('2026-12-16T08:00:00.000Z'));
  });

  it('recovers missed session at 11:00 AM Lagos when skipMissedSessions=false', () => {
    const settings = makeSettings({ skipMissedSessions: false, graceWindowMinutes: 30 });
    const elevenAmLagos = new Date('2026-12-15T10:00:00.000Z'); // 11:00 WAT

    const decision = evaluateScheduleDecision(settings, elevenAmLagos);
    expect(decision.action).toBe('trigger_now');
    if (decision.action === 'trigger_now') {
      expect(decision.isMissedRecovery).toBe(true);
    }
  });

  it('does nothing if user already posted today', () => {
    const settings = makeSettings({ lastCompletedDate: '2026-12-15' });
    const nineAmLagos = new Date('2026-12-15T08:00:00.000Z');

    const decision = evaluateScheduleDecision(settings, nineAmLagos);
    expect(decision.action).toBe('already_completed');
    expect(decision.nextAlarmUtcMs).toBe(Date.parse('2026-12-16T08:00:00.000Z'));
  });

  it('does nothing if automation is disabled', () => {
    const settings = makeSettings({ enabled: false });
    const nineAmLagos = new Date('2026-12-15T08:00:00.000Z');

    const decision = evaluateScheduleDecision(settings, nineAmLagos);
    expect(decision.action).toBe('disabled');
    expect(decision.nextAlarmUtcMs).toBeNull();
  });

  it('skips Saturday and schedules Monday 9:00 AM Lagos', () => {
    const settings = makeSettings();
    // Saturday Dec 19, 2026 at 09:00 WAT (08:00 UTC)
    const satNineAmLagos = new Date('2026-12-19T08:00:00.000Z');

    const decision = evaluateScheduleDecision(settings, satNineAmLagos);
    expect(decision.action).toBe('inactive_day');
    // Monday Dec 21, 2026 at 09:00 WAT -> 08:00 UTC
    expect(decision.nextAlarmUtcMs).toBe(Date.parse('2026-12-21T08:00:00.000Z'));
  });

  it('recalculates alarm to 4:00 PM same day when user updates schedule mid-morning', () => {
    const settings = makeSettings({ activationTime: '16:00' });
    const tenAmLagos = new Date('2026-12-15T09:00:00.000Z'); // 10:00 WAT

    const nextMs = computeNextAlarmUtcMs(settings, tenAmLagos);
    expect(new Date(nextMs!).toISOString()).toBe('2026-12-15T15:00:00.000Z'); // 16:00 WAT
  });
});
