import { describe, expect, it } from 'vitest';
import { buildCalendarMonth, dayOnly, isoWeekNumber, sameDay, shiftMonth, weekdaysFrom } from './calendar-month.js';

describe('calendar month', () => {
  it('keeps the day of a date at midnight', () => {
    expect(dayOnly(new Date(2026, 4, 17, 13, 45)).getTime()).toBe(new Date(2026, 4, 17).getTime());
    expect(sameDay(new Date(2026, 4, 17, 1), new Date(2026, 4, 17, 23))).toBe(true);
  });

  it('shifts a month and clamps the day to the last day of the target month', () => {
    expect(shiftMonth(new Date(2026, 0, 31), 1).getDate()).toBe(28);
    expect(shiftMonth(new Date(2026, 0, 15), -1).getMonth()).toBe(11);
  });

  it('lists the weekdays from a week start', () => {
    expect(weekdaysFrom(1)).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it('computes ISO week numbers, including the year boundary', () => {
    expect(isoWeekNumber(new Date(2026, 0, 1))).toBe(1);
    expect(isoWeekNumber(new Date(2021, 0, 3))).toBe(53);
  });

  it('builds six weeks with the shown month and today marked', () => {
    const today = new Date(2026, 4, 17);
    const weeks = buildCalendarMonth(new Date(2026, 4, 1), { weekStart: 1, today });
    expect(weeks).toHaveLength(6);
    expect(weeks.every(week => week.days.length === 7)).toBe(true);
    const marked = weeks.flatMap(week => week.days).filter(day => day.today);
    expect(marked).toHaveLength(1);
    expect(sameDay(marked[0]!.date, today)).toBe(true);
    expect(weeks[0]!.days[0]!.otherMonth).toBe(true);
  });
});
