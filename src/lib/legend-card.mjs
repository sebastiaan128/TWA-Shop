// Renders the sub-resets Legend League posts as PNG cards: the end-of-day
// board, the hourly live board and a player's own legend day. Drawn with
// @napi-rs/canvas and the bundled Inter font, so the image looks the same on
// Railway as on a laptop (no system fonts needed).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';

const FONT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/fonts');
const FAMILY = 'TWA Inter';
// DejaVu covers the symbols Clash names love (ϟ ☬ ↯ ✰ ★) that Inter lacks.
// Railway has no system fonts to fall back on, so without it those are boxes.
const FALLBACK = 'TWA DejaVu';
let fontsReady = false;
function ensureFonts() {
    if (fontsReady) return;
    for (const w of ['Regular', 'SemiBold', 'Bold', 'ExtraBold']) {
        GlobalFonts.registerFromPath(path.join(FONT_DIR, `Inter-${w}.ttf`), FAMILY);
    }
    GlobalFonts.registerFromPath(path.join(FONT_DIR, 'DejaVuSans.ttf'), FALLBACK);
    GlobalFonts.registerFromPath(path.join(FONT_DIR, 'DejaVuSans-Bold.ttf'), FALLBACK);
    fontsReady = true;
}

const C = {
    bgTop: '#0b1220',
    bgBottom: '#0a1a24',
    edge: '#1d2b38',
    text: '#e6edf3',
    sub: '#8aa0b4',
    dim: '#6b8196',
    faint: '#4b5d6e',
    accent: '#22d3ee',
    accent2: '#a78bfa',
    up: '#34d399',
    down: '#f87171',
    gold: '#facc15',
    silver: '#cbd5e1',
    bronze: '#f59e0b',
    zebra: 'rgba(255,255,255,0.03)',
    thBg: '#94a3b8',
    starOff: '#33414f',
};

const W = 640;
const PAD = 24;
const SCALE = 2;

const font = (size, weight = 400) => `${weight} ${size}px "${FAMILY}", "${FALLBACK}"`;

// Zero-width joiners, variation selector 16 and the combining-mark blocks
// that "Zalgo" names stack on letters.
const DROP_RANGES = [
    [0x200b, 0x200d],
    [0xfe0f, 0xfe0f],
    [0x0300, 0x036f],
    [0x1ab0, 0x1aff],
    [0x1dc0, 0x1dff],
    [0x20d0, 0x20ff],
    [0xfe20, 0xfe2f],
];
const dropped = (ch) => {
    const c = ch.codePointAt(0);
    return DROP_RANGES.some(([a, b]) => c >= a && c <= b);
};

// Clash names are full of decoration: emoji, zero-width joiners, "𝖀𝖓𝖇𝖔𝖙𝖍𝖊𝖗𝖊𝖉"
// maths letters and stacked combining marks. NFKC folds the maths letters to
// plain ones; the rest is dropped so a row never renders as boxes.
export function cleanName(raw) {
    return [...String(raw || '').normalize('NFKC').replace(/\p{Extended_Pictographic}/gu, '')]
        .filter((ch) => !dropped(ch))
        .join('')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function fit(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
    return t + '…';
}

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
}

function background(ctx, h) {
    const g = ctx.createLinearGradient(0, 0, W, h);
    g.addColorStop(0, C.bgTop);
    g.addColorStop(1, C.bgBottom);
    roundRect(ctx, 0, 0, W, h, 14);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 1;
    roundRect(ctx, 0.5, 0.5, W - 1, h - 1, 14);
    ctx.stroke();
}

