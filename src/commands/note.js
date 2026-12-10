import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { COULEURS, decrireUtilisateur, envoyerLog, nouveauLog } from '../logs.js';
import { ajouterNote } from '../stockage.js';

export const data = new SlashCommandBuilder()
  .setName('note')
  .setDescription('Ajouter une note sur un membre (visible seulement par le staff)')
  .addUserOption((o) => o.setName('membre').setDescription('Le membre').setRequired(true))
  .addStringOption((o) => o.setName('texte').setDescription('La note').setRequired(true).setMaxLength(500))
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers);

export async function execute(interaction) {
  const membre = interaction.options.getUser('membre');
  const texte = interaction.options.getString('texte');
  const { note, total } = ajouterNote(interaction.guildId, membre.id, { texte, parId: interaction.user.id });

  const log = nouveauLog('📝 Note ajoutée', COULEURS.bleu)
    .addFields(
      { name: 'Membre', value: decrireUtilisateur(membre), inline: true },
      { name: 'Par', value: decrireUtilisateur(interaction.user), inline: true },
      { name: 'Note', value: texte },
    )
    .setFooter({ text: `Note #${note.id} · Membre ${membre.id}` });
  await envoyerLog(interaction.guild, 'moderation', log);

  await interaction.reply({
    content: `📝 Note **#${note.id}** ajoutée sur ${membre} (${total} note${total > 1 ? 's' : ''} au total). Le membre n'est pas prévenu.`,
    flags: MessageFlags.Ephemeral,
  });
}
