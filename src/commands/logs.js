import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { COULEURS, LOGS } from '../logs.js';

export const data = new SlashCommandBuilder()
  .setName('logs')
  .setDescription('Affiche ce que le bot enregistre dans le salon des logs')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

export async function execute(interaction) {
  const id = process.env.LOGS_CHANNEL_ID;
  const salon = id ? interaction.guild.channels.cache.get(id) : null;
  const contenuActif = interaction.client.contenuMessagesActif;

  const embed = new EmbedBuilder()
    .setTitle('Logs du serveur')
    .setColor(COULEURS.bleu)
    .addFields(
      { name: 'Salon', value: salon ? `${salon}` : '⚠️ Non configuré (LOGS_CHANNEL_ID)', inline: true },
      {
        name: 'Texte des messages',
        value: contenuActif ? 'Visible' : '⚠️ Invisible : active « Message Content Intent » dans le portail développeur',
        inline: true,
      },
      { name: 'Ce qui est enregistré', value: Object.values(LOGS).map((l) => `${l.actif ? '✅' : '❌'} ${l.description}`).join('\n') },
    )
    .setFooter({ text: 'Pour désactiver un log : passe-le à false dans src/logs.js' });

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}