function header(ctx, { title, accent, subtitle, rightBig, rightSmall, live = false }) {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = font(22, 800);
    ctx.fillStyle = C.text;
    ctx.fillText(title, PAD, 44);
    if (accent) {
        const tw = ctx.measureText(title).width;
        ctx.fillStyle = C.accent;
        ctx.fillText(` · ${accent}`, PAD + tw, 44);
    }
    ctx.font = font(13, 400);
    ctx.fillStyle = C.sub;
    ctx.fillText(subtitle, PAD, 64);

    ctx.textAlign = 'right';
    if (live) {
        ctx.font = font(12, 700);
        ctx.fillStyle = C.up;
        ctx.fillText('LIVE', W - PAD, 42);
        const lw = ctx.measureText('LIVE').width;
        ctx.beginPath();
        ctx.arc(W - PAD - lw - 9, 38, 4, 0, Math.PI * 2);
        ctx.fill();
    } else if (rightBig) {
        ctx.font = font(22, 800);
        ctx.fillStyle = C.text;
        ctx.fillText(rightBig, W - PAD, 44);
    }
    if (rightSmall) {
        ctx.font = font(13, 400);
        ctx.fillStyle = C.sub;
        ctx.fillText(rightSmall, W - PAD, 64);
    }
}

function progressBar(ctx, y, fraction) {
    const w = W - PAD * 2;
    roundRect(ctx, PAD, y, w, 6, 3);
    ctx.fillStyle = C.edge;
    ctx.fill();
    const f = Math.max(0, Math.min(1, fraction || 0));
    if (f > 0) {
        const g = ctx.createLinearGradient(PAD, 0, PAD + w * f, 0);
        g.addColorStop(0, '#06b6d4');
        g.addColorStop(1, C.accent2);
        roundRect(ctx, PAD, y, Math.max(6, w * f), 6, 3);
        ctx.fillStyle = g;
        ctx.fill();
    }
}

function footer(ctx, y, left, right) {
    ctx.font = font(11, 400);
    ctx.fillStyle = C.dim;
    ctx.textAlign = 'left';
    ctx.fillText(left, PAD, y);
    ctx.textAlign = 'right';
    ctx.fillText(right, W - PAD, y);
}

// Number with a small superscript hit count, right-aligned at x.
function valueWithCount(ctx, x, y, text, count, color, est) {
    ctx.textAlign = 'right';
    let right = x;
    if (typeof count === 'number') {
        ctx.font = font(9, 600);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.7;
        ctx.fillText(String(count), right, y - 5);
        ctx.globalAlpha = 1;
        right -= ctx.measureText(String(count)).width + 2;
    }
    ctx.font = font(13, est ? 400 : 600);
    ctx.fillStyle = color;
    ctx.fillText(text, right, y);
}

const COL = {
    rank: PAD + 14,
    move: PAD + 44,
    name: PAD + 64,
    th: 352,
    trophies: 440,
    gain: 512,
    loss: 576,
    net: W - PAD,
};
const ROW_H = 30;
const TABLE_TOP = 112;

// Rows for the board: rank, movement vs the start of the day, name, TH,
// trophies, gross gain/loss with hit counts and the day's net.
export function boardRows(players) {
    const sorted = [...players].sort((a, b) => (b.trophies ?? 0) - (a.trophies ?? 0));
    const start = sorted
        .filter((p) => typeof p.todayDelta === 'number')
        .map((p) => ({ tag: p.tag, t: (p.trophies ?? 0) - p.todayDelta }))
        .sort((a, b) => b.t - a.t);
    const startRank = new Map(start.map((s, i) => [s.tag, i + 1]));
    return sorted.map((p, i) => {
        const rank = i + 1;
        const before = startRank.get(p.tag);
        const gain = typeof p.dailyGain === 'number' ? p.dailyGain : null;
        const loss = typeof p.dailyLoss === 'number' ? p.dailyLoss : null;
        return {
            tag: p.tag,
            rank,
            move: before ? before - rank : null,
            name: cleanName(p.name) || p.tag,
            th: p.townHallLevel ?? null,
            trophies: p.trophies ?? 0,
            gain,
            attacks: gain > 0 ? p.attackCount ?? null : null,
            gainEstimated: !!p.gainEstimated,
            loss,
            defenses: loss > 0 ? p.lostDefenseCount ?? null : null,
            lossEstimated: !!p.lossEstimated,
            net: typeof p.todayDelta === 'number' ? p.todayDelta : null,
        };
    });
}

