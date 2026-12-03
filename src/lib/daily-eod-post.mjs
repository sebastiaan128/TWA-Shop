import { AttachmentBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { fetchEodSnapshot, filterActiveSubs, resolveEodRoleId } from './eod-leaderboard.mjs';
import { renderBoard } from './legend-card.mjs';
import { legendDayButtonId, linkAccountUrl } from './legend-day-button.mjs';

const TWA_COLOR = 0x06b6d4;

// Titles identify our own posts, so each schedule only replaces its own
// message. Older text posts ("🏆 TWA Legend League · End of Day …") match too,
// so the first image post cleans those up.
const FINAL_TITLE = 'TWA Legend League · Final';
const LIVE_TITLE = 'TWA Legend League · Live';
const isFinalPost = (title) => /\bFinal\b/i.test(title || '');
const isLivePost = (title) => /Legend League/i.test(title || '') && !isFinalPost(title);

function buttons(dayKey) {
    return [new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(legendDayButtonId(dayKey))
            .setLabel('My day')
            .setEmoji('📊')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setURL(linkAccountUrl())
            .setLabel('Not on the board? Link your account')
            .setEmoji('🔗')
            .setStyle(ButtonStyle.Link),
    )];
}

// Line under the image: how many of the season's subs are on the board.
export function coverageLine(onBoard, roleSize, roleName) {
    if (!roleSize) return `${onBoard} on the board`;
    const who = roleName ? `${roleName} subs` : 'subs';
    const missing = Math.max(0, roleSize - onBoard);
    const tail = missing
        ? ` · ${missing} missing: link your CoC account on the site and you show up from the next update`
        : '';
    return `**${onBoard} of ${roleSize}** ${who} on the board${tail}`;
}

async function loadBoard(channel, { refresh, date }) {
    let data;
    try {
        data = await fetchEodSnapshot({ refresh, date });
    } catch (err) {
        return { error: `failed to fetch snapshot: ${err.message}` };
    }
    if (!data?.ok || !data.players?.length) return { error: 'no snapshot available yet' };

    try {
        const roleId = await resolveEodRoleId(channel.guild);
        const players = await filterActiveSubs(channel.guild, data.players, roleId);
        // Full member list once, for the "x of y subs" line. The bot has the
        // GuildMembers intent; the TWA server is small enough for this.
        await channel.guild.members.fetch();
        const role = channel.guild.roles.cache.get(roleId);
        return { data, players, roleName: role?.name || null, roleSize: role?.members.size || 0 };
    } catch (err) {
        return { error: `failed to fetch role members: ${err.message}` };
    }
}

async function recentOwnPosts(channel, match) {
    const recent = await channel.messages.fetch({ limit: 50 });
    return [...recent.values()].filter((m) =>
        m.author?.id === channel.client.user.id
        && m.embeds?.some((e) => match(e.title || ''))
    );
}

async function deleteAll(messages) {
    let deleted = 0;
    for (const m of messages) {
        try {
            await m.delete();
            deleted += 1;
        } catch { /* already gone */ }
    }
    return deleted;
}

function boardMessage({ title, png, line, dayKey }) {
    const file = new AttachmentBuilder(png, { name: 'legend-board.png' });
    const embed = new EmbedBuilder()
        .setColor(TWA_COLOR)
        .setTitle(title)
        .setDescription(line)
        .setImage('attachment://legend-board.png');
    return { embeds: [embed], files: [file], components: buttons(dayKey) };
}

async function fetchChannel(client, channelOverride) {
    const channelId = channelOverride || process.env.EOD_DAILY_CHANNEL_ID;
    if (!channelId) return { error: 'EOD_DAILY_CHANNEL_ID not set' };
    try {
        const channel = await client.channels.fetch(channelId);
        if (!channel?.isTextBased?.()) return { error: 'channel is not text-based' };
        return { channel, channelId };
    } catch (err) {
        return { error: `failed to fetch channel: ${err.message}` };
    }
}

// Yesterday's final standings, once a day. Replaces the previous final and
// clears the live board, which belonged to the day that just ended.
export async function postYesterdayLeaderboard(client, opts = {}) {
    const { channel, channelId, error } = await fetchChannel(client, opts.channelOverride);
    if (error) return { ok: false, reason: error };

    // Legend day rolls at 05:00 UTC: subtract 5h, then one calendar day.
    const legendNow = new Date(Date.now() - 5 * 60 * 60 * 1000);
    legendNow.setUTCDate(legendNow.getUTCDate() - 1);
    const date = opts.date || legendNow.toISOString().slice(0, 10);

    const board = await loadBoard(channel, { refresh: opts.refresh, date });
    if (board.error) return { ok: false, reason: board.error };
    if (!board.players.length) return { ok: false, reason: 'no active subs in snapshot' };

    let deleted = 0;
    try {
        deleted = await deleteAll(await recentOwnPosts(channel, (t) => isFinalPost(t) || isLivePost(t)));
    } catch (err) {
        console.warn('[eod:yesterday] could not prune old posts:', err.message);
    }

    try {
        const png = renderBoard({
            players: board.players,
            season: board.data,
            date: board.data.snapshotDate,
            roleName: board.roleName,
            mode: 'final',
        });
        await channel.send(boardMessage({
            title: FINAL_TITLE,
            png,
            line: coverageLine(board.players.length, board.roleSize, board.roleName),
            dayKey: board.data.snapshotDate,
        }));
        return { ok: true, snapshotDate: board.data.snapshotDate, count: board.players.length, channelId, deleted };
    } catch (err) {
        return { ok: false, reason: `failed to send: ${err.message}` };
    }
}

