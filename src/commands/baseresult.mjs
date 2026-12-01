import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { listBases, saveBaseResult } from '../lib/bases-api.mjs';
import { baseResultEmbed, viewResultsRow } from '../lib/base-result-embed.mjs';

/**
 * /baseresult — share how a Legend base defended.
 *
 * A subscriber picks the base, their league and attaches a screenshot of their
 * battle log. The site reads the Defenses column off the screenshot and keeps
 * it with the base, so everyone can see which bases hold best. The reply is
 * public, like the result post it stands for; a failure is shown only to the
 * poster.
 */

const data = new SlashCommandBuilder()
  .setName('baseresult')
  .setDescription('Share how a Legend base defended')
  .addStringOption((o) =>
    o.setName('base').setDescription('The base you ran').setRequired(true).setAutocomplete(true))
  .addIntegerOption((o) =>
    o.setName('league').setDescription('Your league').setRequired(true).addChoices(
      { name: 'Legend 1', value: 1 },
      { name: 'Legend 2', value: 2 },
      { name: 'Legend 3', value: 3 },
    ))
  .addAttachmentOption((o) =>
    o.setName('screenshot').setDescription('Screenshot of your battle log with the Defenses column').setRequired(true));

async function autocomplete(interaction) {
  const typed = interaction.options.getFocused();
  try {
    const { bases } = await listBases('legend', typed);
    await interaction.respond(
      bases.slice(0, 25).map((b) => ({
        name: `${b.title}${b.legendMonth ? ` (${b.legendMonth})` : ''}`.slice(0, 100),
        value: b.id,
      })),
    );
  } catch {
    await interaction.respond([]).catch(() => {});
  }
}

// Fast local cooldown, so a user hammering the command never reaches the
// site. The site enforces the real limits (subscribers only, daily caps).
const COOLDOWN_MS = 60_000;
const lastUse = new Map();

export function cooldownLeft(userId, now = Date.now()) {
  const left = (lastUse.get(userId) || 0) + COOLDOWN_MS - now;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

// Staff may post without a subscription (to test). Same positional check as
// the staff-only commands, without replying.
async function isStaff(interaction) {
  const roleId = process.env.BASES_REQUIRED_ROLE_ID;
  if (!roleId || !interaction.guild) return false;
  try {
    const member = await interaction.guild.members.fetch(interaction.user.id);
    const role = interaction.guild.roles.cache.get(roleId);
    return !!role && member.roles.cache.some((r) => r.position >= role.position);
  } catch {
    return false;
  }
}

async function fail(interaction, message) {
  // The public "thinking" reply goes; the reason is for the poster only.
  await interaction.deleteReply().catch(() => {});
  await interaction.followUp({ content: message, flags: MessageFlags.Ephemeral }).catch(() => {});
}

async function execute(interaction) {
  if (!interaction.inGuild()) {
    return interaction.reply({ content: 'Use this command in the server.', flags: MessageFlags.Ephemeral });
  }
  const wait = cooldownLeft(interaction.user.id);
  if (wait) {
    return interaction.reply({ content: `Wait ${wait} seconds before posting again.`, flags: MessageFlags.Ephemeral });
  }
  const attachment = interaction.options.getAttachment('screenshot', true);
  if (attachment.size > 8 * 1024 * 1024) {
    return interaction.reply({ content: 'That screenshot is larger than 8MB.', flags: MessageFlags.Ephemeral });
  }
  if (!(attachment.contentType || '').startsWith('image/')) {
    return interaction.reply({ content: 'That attachment is not an image. Attach a screenshot of your battle log.', flags: MessageFlags.Ephemeral });
  }

  const now = Date.now();
  if (lastUse.size > 1000) {
    for (const [id, at] of lastUse) if (at + COOLDOWN_MS < now) lastUse.delete(id);
  }
  lastUse.set(interaction.user.id, now);
  await interaction.deferReply();

  const posterName = interaction.member?.displayName || interaction.user.globalName || interaction.user.username;
  let res;
  try {
    res = await saveBaseResult({
      baseId: interaction.options.getString('base', true),
      rank: interaction.options.getInteger('league', true),
      imageUrl: attachment.url,
      user: { id: interaction.user.id, name: posterName },
      staff: await isStaff(interaction),
    });
  } catch (e) {
    return fail(interaction, `Could not save that result: ${e.message}`);
  }

  return interaction.editReply({
    embeds: [baseResultEmbed(res, { posterName })],
    components: res.resultsUrl ? [viewResultsRow(res.resultsUrl)] : [],
  });
}

export default { data, execute, autocomplete };
