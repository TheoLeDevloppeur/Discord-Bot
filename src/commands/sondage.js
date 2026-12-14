import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { roleConfig, salonConfig } from '../config.js';
import { COULEURS, decrireUtilisateur, envoyerLog, nouveauLog } from '../logs.js';

// Utilise les sondages intégrés à Discord : vote en un clic, résultats affichés automatiquement à la fin
const DUREES = [
  { name: '1 heure', value: 1 },
  { name: '4 heures', value: 4 },
  { name: '8 heures', value: 8 },
  { name: '24 heures', value: 24 },
  { name: '3 jours', value: 72 },
  { name: '1 semaine', value: 168 },
];

const data_ = new SlashCommandBuilder()
  .setName('sondage')
  .setDescription('Créer un sondage')
  .addStringOption((o) => o.setName('question').setDescription('La question').setRequired(true).setMaxLength(300))
  .addStringOption((o) => o.setName('choix1').setDescription('Choix 1').setRequired(true).setMaxLength(55))
  .addStringOption((o) => o.setName('choix2').setDescription('Choix 2').setRequired(true).setMaxLength(55));
for (let i = 3; i <= 6; i++) data_.addStringOption((o) => o.setName(`choix${i}`).setDescription(`Choix ${i} (optionnel)`).setMaxLength(55));
data_
  .addIntegerOption((o) => o.setName('duree').setDescription('Durée du sondage (24 h par défaut)').addChoices(...DUREES))
  .addBooleanOption((o) => o.setName('plusieurs').setDescription('Autoriser plusieurs réponses (non par défaut)'))
  .addChannelOption((o) =>
    o
      .setName('salon')
      .setDescription('Où le publier (par défaut : le salon des events)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addBooleanOption((o) => o.setName('notifier').setDescription('Notifier le rôle Notifs-Events (oui par défaut)'))
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages);
export const data = data_;

export async function execute(interaction) {
  const choix = [1, 2, 3, 4, 5, 6].map((i) => interaction.options.getString(`choix${i}`)?.trim()).filter(Boolean);
  if (new Set(choix.map((c) => c.toLowerCase())).size !== choix.length) {
    return interaction.reply({ content: '❌ Deux choix sont identiques.', flags: MessageFlags.Ephemeral });
  }
  const salon = interaction.options.getChannel('salon') ?? (await salonConfig(interaction.guild, 'salonEvents')) ?? interaction.channel;
  const role = (interaction.options.getBoolean('notifier') ?? true) ? roleConfig(interaction.guild, 'roleNotifEvents') : null;
  const question = interaction.options.getString('question');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const message = await salon.send({
    content: `📊 **Nouveau sondage !**${role ? ` ${role}` : ''}`,
    poll: {
      question: { text: question },
      answers: choix.map((text) => ({ text })),
      duration: interaction.options.getInteger('duree') ?? 24,
      allowMultiselect: interaction.options.getBoolean('plusieurs') ?? false,
    },
    allowedMentions: { parse: [], roles: role ? [role.id] : [] },
  });

  const log = nouveauLog('📊 Sondage créé', COULEURS.bleu).addFields(
    { name: 'Question', value: question },
    { name: 'Par', value: decrireUtilisateur(interaction.user), inline: true },
    { name: 'Message', value: message.url, inline: true },
  );
  await envoyerLog(interaction.guild, 'moderation', log);
  await interaction.editReply(`📊 Sondage publié : ${message.url}`);
}
