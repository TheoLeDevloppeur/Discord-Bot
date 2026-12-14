import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { ajouterXp, infosNiveau } from '../niveaux.js';
import { COULEURS, decrireUtilisateur, envoyerLog, nouveauLog } from '../logs.js';

export const data = new SlashCommandBuilder()
  .setName('xp')
  .setDescription('Donner ou retirer de l\'XP à un membre')
  .addSubcommand((s) =>
    s
      .setName('donner')
      .setDescription('Donner de l\'XP')
      .addUserOption((o) => o.setName('membre').setDescription('Le membre').setRequired(true))
      .addIntegerOption((o) => o.setName('quantite').setDescription('Combien d\'XP').setRequired(true).setMinValue(1).setMaxValue(100000)),
  )
  .addSubcommand((s) =>
    s
      .setName('retirer')
      .setDescription('Retirer de l\'XP')
      .addUserOption((o) => o.setName('membre').setDescription('Le membre').setRequired(true))
      .addIntegerOption((o) => o.setName('quantite').setDescription('Combien d\'XP').setRequired(true).setMinValue(1).setMaxValue(100000)),
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

export async function execute(interaction) {
  const membre = interaction.options.getMember('membre');
  if (!membre || membre.user.bot) {
    return interaction.reply({ content: '❌ Choisis un membre du serveur (pas un bot).', flags: MessageFlags.Ephemeral });
  }
  const signe = interaction.options.getSubcommand() === 'donner' ? 1 : -1;
  const quantite = interaction.options.getInteger('quantite');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const { avant, apres } = await ajouterXp(membre, signe * quantite, { annoncer: false });
  const infos = infosNiveau(interaction.guildId, membre.id);

  const log = nouveauLog(signe > 0 ? '🆙 XP donnée' : '🔻 XP retirée', COULEURS.bleu).addFields(
    { name: 'Membre', value: decrireUtilisateur(membre.user), inline: true },
    { name: 'Par', value: decrireUtilisateur(interaction.user), inline: true },
    { name: 'Changement', value: `${signe > 0 ? '+' : '−'}${quantite} XP · niveau ${avant} → ${apres}`, inline: true },
  );
  await envoyerLog(interaction.guild, 'moderation', log);

  await interaction.editReply(
    `${signe > 0 ? '🆙' : '🔻'} ${membre} : ${signe > 0 ? '+' : '−'}${quantite} XP. Il est maintenant **niveau ${apres}** (${infos.xp} XP).`,
  );
}
