import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';

/**
 * The /baseresult post: what the screenshot showed, in numbers, with a button
 * to the base's results on the site. Pure (no client) so it can be tested.
 */

const fmt = (n, digits) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(digits) : '?');

export function baseResultEmbed(res, { posterName } = {}) {
  const s = res.summary || {};
  const counts = s.starCounts || [0, 0, 0, 0];
  const embed = new EmbedBuilder()
    .setColor(0x8b5cf6)
    .setAuthor({ name: (res.playerName || posterName || 'Unknown').slice(0, 256) })
    .setTitle(`🛡️ ${res.base?.title || 'Base'}`.slice(0, 256))
    .setDescription(`**Legend ${res.rank}**`)
    .addFields(
      { name: 'Defenses', value: String(s.defenses ?? res.defenses?.length ?? 0) },
      { name: 'Avg. stars', value: `${fmt(s.avgStars, 2)} ★` },
      { name: 'Trophies', value: s.trophies == null ? '?' : String(s.trophies) },
      { name: 'Stars', value: `3★ **${counts[3]}** · 2★ **${counts[2]}** · 1★ **${counts[1]}** · 0★ **${counts[0]}**` },
      { name: 'Avg. destruction', value: s.avgDestruction == null ? '?' : `${fmt(s.avgDestruction, 0)}%` },
    )
    .setFooter({ text: 'Posted with /baseresult' })
    .setTimestamp(new Date());
  if (res.resultsUrl) embed.setURL(res.resultsUrl);
  if (res.screenshotUrl) embed.setImage(res.screenshotUrl);
  return embed;
}

export function viewResultsRow(url) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('View results').setEmoji('📊').setURL(url),
  );
}