// Today's standings so far. One message, edited in place every hour; it is
// re-posted only when it would otherwise sit above today's final.
export async function postDailyLeaderboard(client, opts = {}) {
    const { channel, channelId, error } = await fetchChannel(client, opts.channelOverride);
    if (error) return { ok: false, reason: error };

    const board = await loadBoard(channel, { refresh: opts.refresh });
    if (board.error) return { ok: false, reason: board.error };
    if (!board.players.length) return { ok: false, reason: 'no active subs in snapshot' };

    const message = boardMessage({
        title: LIVE_TITLE,
        png: renderBoard({
            players: board.players,
            season: board.data,
            roleName: board.roleName,
            mode: 'live',
        }),
        line: coverageLine(board.players.length, board.roleSize, board.roleName),
        dayKey: 'live',
    });

    try {
        const own = await recentOwnPosts(channel, (t) => isFinalPost(t) || isLivePost(t));
        const lives = own.filter((m) => m.embeds.some((e) => isLivePost(e.title)));
        const newestFinal = own.find((m) => m.embeds.some((e) => isFinalPost(e.title)));
        const [current, ...stale] = lives; // newest first
        let deleted = await deleteAll(stale);
        if (current && (!newestFinal || current.createdTimestamp > newestFinal.createdTimestamp)) {
            await current.edit({ ...message, attachments: [] });
            return { ok: true, snapshotDate: board.data.snapshotDate, count: board.players.length, channelId, deleted, edited: true };
        }
        if (current) deleted += await deleteAll([current]);
        await channel.send(message);
        return { ok: true, snapshotDate: board.data.snapshotDate, count: board.players.length, channelId, deleted };
    } catch (err) {
        return { ok: false, reason: `failed to send: ${err.message}` };
    }
}

// Live board: every hour at :25, five minutes after the site's hourly poll
// (:20) has written fresh numbers. Skipped in the 05:xx hour: the legend day
// just rolled, the poll skips that hour too and the final follows at 05:30.
const LIVE_MINUTE_UTC = 25;

export function msUntilNextLive(now = new Date()) {
    const next = new Date(now);
    next.setUTCMinutes(LIVE_MINUTE_UTC, 0, 0);
    if (next <= now) next.setUTCHours(next.getUTCHours() + 1);
    return next - now;
}

export function startLiveEodScheduler(client) {
    const schedule = () => {
        const delay = msUntilNextLive();
        setTimeout(async () => {
            try {
                if (new Date().getUTCHours() === 5) {
                    console.log('[eod:live] skipped 05:xx (day just rolled, final follows)');
                } else {
                    const result = await postDailyLeaderboard(client, { refresh: true });
                    if (result.ok) console.log(`[eod:live] ${result.edited ? 'updated' : 'posted'} live board for ${result.snapshotDate} (${result.count} subs)`);
                    else console.log(`[eod:live] skipped: ${result.reason}`);
                }
            } catch (err) {
                console.error('[eod:live] unexpected error:', err);
            }
            schedule();
        }, delay);
    };
    schedule();
}

// Yesterday's final standings: once a day at 05:30 UTC, 30 min after the
// legend-day reset, once the 05:15 snapshot has filled in yesterday.
const YESTERDAY_POST_HOUR_UTC = 5;
const YESTERDAY_POST_MINUTE_UTC = 30;

function msUntilNextYesterdayPost(now = new Date()) {
    const next = new Date(now);
    next.setUTCHours(YESTERDAY_POST_HOUR_UTC, YESTERDAY_POST_MINUTE_UTC, 0, 0);
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
    return next - now;
}

export function startYesterdayEodScheduler(client) {
    const schedule = () => {
        const delay = msUntilNextYesterdayPost();
        const next = new Date(Date.now() + delay);
        console.log(`[eod:yesterday] next post scheduled at ${next.toISOString()}`);
        setTimeout(async () => {
            try {
                const result = await postYesterdayLeaderboard(client, { refresh: true });
                if (result.ok) {
                    console.log(`[eod:yesterday] posted final for ${result.snapshotDate} (${result.count} subs)`);
                } else {
                    console.log(`[eod:yesterday] skipped: ${result.reason}`);
                }
            } catch (err) {
                console.error('[eod:yesterday] unexpected error:', err);
            }
            schedule();
        }, delay);
    };
    schedule();
}
