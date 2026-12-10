import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { COULEURS, couper, duree, horodatage } from '../logs.js';
import { ligneAvertissement, ligneNote, prochaineSanction } from '../moderation.js';
import { lireDossier } from '../stockage.js';

const MAX_AFFICHES = 5; // avertissements et notes affichés (les plus récents)

export const data = new SlashCommandBuilder()
  .setName('fiche')
  .setDescription('Voir le résumé d\'un membre : arrivée, avertissements, notes… (visible par toi seul)')
  .addUserOption((o) => o.setName('membre').setDescription('Le membre').setRequired(true))
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers);

// Les éléments les plus récents d'abord, avec "+ N plus anciens" si la liste est longue
function liste(elements, formater, vide) {
  if (!elements.length) return vide;
  const recents = elements.slice(-MAX_AFFICHES).reverse().map(formater);
  const caches = elements.length - recents.length;
  return couper(recents.join('\n') + (caches > 0 ? `\n-# + ${caches} plus ancien${caches > 1 ? 's' : ''}` : ''));
}

export async function execute(interaction) {
  const user = await interaction.options.getUser('membre').fetch().catch(() => interaction.options.getUser('membre'));
  const membre = interaction.options.getMember('membre');
  const dossier = lireDossier(interaction.guildId, user.id);
  const nbAvertissements = dossier.avertissements.length;

  // Statut actuel
  const statut = [];
  if (membre?.communicationDisabledUntilTimestamp > Date.now()) statut.push(`🔇 Exclu jusqu'au ${horodatage(membre.communicationDisabledUntilTimestamp)}`);
  if (membre?.premiumSinceTimestamp) statut.push(`🚀 Booste le serveur depuis ${horodatage(membre.premiumSinceTimestamp, 'D')}`);
  if (user.bot) statut.push('🤖 Bot');
  if (!membre) statut.push('🚪 N\'est plus sur le serveur');

  const roles = membre?.roles.cache
    .filter((r) => r.id !== interaction.guildId)
    .sort((a, b) => b.position - a.position)
    .map((r) => `${r}`) ?? [];

  const couleur = nbAvertissements >= 3 ? COULEURS.rouge : nbAvertissements > 0 ? COULEURS.orange : COULEURS.vert;
  const fiche = new EmbedBuilder()
    .setTitle(`Fiche de ${membre?.displayName ?? user.globalName ?? user.username}`)
    .setColor(couleur)
    .setThumbnail(user.displayAvatarURL())
    .setDescription(`${user} · ${user.username} · \`${user.id}\`${statut.length ? `\n${statut.join('\n')}` : ''}`)
    .addFields(
      { name: 'Compte créé', value: `${horodatage(user.createdTimestamp, 'D')}\n(il y a ${duree(Date.now() - user.createdTimestamp)})`, inline: true },
      {
        name: 'Sur le serveur depuis',
        value: membre?.joinedTimestamp ? `${horodatage(membre.joinedTimestamp, 'D')}\n(${duree(Date.now() - membre.joinedTimestamp)})` : 'Inconnu',
        inline: true,
      },
      { name: 'Bugs signalés', value: `${dossier.bugs}`, inline: true },
      { name: 'Invitation utilisée', value: dossier.invitation ?? 'Inconnue (arrivé avant les logs)' },
      { name: `Rôles (${roles.length})`, value: couper(roles.join(' ') || 'Aucun') },
      {
        name: `Avertissements (${nbAvertissements})`,
        value: liste(dossier.avertissements, ligneAvertissement, 'Aucun ✅'),
      },
    );
  if (nbAvertissements > 0) {
    const suite = prochaineSanction(nbAvertissements);
    fiche.addFields({ name: 'Prochain avertissement', value: `Exclusion de ${suite.texte}`, inline: true });
  }
  fiche.addFields({ name: `Notes du staff (${dossier.notes.length})`, value: liste(dossier.notes, ligneNote, 'Aucune') });
  fiche.setFooter({ text: '/warn · /unwarn · /note · /unnote' });

  await interaction.reply({ embeds: [fiche], flags: MessageFlags.Ephemeral });
}
