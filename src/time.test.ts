import { describe, expect, it } from 'vitest';
import type { Row } from './backend';
import { periodOf, shiftsFrom, totals, trustPunches, DEFAULT_SETTINGS } from './time';

const H = 3600_000;
const at = (day: string, hm: string) => new Date(`${day}T${hm}:00`).toISOString();
const punch = (Kind: string, day: string, hm: string, extra: Partial<Row> = {}): Row =>
  ({ Key: `${Kind}${day}${hm}`, PersonEmail: 'amy@iba.org', Kind, Day: day, Inside: 1, Method: 'gps', _created: at(day, hm), _modified: at(day, hm), ...extra });

describe('shiftsFrom', () => {
  it('takes a break out of worked time', () => {
    const [s] = shiftsFrom([punch('in', '2026-11-09', '08:00'), punch('break_start', '2026-11-09', '12:00'),
      punch('break_end', '2026-11-09', '12:30'), punch('out', '2026-11-09', '16:00')]);
    expect(s.worked).toBe(7.5 * H);
    expect(s.flags).toEqual([]);
  });

  it('counts nothing for a forgotten clock-out once the next clock-in comes', () => {
    const shifts = shiftsFrom([punch('in', '2026-11-09', '08:00'), punch('in', '2026-11-10', '08:00'), punch('out', '2026-11-10', '12:00')]);
    expect(shifts.map((s) => s.worked)).toEqual([0, 4 * H]);
    expect(shifts[0].flags).toContain('missing-out');
  });

  it('ends a break left open at the clock-out and flags it', () => {
    const [s] = shiftsFrom([punch('in', '2026-11-09', '08:00'), punch('break_start', '2026-11-09', '12:00'), punch('out', '2026-11-09', '13:00')]);
    expect(s.worked).toBe(4 * H);
    expect(s.flags).toContain('open-break');
  });

  it('stops counting an open shift after 16 hours', () => {
    const p = punch('in', '2026-11-09', '08:00');
    const now = new Date(p._created).getTime();
    expect(shiftsFrom([p], now + 2 * H)[0].worked).toBe(2 * H);
    const stale = shiftsFrom([p], now + 17 * H)[0];
    expect(stale.worked).toBe(0);
    expect(stale.flags).toContain('missing-out');
  });

  it('ignores voided punches', () => {
    const [s] = shiftsFrom([punch('in', '2026-11-09', '08:00'), punch('out', '2026-11-09', '10:00', { Voided: 1 }), punch('out', '2026-11-09', '12:00')]);
    expect(s.worked).toBe(4 * H);
  });
});

describe('totals', () => {
  it('splits a two-week period into its two weeks', () => {
    const period = periodOf('2026-11-12', DEFAULT_SETTINGS);
    expect(period.start).toBe('2026-11-08');
    expect(period.days).toHaveLength(14);
    const shifts = shiftsFrom([punch('in', '2026-11-09', '08:00'), punch('out', '2026-11-09', '12:00'),
      punch('in', '2026-11-17', '08:00'), punch('out', '2026-11-17', '10:00')]);
    const t = totals(shifts, period);
    expect(t.weeks).toEqual([4 * H, 2 * H]);
    expect(t.total).toBe(6 * H);
  });
});

describe('trustPunches', () => {
  const admins = new Set(['boss@iba.org']);
  const mine = { _createdBy: 'amy@iba.org' };

  it('leaves a normal app punch alone', () => {
    const p = punch('in', '2026-11-09', '08:00', mine);
    expect(trustPunches([p], admins)[0]).toEqual(p);
  });

  it('drops a time a staff member typed in and flags the shift', () => {
    const p = punch('in', '2026-11-09', '08:00', { ...mine, At: at('2026-11-09', '06:00') });
    const [r] = trustPunches([p], admins);
    expect(r.At).toBeUndefined();
    expect(shiftsFrom([r])[0].flags).toContain('forged');
  });

  it('keeps a time an admin moved', () => {
    const p = punch('in', '2026-11-09', '08:00', { ...mine, At: at('2026-11-09', '07:30'), _modifiedBy: 'boss@iba.org' });
    expect(trustPunches([p], admins)[0].At).toBe(p.At);
  });

  it('puts a punch made under a coworker\'s name back on its maker', () => {
    const p = punch('in', '2026-11-09', '08:00', { _createdBy: 'bob@iba.org' });
    const [r] = trustPunches([p], admins);
    expect(r.PersonEmail).toBe('bob@iba.org');
    expect(r._forged).toBe(true);
  });

  it('moves a punch filed under the wrong day back to the day it happened', () => {
    const p = punch('in', '2026-11-09', '08:00', { ...mine, Day: '2026-11-16' });
    expect(trustPunches([p], admins)[0].Day).toBe('2026-11-09');
  });

  it('trusts punches an admin created, and rows with no known maker', () => {
    const a = punch('in', '2026-11-09', '08:00', { _createdBy: 'boss@iba.org', At: at('2026-11-09', '07:00'), Method: 'admin' });
    const demo = punch('in', '2026-11-09', '08:00', { At: at('2026-11-09', '07:00') });
    expect(trustPunches([a, demo], admins)).toEqual([a, demo]);
  });
});
