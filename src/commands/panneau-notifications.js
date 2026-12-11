import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { creerPanneauNotifications, preparerRoles } from '../notifications.js';

export const data = new SlashCommandBuilder()
  .setName('panneau-notifications')
  .setDescription('Publie dans ce salon le panneau pour choisir ses notifications (crée les rôles manquants)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

export async function execute(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const roles = await preparerRoles(interaction.guild);
  await interaction.channel.send(creerPanneauNotifications(roles));

  const lignes = roles.map(({ notif, role, cree }) => {
    const etat = cree ? 'créé' : 'existant';
    const alerte = role.editable ? '' : ' · ⚠️ le rôle du bot doit être au-dessus pour pouvoir le donner';
    return `${notif.emoji} ${role} (${etat})${alerte}`;
  });
  await interaction.editReply(['✅ Panneau des notifications publié dans ce salon.', '', ...lignes].join('\n'));
}
