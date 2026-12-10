import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { creerPanneauBug } from '../bug.js';

export const data = new SlashCommandBuilder()
  .setName('panneau-bug')
  .setDescription('Publie dans ce salon le message avec le bouton "Signaler un bug"')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

export async function execute(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.channel.send(creerPanneauBug());
  await interaction.editReply('✅ Panneau des bugs publié dans ce salon.');
}
