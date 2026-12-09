import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { creerMessageBoost, trouverSalonBoost } from '../boost.js';

export const data = new SlashCommandBuilder()
  .setName('test-boost')
  .setDescription('Affiche un aperçu du message de boost (comme si tu venais de booster)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

export async function execute(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const salon = await trouverSalonBoost(interaction.guild);
  const message = await creerMessageBoost(interaction.member);
  await interaction.editReply({
    ...message,
    content: `${salon ? `📍 Ce message sera envoyé dans ${salon}.` : '⚠️ Aucun salon de boost configuré (BOOST_CHANNEL_ID).'}\n\n${message.content}`,
  });
}