function drawBoardRows(ctx, rows) {
    ctx.font = font(10, 700);
    ctx.fillStyle = C.dim;
    ctx.textAlign = 'left';
    const hy = TABLE_TOP - 8;
    ctx.fillText('#', COL.rank - 4, hy);
    ctx.fillText('NAME', COL.name, hy);
    ctx.textAlign = 'center';
    ctx.fillText('TH', COL.th + 15, hy);
    ctx.textAlign = 'right';
    ctx.fillText('TROPHIES', COL.trophies, hy);
    ctx.fillText('GAIN', COL.gain, hy);
    ctx.fillText('LOSS', COL.loss, hy);
    ctx.fillText('NET', COL.net, hy);

    rows.forEach((r, i) => {
        const top = TABLE_TOP + i * ROW_H;
        const mid = top + ROW_H / 2;
        const base = mid + 4.5;
        if (r.rank === 1) {
            const g = ctx.createLinearGradient(PAD, 0, W - PAD, 0);
            g.addColorStop(0, 'rgba(250,204,21,0.16)');
            g.addColorStop(1, 'rgba(250,204,21,0)');
            roundRect(ctx, PAD - 6, top + 2, W - PAD * 2 + 12, ROW_H - 4, 6);
            ctx.fillStyle = g;
            ctx.fill();
        } else if (i % 2 === 1) {
            roundRect(ctx, PAD - 6, top + 2, W - PAD * 2 + 12, ROW_H - 4, 6);
            ctx.fillStyle = C.zebra;
            ctx.fill();
        }

        ctx.textAlign = 'center';
        ctx.font = font(13, 800);
        ctx.fillStyle = r.rank === 1 ? C.gold : r.rank === 2 ? C.silver : r.rank === 3 ? C.bronze : C.sub;
        ctx.fillText(String(r.rank), COL.rank, base);

        ctx.font = font(10, 700);
        if (r.move == null) {
            ctx.fillStyle = C.faint;
            ctx.fillText('new', COL.move, base - 1);
        } else if (r.move > 0) {
            ctx.fillStyle = C.up;
            ctx.fillText(`▲${r.move}`, COL.move, base - 1);
        } else if (r.move < 0) {
            ctx.fillStyle = C.down;
            ctx.fillText(`▼${-r.move}`, COL.move, base - 1);
        } else {
            ctx.fillStyle = C.faint;
            ctx.fillText('–', COL.move, base - 1);
        }

        ctx.textAlign = 'left';
        ctx.font = font(13, 600);
        ctx.fillStyle = C.text;
        ctx.fillText(fit(ctx, r.name, COL.th - COL.name - 10), COL.name, base);

        if (r.th) {
            roundRect(ctx, COL.th, mid - 8, 30, 16, 4);
            ctx.fillStyle = C.thBg;
            ctx.fill();
            ctx.font = font(10, 700);
            ctx.fillStyle = C.bgTop;
            ctx.textAlign = 'center';
            ctx.fillText(String(r.th), COL.th + 15, mid + 3.5);
        }

        ctx.textAlign = 'right';
        ctx.font = font(13, 800);
        ctx.fillStyle = C.text;
        ctx.fillText(String(r.trophies), COL.trophies, base);

        if (r.gain > 0) valueWithCount(ctx, COL.gain, base, `${r.gainEstimated ? '~' : '+'}${r.gain}`, r.attacks, C.up, r.gainEstimated);
        else { ctx.font = font(13, 400); ctx.fillStyle = C.faint; ctx.fillText('–', COL.gain, base); }
        if (r.loss > 0) valueWithCount(ctx, COL.loss, base, `${r.lossEstimated ? '~' : '−'}${r.loss}`, r.defenses, C.down, r.lossEstimated);
        else { ctx.font = font(13, 400); ctx.fillStyle = C.faint; ctx.fillText('–', COL.loss, base); }

        ctx.font = font(13, 700);
        if (r.net == null) { ctx.fillStyle = C.faint; ctx.fillText('–', COL.net, base); }
        else {
            ctx.fillStyle = r.net >= 0 ? C.up : C.down;
            ctx.fillText(`${r.net > 0 ? '+' : r.net < 0 ? '−' : ''}${Math.abs(r.net)}`, COL.net, base);
        }
    });
}

