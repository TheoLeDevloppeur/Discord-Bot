import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { classement, infosNiveau, RECOMPENSES } from '../niveaux.js';
import { nombre } from '../carteNiveau.js';

const MEDAILLES = ['🥇', '🥈', '🥉'];

export const data = new SlashCommandBuilder().setName('classement').setDescription('Les 10 membres les plus actifs du serveur');

export async function execute(interaction) {
  const top = classement(interaction.guildId).slice(0, 10);
  const lignes = top.map(
    (e, i) => `${MEDAILLES[i] ?? `**${i + 1}.**`} <@${e.userId}> · niveau **${e.niveau}** · ${nombre(e.xp)} XP`,
  );

  const moi = infosNiveau(interaction.guildId, interaction.user.id);
  const embed = new EmbedBuilder()
    .setTitle('🏆 Classement du Dex')
    .setColor(0xdfff3a)
    .setDescription(lignes.join('\n') || 'Personne n\'a encore d\'XP. Écris un message pour commencer !')
    .addFields(
      { name: 'Toi', value: `Rang **#${moi.rang}** · niveau **${moi.niveau}** · ${nombre(moi.xp)} XP`, inline: false },
      { name: 'Récompenses', value: RECOMPENSES.map((r) => `Niv. ${r.niveau} · ${r.nom}`).join('\n'), inline: false },
    )
    .setFooter({ text: 'XP : 1 message par minute compte · vocal à 2 ou plus · /niveau pour ta carte' });

  await interaction.reply({ embeds: [embed], allowedMentions: { parse: [] } });
}
