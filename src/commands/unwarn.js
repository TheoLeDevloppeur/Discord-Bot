import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { COULEURS, couper, decrireUtilisateur, envoyerLog, nouveauLog } from '../logs.js';
import { choixAutocompletion } from '../moderation.js';
import { lireDossier, retirer } from '../stockage.js';

export const data = new SlashCommandBuilder()
  .setName('unwarn')
  .setDescription('Retirer un avertissement (en cas d\'erreur)')
  .addUserOption((o) => o.setName('membre').setDescription('Le membre').setRequired(true))
  .addIntegerOption((o) =>
    o.setName('avertissement').setDescription('L\'avertissement à retirer').setRequired(true).setAutocomplete(true),
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers);

// Propose la liste des avertissements du membre choisi
export async function autocomplete(interaction) {
  const membreId = interaction.options.get('membre')?.value;
  if (!membreId) return interaction.respond([]);
  const { avertissements } = lireDossier(interaction.guildId, membreId);
  await interaction.respond(choixAutocompletion(avertissements, interaction.options.getFocused(), (a) => a.raison));
}

export async function execute(interaction) {
  const membre = interaction.options.getUser('membre');
  const id = interaction.options.getInteger('avertissement');
  const retire = retirer(interaction.guildId, membre.id, 'avertissements', id);
  if (!retire) {
    return interaction.reply({ content: `❌ ${membre} n'a pas d'avertissement **#${id}**.`, flags: MessageFlags.Ephemeral });
  }

  const reste = lireDossier(interaction.guildId, membre.id).avertissements.length;
  const log = nouveauLog('↩️ Avertissement retiré', COULEURS.vert)
    .addFields(
      { name: 'Membre', value: decrireUtilisateur(membre), inline: true },
      { name: 'Par', value: decrireUtilisateur(interaction.user), inline: true },
      { name: 'Il en reste', value: `${reste}`, inline: true },
      { name: 'Raison de l\'avertissement', value: couper(retire.raison) },
    )
    .setFooter({ text: `Avertissement #${retire.id} · Membre ${membre.id}` });
  await envoyerLog(interaction.guild, 'moderation', log);

  await interaction.reply({
    content: `↩️ Avertissement **#${id}** retiré à ${membre}. Il lui en reste **${reste}**.\n-# Une exclusion temporaire déjà donnée n'est pas levée automatiquement.`,
    flags: MessageFlags.Ephemeral,
  });
}