function seasonText(season) {
    const { dayInSeason, seasonLength } = season || {};
    if (!dayInSeason || !seasonLength) return { big: null, small: null, fraction: 0 };
    const left = seasonLength - dayInSeason;
    return {
        big: `Day ${dayInSeason}/${seasonLength}`,
        small: left === 0 ? 'last day' : `${left} day${left === 1 ? '' : 's'} left`,
        fraction: dayInSeason / seasonLength,
    };
}

function toPng(canvas) {
    return canvas.toBuffer('image/png');
}

/**
 * End-of-day ("Final") or live board.
 * @param {object} o
 * @param {Array} o.players   leaderboard players already filtered to the season role
 * @param {object} o.season   { dayInSeason, seasonLength }
 * @param {string} o.date     legend day, YYYY-MM-DD
 * @param {string} o.roleName e.g. "LL December 2026"
 * @param {'final'|'live'} o.mode
 * @param {Date} [o.now]
 */
export function renderBoard({ players, season, date, roleName, mode = 'final', now = new Date() }) {
    ensureFonts();
    const rows = boardRows(players);
    const h = TABLE_TOP + Math.max(1, rows.length) * ROW_H + 40;
    const canvas = createCanvas(W * SCALE, h * SCALE);
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);
    background(ctx, h);

    const s = seasonText(season);
    if (mode === 'live') {
        header(ctx, {
            title: s.big ? `Legend Day ${season.dayInSeason}` : 'Legend Day',
            accent: 'Live',
            subtitle: `${roleName || 'TWA Legend League'} · resets in ${untilReset(now)}`,
            rightSmall: s.small,
            live: true,
        });
    } else {
        header(ctx, {
            title: 'TWA Legend League',
            accent: 'Final',
            subtitle: [roleName, date].filter(Boolean).join(' · '),
            rightBig: s.big,
            rightSmall: s.small,
        });
    }
    progressBar(ctx, 80, s.fraction);

    if (rows.length) drawBoardRows(ctx, rows);
    else {
        ctx.font = font(13, 400);
        ctx.fillStyle = C.sub;
        ctx.textAlign = 'left';
        ctx.fillText('No subs on the board yet.', PAD, TABLE_TOP + 18);
    }

    const left = mode === 'live'
        ? 'Small number = hits · ~ = estimate until the battle log catches up'
        : 'Small number = hits · ▲▼ = places vs start of the day';
    const right = mode === 'live' ? `updated ${hhmm(now)} UTC` : 'twabases.com';
    footer(ctx, h - 16, left, right);
    return toPng(canvas);
}

function hhmm(d) {
    return d.toISOString().slice(11, 16);
}

// Legend days roll over at 05:00 UTC.
export function untilReset(now = new Date()) {
    const next = new Date(now);
    next.setUTCHours(5, 0, 0, 0);
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
    const mins = Math.round((next - now) / 60000);
    return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

function stars(ctx, x, y, n) {
    ctx.font = font(12, 400);
    ctx.textAlign = 'left';
    for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < n ? C.gold : C.starOff;
        ctx.fillText('★', x + i * 13, y);
    }
}

/**
 * One player's legend day: totals plus every attack and defense.
 * @param {object} o
 * @param {object} o.player  leaderboard row (name, trophies, todayDelta, dailyGain, …)
 * @param {number} o.rank    place among the season's subs
 * @param {Array}  o.hits    [{ attack, stars, pct, change }]
 * @param {object} o.season
 * @param {boolean} o.live
 * @param {string} [o.updatedAt]
 */
