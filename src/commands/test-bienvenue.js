import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { creerMessageBienvenue, trouverSalonBienvenue } from '../welcome.js';

export const data = new SlashCommandBuilder()
  .setName('test-bienvenue')
  .setDescription('Affiche un aperçu du message de bienvenue (avec toi comme nouveau membre)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

export async function execute(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const salon = await trouverSalonBienvenue(interaction.guild);
  const message = await creerMessageBienvenue(interaction.member);
  await interaction.editReply({
    ...message,
    content: `${salon ? `📍 Ce message sera envoyé dans ${salon}.` : '⚠️ Aucun salon de bienvenue configuré (WELCOME_CHANNEL_ID).'}\n\n${message.content}`,
  });
}
