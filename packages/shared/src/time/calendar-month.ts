/**
 * Month grid of a calendar. Pure date arithmetic, no GNOME dependency.
 *
 * Like GNOME Shell's calendar, a month always spans six weeks so the calendar
 * keeps its height from one month to the next.
 */

export interface CalendarDay {
    /** Local date of the day. */
    date: Date;
    today: boolean;
    /** The day belongs to the month before or after the one shown. */
    otherMonth: boolean;
    weekend: boolean;
}

export interface CalendarWeek {
    /** ISO 8601 week number, taken from the Thursday of the row. */
    weekNumber: number;
    days: CalendarDay[];
}

const WEEKS_SHOWN = 6;
const DAYS_PER_WEEK = 7;
const THURSDAY = 4;

/** The day of a date, at midnight local time. */
export function dayOnly(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function sameDay(first: Date, second: Date): boolean {
    return first.getFullYear() === second.getFullYear() && first.getMonth() === second.getMonth() &&
        first.getDate() === second.getDate();
}

export function sameMonth(first: Date, second: Date): boolean {
    return first.getFullYear() === second.getFullYear() && first.getMonth() === second.getMonth();
}

/** ISO 8601 week number: week 1 is the week holding the first Thursday of the year. */
export function isoWeekNumber(date: Date): number {
    const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    // Move to the Thursday of the same ISO week, whose year is the week's year.
    day.setUTCDate(day.getUTCDate() + THURSDAY - (day.getUTCDay() || DAYS_PER_WEEK));
    const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
    return Math.ceil(((day.getTime() - yearStart) / 86400000 + 1) / DAYS_PER_WEEK);
}

/** Same day of another month; a day the month does not have becomes its last day. */
export function shiftMonth(date: Date, months: number): Date {
    const first = new Date(date.getFullYear(), date.getMonth() + months, 1);
    const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return new Date(first.getFullYear(), first.getMonth(), Math.min(date.getDate(), lastDay));
}

/** Days of the week in column order, 0 being Sunday. */
export function weekdaysFrom(weekStart: number): number[] {
    return Array.from({length: DAYS_PER_WEEK}, (_value, column) => (weekStart + column) % DAYS_PER_WEEK);
}

/**
 * Six weeks around the month of `shown`, starting on `weekStart` (0 for Sunday).
 * A month starting on the first day of the week gets a full week before it, as
 * in GNOME Shell, so short months stay centred in the grid.
 */
export function buildCalendarMonth(shown: Date, {weekStart, today}: {weekStart: number; today: Date}): CalendarWeek[] {
    const first = new Date(shown.getFullYear(), shown.getMonth(), 1);
    const daysToWeekStart = (DAYS_PER_WEEK + first.getDay() - weekStart) % DAYS_PER_WEEK;
    const padding = daysToWeekStart === 0 ? DAYS_PER_WEEK : 0;
    const cursor = new Date(first.getFullYear(), first.getMonth(), 1 - daysToWeekStart - padding);

    const weeks: CalendarWeek[] = [];
    for (let row = 0; row < WEEKS_SHOWN; row++) {
        const days: CalendarDay[] = [];
        let weekNumber = 0;
        for (let column = 0; column < DAYS_PER_WEEK; column++) {
            const date = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
            if (date.getDay() === THURSDAY)
                weekNumber = isoWeekNumber(date);
            days.push({
                date,
                today: sameDay(date, today),
                otherMonth: !sameMonth(date, first),
                weekend: date.getDay() === 0 || date.getDay() === 6,
            });
            cursor.setDate(cursor.getDate() + 1);
        }
        weeks.push({weekNumber, days});
    }
    return weeks;
}
