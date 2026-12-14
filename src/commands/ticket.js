import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { annonceFermeture, fermerTicket, ticketDuSalon } from '../tickets.js';

export const data = new SlashCommandBuilder()
  .setName('ticket')
  .setDescription('Gérer le ticket de ce salon')
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addSubcommand((s) =>
    s
      .setName('ajouter')
      .setDescription('Donne accès à ce ticket à un membre')
      .addUserOption((o) => o.setName('membre').setDescription('Membre à ajouter').setRequired(true)),
  )
  .addSubcommand((s) =>
    s
      .setName('retirer')
      .setDescription('Retire l\'accès à ce ticket à un membre')
      .addUserOption((o) => o.setName('membre').setDescription('Membre à retirer').setRequired(true)),
  )
  .addSubcommand((s) =>
    s
      .setName('fermer')
      .setDescription('Ferme ce ticket (transcription envoyée dans les logs et au membre)')
      .addStringOption((o) => o.setName('raison').setDescription('Envoyée au membre').setMaxLength(500)),
  );

export async function execute(interaction) {
  const repondre = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  const ticket = ticketDuSalon(interaction.channel);
  if (!ticket) return repondre('❌ Cette commande s\'utilise dans un salon de ticket.');
  if (ticket.fermeture) return repondre('🔒 Ce ticket est en train de se fermer.');

  const sous = interaction.options.getSubcommand();
  if (sous === 'fermer') {
    const raison = interaction.options.getString('raison');
    await interaction.reply(annonceFermeture(interaction.user, raison));
    await fermerTicket(interaction.channel, interaction.user, raison);
    return;
  }

  const user = interaction.options.getUser('membre');
  if (user.bot) return repondre('❌ Choisis un membre, pas un bot.');
  if (user.id === ticket.auteur) return repondre('❌ C\'est l\'auteur du ticket.');

  if (sous === 'ajouter') {
    await interaction.channel.permissionOverwrites.edit(
      user.id,
      { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true },
      { reason: `/ticket ajouter par ${interaction.user.username}` },
    );
    await interaction.reply({ content: `➕ ${user} a été ajouté au ticket par ${interaction.user}.`, allowedMentions: { users: [user.id] } });
  } else {
    await interaction.channel.permissionOverwrites.delete(user.id, `/ticket retirer par ${interaction.user.username}`);
    await interaction.reply({ content: `➖ ${user} a été retiré du ticket.`, allowedMentions: { parse: [] } });
  }
}
