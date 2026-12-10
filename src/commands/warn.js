import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { COULEURS, decrireUtilisateur, envoyerLog, nouveauLog } from '../logs.js';
import { REGLES, ordinal, peutModerer, prochaineSanction, sanctionPour } from '../moderation.js';
import { ajouterAvertissement } from '../stockage.js';

export const data = new SlashCommandBuilder()
  .setName('warn')
  .setDescription('Donner un avertissement à un membre (il reçoit un MP)')
  .addUserOption((o) => o.setName('membre').setDescription('Le membre à avertir').setRequired(true))
  .addStringOption((o) => o.setName('raison').setDescription('Ce qu\'il a fait (le membre la verra)').setRequired(true).setMaxLength(500))
  .addStringOption((o) =>
    o
      .setName('regle')
      .setDescription('La règle concernée')
      .addChoices(...Object.entries(REGLES).map(([value, name]) => ({ name, value }))),
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers);

export async function execute(interaction) {
  const cible = interaction.options.getMember('membre');
  const raison = interaction.options.getString('raison');
  const regle = interaction.options.getString('regle');
  const repondre = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  if (!cible) return repondre('❌ Ce membre n\'est pas sur le serveur.');
  if (cible.user.bot) return repondre('❌ On ne peut pas avertir un bot.');
  if (!peutModerer(interaction.member, cible)) return repondre('❌ Tu ne peux pas avertir quelqu\'un de ton rang ou au-dessus.');

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { avertissement, total } = ajouterAvertissement(interaction.guildId, cible.id, { raison, regle, parId: interaction.user.id });

  // Sanction automatique (exclusion temporaire) si un palier est atteint
  const palier = sanctionPour(total);
  let sanction = null;
  if (palier) {
    try {
      await cible.timeout(palier.duree, `${ordinal(total)} avertissement : ${raison}`);
      sanction = `Exclu ${palier.texte}`;
    } catch (erreur) {
      sanction = `⚠️ Exclusion de ${palier.texte} impossible (${erreur.message})`;
    }
  }

  // MP au membre (sans dire qui l'a averti)
  const suite = prochaineSanction(total);
  const mp = new EmbedBuilder()
    .setTitle(`Avertissement sur ${interaction.guild.name}`)
    .setColor(COULEURS.orange)
    .setDescription('Tu as reçu un avertissement de l\'équipe de modération.')
    .addFields({ name: 'Raison', value: raison });
  if (regle) mp.addFields({ name: 'Règle concernée', value: REGLES[regle], inline: true });
  mp.addFields({ name: 'Avertissements', value: `${total}`, inline: true });
  if (sanction?.startsWith('Exclu')) mp.addFields({ name: 'Sanction', value: `Tu es exclu(e) temporairement pendant **${palier.texte}**.` });
  mp.addFields({ name: 'À savoir', value: `Au ${ordinal(suite.avertissements)} avertissement : exclusion de ${suite.texte}.` });
  mp.setFooter({ text: 'Relis le règlement du serveur pour éviter d\'autres sanctions.' });
  const mpEnvoye = await cible.send({ embeds: [mp] }).then(() => true).catch(() => false);

  // Log pour le staff
  const log = nouveauLog('⚠️ Avertissement', COULEURS.orange).addFields(
    { name: 'Membre', value: decrireUtilisateur(cible.user), inline: true },
    { name: 'Par', value: decrireUtilisateur(interaction.user), inline: true },
    { name: 'Total', value: `${total}`, inline: true },
    { name: 'Raison', value: raison },
  );
  if (regle) log.addFields({ name: 'Règle', value: REGLES[regle], inline: true });
  if (sanction) log.addFields({ name: 'Sanction automatique', value: sanction, inline: true });
  log.setFooter({ text: `Avertissement #${avertissement.id} · Membre ${cible.id}` });
  await envoyerLog(interaction.guild, 'moderation', log);

  await interaction.editReply(
    [
      `⚠️ Avertissement **#${avertissement.id}** donné à ${cible} : c'est son **${ordinal(total)}**.`,
      mpEnvoye ? '📩 Il a reçu un MP avec la raison.' : '📭 MP impossible (ses MP sont fermés).',
      sanction && `🔨 ${sanction}.`,
      `Pour l'annuler : \`/unwarn\` · Son historique : \`/fiche\``,
    ]
      .filter(Boolean)
      .join('\n'),
  );
}