export function renderDay({ player, rank, hits = [], season, live = false, updatedAt = null }) {
    ensureFonts();
    const attacks = hits.filter((h) => h.attack);
    const defenses = hits.filter((h) => !h.attack);
    const listRows = Math.max(attacks.length, defenses.length, 1);
    const LIST_TOP = 168;
    const HIT_H = 26;
    const h = LIST_TOP + listRows * HIT_H + 44;
    const canvas = createCanvas(W * SCALE, h * SCALE);
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);
    background(ctx, h);

    const name = cleanName(player.name) || player.tag;
    const bits = [
        season?.dayInSeason ? `Legend Day ${season.dayInSeason}` : null,
        player.townHallLevel ? `TH${player.townHallLevel}` : null,
        rank ? `#${rank} in TWA` : null,
        live ? 'live' : 'final',
    ].filter(Boolean);
    ctx.font = font(22, 800);
    header(ctx, {
        title: fit(ctx, name, W - PAD * 2 - 120),
        subtitle: bits.join(' · '),
        rightBig: String(player.trophies ?? '–'),
        rightSmall: 'trophies',
    });

    const net = typeof player.todayDelta === 'number' ? player.todayDelta : null;
    const start = net != null ? (player.trophies ?? 0) - net : null;
    const boxes = [
        ['START', start != null ? String(start) : '–', C.text],
        ['OFFENSE', typeof player.dailyGain === 'number' ? `+${player.dailyGain}` : '–', C.up],
        ['DEFENSE', typeof player.dailyLoss === 'number' ? `−${player.dailyLoss}` : '–', C.down],
        ['NET', net != null ? `${net > 0 ? '+' : net < 0 ? '−' : ''}${Math.abs(net)}` : '–', net != null && net < 0 ? C.down : C.up],
    ];
    const gap = 10;
    const bw = (W - PAD * 2 - gap * 3) / 4;
    boxes.forEach(([label, value, color], i) => {
        const x = PAD + i * (bw + gap);
        roundRect(ctx, x, 84, bw, 50, 8);
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.font = font(10, 700);
        ctx.fillStyle = C.dim;
        ctx.fillText(label, x + 10, 101);
        ctx.font = font(18, 800);
        ctx.fillStyle = color;
        ctx.fillText(value, x + 10, 124);
    });

    const colW = (W - PAD * 2 - 16) / 2;
    const cols = [[PAD, 'ATTACKS', attacks, C.up], [PAD + colW + 16, 'DEFENSES', defenses, C.down]];
    for (const [x, label, list, color] of cols) {
        ctx.font = font(10, 700);
        ctx.fillStyle = C.dim;
        ctx.textAlign = 'left';
        ctx.fillText(label, x, LIST_TOP - 6);
        if (!list.length) {
            ctx.font = font(12, 400);
            ctx.fillStyle = C.faint;
            ctx.fillText(live ? 'None in the battle log yet' : 'None', x + 6, LIST_TOP + 17);
            continue;
        }
        list.forEach((b, i) => {
            const top = LIST_TOP + i * HIT_H;
            const base = top + 17;
            if (i % 2 === 0) {
                roundRect(ctx, x, top, colW, HIT_H - 2, 5);
                ctx.fillStyle = C.zebra;
                ctx.fill();
            }
            ctx.font = font(12, 400);
            ctx.fillStyle = C.dim;
            ctx.textAlign = 'left';
            ctx.fillText(String(i + 1), x + 8, base);
            stars(ctx, x + 28, base, b.stars || 0);
            ctx.font = font(12, 400);
            ctx.fillStyle = C.text;
            ctx.fillText(`${b.pct ?? 0}%`, x + 80, base);
            ctx.textAlign = 'right';
            ctx.font = font(12, 700);
            ctx.fillStyle = b.change ? color : C.faint;
            const sign = b.change ? (b.attack ? '+' : '−') : '';
            ctx.fillText(`${sign}${b.change || 0}`, x + colW - 8, base);
        });
    }

    const avg = (list) => (list.length ? Math.round(list.reduce((s, b) => s + (b.change || 0), 0) / list.length) : null);
    const a = avg(attacks);
    const d = avg(defenses);
    const left = [a != null ? `avg +${a} per attack` : null, d != null ? `−${d} per defense` : null].filter(Boolean).join(' · ')
        || 'Hits appear once CoC shows them in the battle log';
    const right = updatedAt ? `updated ${hhmm(new Date(updatedAt))} UTC` : 'twabases.com';
    footer(ctx, h - 16, left, right);
    return toPng(canvas);
}
