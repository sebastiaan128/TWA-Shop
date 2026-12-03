import { describe, it, expect } from 'vitest';
import { boardRows, cleanName, renderBoard, renderDay, untilReset } from './legend-card.mjs';
import { coverageLine } from './daily-eod-post.mjs';
import { isLegendDayId, legendDayButtonId, parseLegendDayId } from './legend-day-button.mjs';

const PNG = [0x89, 0x50, 0x4e, 0x47];
const p = (tag, trophies, todayDelta, extra = {}) => ({ tag, name: tag, trophies, todayDelta, ...extra });

describe('cleanName', () => {
    it('folds maths letters and drops emoji and stacked marks', () => {
        expect(cleanName('\u{1D580}\u{1D593}\u{1D587}\u{1D594}\u{1D599}\u{1D58D}\u{1D58A}\u{1D597}\u{1D58A}\u{1D589}')).toBe('Unbothered');
        expect(cleanName('Ren❤️Shubby❤️PG')).toBe('RenShubbyPG');
        expect(cleanName('✰t͜͡i͜͡n͜͡y͜͡✰')).toBe('✰tiny✰');
        expect(cleanName('TW  ThijZ')).toBe('TW ThijZ');
    });
});

describe('boardRows', () => {
    it('ranks by trophies and moves against the start of the day', () => {
        const rows = boardRows([
            p('#A', 5000, -50), // started 5050: 1st, ends 2nd
            p('#B', 5040, 40), // started 5000: 2nd, ends 1st
            p('#C', 4900, null), // no start known
        ]);
        expect(rows.map((r) => [r.tag, r.rank, r.move])).toEqual([
            ['#B', 1, 1],
            ['#A', 2, -1],
            ['#C', 3, null],
        ]);
    });

    it('only shows hit counts next to a non-zero gain or loss', () => {
        const [r] = boardRows([p('#A', 5000, 0, { dailyGain: 0, attackCount: 3, dailyLoss: 30, lostDefenseCount: 1 })]);
        expect(r.attacks).toBeNull();
        expect(r.defenses).toBe(1);
    });
});

describe('untilReset', () => {
    it('counts down to 05:00 UTC', () => {
        expect(untilReset(new Date('2026-12-02T14:25:00Z'))).toBe('14h 35m');
        expect(untilReset(new Date('2026-12-02T04:30:00Z'))).toBe('0h 30m');
        expect(untilReset(new Date('2026-12-02T05:00:00Z'))).toBe('24h 00m');
    });
});

describe('coverageLine', () => {
    it('says how many subs are missing', () => {
        expect(coverageLine(10, 33, 'LL December 2026')).toMatch(/^\*\*10 of 33\*\* LL December 2026 subs on the board · 23 missing/);
        expect(coverageLine(5, 5, 'LL December 2026')).toBe('**5 of 5** LL December 2026 subs on the board');
        expect(coverageLine(4, 0, null)).toBe('4 on the board');
    });
});

describe('legend day button ids', () => {
    it('round-trips a final day and live', () => {
        expect(parseLegendDayId(legendDayButtonId('2026-12-01'))).toEqual({ live: false, date: '2026-12-01' });
        expect(parseLegendDayId(legendDayButtonId('live'))).toEqual({ live: true, date: null });
        expect(parseLegendDayId('legend_day:nope')).toBeNull();
        expect(isLegendDayId('base_open:x')).toBe(false);
    });
});

describe('rendering', () => {
    it('renders the final, live and day cards as PNG', () => {
        const players = [p('#A', 5040, 40, { dailyGain: 120, attackCount: 3, dailyLoss: 80, lostDefenseCount: 3, townHallLevel: 17 })];
        const season = { dayInSeason: 10, seasonLength: 28 };
        for (const mode of ['final', 'live']) {
            const png = renderBoard({ players, season, date: '2026-12-02', roleName: 'LL December 2026', mode });
            expect([...png.subarray(0, 4)]).toEqual(PNG);
        }
        const day = renderDay({
            player: players[0],
            rank: 1,
            season,
            hits: [{ attack: true, stars: 3, pct: 100, change: 40 }, { attack: false, stars: 0, pct: 8, change: 0 }],
        });
        expect([...day.subarray(0, 4)]).toEqual(PNG);
        expect([...renderBoard({ players: [], season: {} }).subarray(0, 4)]).toEqual(PNG);
    });
});
