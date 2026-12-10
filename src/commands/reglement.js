import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { creerMessageReglement } from '../reglement.js';

export const data = new SlashCommandBuilder()
  .setName('reglement')
  .setDescription('Publie le règlement avec le bouton d\'acceptation dans ce salon')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

export async function execute(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.channel.send(creerMessageReglement());
  await interaction.editReply('✅ Règlement publié dans ce salon.');
}
