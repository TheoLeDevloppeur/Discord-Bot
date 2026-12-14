import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { installer } from '../installation.js';

export const data = new SlashCommandBuilder()
  .setName('installer')
  .setDescription('Crée ce qui manque : salons, rôles et panneaux (testeurs, niveaux, events, tickets, stats…)')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const rapport = await installer(interaction.guild);
  const embed = new EmbedBuilder()
    .setTitle('⚙️ Installation')
    .setColor(0xdfff3a)
    .addFields(
      { name: 'Salons', value: rapport.salons.join('\n') || '—' },
      { name: 'Rôles', value: rapport.roles.join('\n') || '—' },
      { name: 'Le reste', value: rapport.autres.join('\n') || '—' },
    )
    .setFooter({ text: 'Tu peux relancer /installer sans risque : rien n\'est créé en double.' });
  await interaction.editReply({ embeds: [embed] });
}
