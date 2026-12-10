import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { COULEURS, couper, decrireUtilisateur, envoyerLog, nouveauLog } from '../logs.js';
import { choixAutocompletion } from '../moderation.js';
import { lireDossier, retirer } from '../stockage.js';

export const data = new SlashCommandBuilder()
  .setName('unnote')
  .setDescription('Supprimer une note sur un membre')
  .addUserOption((o) => o.setName('membre').setDescription('Le membre').setRequired(true))
  .addIntegerOption((o) => o.setName('note').setDescription('La note à supprimer').setRequired(true).setAutocomplete(true))
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers);

// Propose la liste des notes du membre choisi
export async function autocomplete(interaction) {
  const membreId = interaction.options.get('membre')?.value;
  if (!membreId) return interaction.respond([]);
  const { notes } = lireDossier(interaction.guildId, membreId);
  await interaction.respond(choixAutocompletion(notes, interaction.options.getFocused(), (n) => n.texte));
}

export async function execute(interaction) {
  const membre = interaction.options.getUser('membre');
  const id = interaction.options.getInteger('note');
  const retiree = retirer(interaction.guildId, membre.id, 'notes', id);
  if (!retiree) {
    return interaction.reply({ content: `❌ ${membre} n'a pas de note **#${id}**.`, flags: MessageFlags.Ephemeral });
  }

  const log = nouveauLog('🗑️ Note supprimée', COULEURS.gris)
    .addFields(
      { name: 'Membre', value: decrireUtilisateur(membre), inline: true },
      { name: 'Par', value: decrireUtilisateur(interaction.user), inline: true },
      { name: 'Note', value: couper(retiree.texte) },
    )
    .setFooter({ text: `Note #${retiree.id} · Membre ${membre.id}` });
  await envoyerLog(interaction.guild, 'moderation', log);

  await interaction.reply({ content: `🗑️ Note **#${id}** supprimée sur ${membre}.`, flags: MessageFlags.Ephemeral });
}
