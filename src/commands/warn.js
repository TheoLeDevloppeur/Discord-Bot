import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { REGLES, avertir, ordinal, peutModerer } from '../moderation.js';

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
  const { avertissement, total, sanction, mpEnvoye } = await avertir({ cible, raison, regle, par: interaction.user });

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
