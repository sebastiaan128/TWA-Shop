// "My day" button under the sub-resets boards: shows the clicker, privately,
// their own legend day with every attack and defense.
import { AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } from 'discord.js';
import { fetchEodSnapshot, filterActiveSubs, resolveEodRoleId } from './eod-leaderboard.mjs';
import { renderDay } from './legend-card.mjs';

const PREFIX = 'legend_day:';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ACCOUNTS = 3;

// dayKey is a legend day (YYYY-MM-DD, the final) or 'live' (today so far).
export function legendDayButtonId(dayKey) {
    return `${PREFIX}${dayKey}`;
}

export function isLegendDayId(customId) {
    return typeof customId === 'string' && customId.startsWith(PREFIX);
}

export function parseLegendDayId(customId) {
    const key = customId.slice(PREFIX.length);
    if (key === 'live') return { live: true, date: null };
    return DAY_RE.test(key) ? { live: false, date: key } : null;
}

export function linkAccountUrl() {
    return `${(process.env.BASES_API_URL || 'https://twabases.com').replace(/\/+$/, '')}/account`;
}

async function fetchHits(tag, date) {
    const url = process.env.EOD_PLAYER_API_URL;
    const key = process.env.EOD_API_KEY;
    if (!url || !key) throw new Error('EOD_PLAYER_API_URL or EOD_API_KEY missing');
    const sep = url.includes('?') ? '&' : '?';
    const resp = await fetch(`${url}${sep}tag=${encodeURIComponent(tag)}&day=${date}`, {
        headers: { 'x-api-key': key },
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json();
}

export async function handleLegendDayButton(interaction) {
    const parsed = parseLegendDayId(interaction.customId);
    if (!parsed) {
        return interaction.reply({ content: 'This button is no longer valid.', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const data = await fetchEodSnapshot({ date: parsed.date });
    if (!data?.ok || !data.players?.length) {
        return interaction.editReply('No legend data for this day yet. Try again after the next update.');
    }

    const mine = data.players.filter((p) => p.discordUserId === interaction.user.id);
    if (!mine.length) {
        return interaction.editReply({
            content: 'You are not on this board. Link your Clash of Clans account on the site; '
                + 'you show up from the next update once you are in Legend League.',
            components: [new ActionRowBuilder().addComponents(
                new ButtonBuilder().setURL(linkAccountUrl()).setLabel('Link your account').setEmoji('🔗').setStyle(ButtonStyle.Link),
            )],
        });
    }

    // Rank among this season's subs, the same list the board shows.
    let ranked = [];
    try {
        const roleId = await resolveEodRoleId(interaction.guild);
        ranked = await filterActiveSubs(interaction.guild, data.players, roleId);
    } catch (err) {
        console.warn('[legend-day] rank lookup failed:', err.message);
    }
    const rankByTag = new Map(
        [...ranked]
            .sort((a, b) => (b.trophies ?? 0) - (a.trophies ?? 0))
            .map((p, i) => [p.tag, i + 1]),
    );

    const date = data.snapshotDate;
    const files = [];
    for (const player of mine.slice(0, MAX_ACCOUNTS)) {
        let day = null;
        try {
            day = await fetchHits(player.tag, date);
        } catch (err) {
            console.warn(`[legend-day] hits ${player.tag}: ${err.message}`);
        }
        const png = renderDay({
            player,
            rank: rankByTag.get(player.tag) || null,
            hits: day?.hits || [],
            season: data,
            live: parsed.live,
            updatedAt: day?.updatedAt || null,
        });
        files.push(new AttachmentBuilder(png, { name: `legend-day-${player.tag.replace('#', '')}.png` }));
    }
    const more = mine.length > MAX_ACCOUNTS ? ` (first ${MAX_ACCOUNTS} of ${mine.length} accounts)` : '';
    return interaction.editReply({ content: `Legend day ${date}${more}`, files });
}
