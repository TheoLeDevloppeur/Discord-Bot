import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { horodatage } from '../logs.js';
import { verrouiller } from '../verrou.js';

const MINUTE = 60 * 1000;
const DUREES = [
  { name: '10 minutes', value: 10 },
  { name: '30 minutes', value: 30 },
  { name: '1 heure', value: 60 },
  { name: '6 heures', value: 360 },
  { name: '24 heures', value: 1440 },
];

export const data = new SlashCommandBuilder()
  .setName('lock')
  .setDescription('Verrouiller un salon : seule l\'équipe peut encore écrire')
  .addChannelOption((o) =>
    o
      .setName('salon')
      .setDescription('Le salon à verrouiller (par défaut : celui-ci)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum),
  )
  .addIntegerOption((o) =>
    o.setName('duree').setDescription('Rouvrir automatiquement après (par défaut : jusqu\'à /unlock)').addChoices(...DUREES),
  )
  .addStringOption((o) => o.setName('raison').setDescription('Affichée dans le salon').setMaxLength(300))
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers);

export async function execute(interaction) {
  const salon = interaction.options.getChannel('salon') ?? interaction.channel;
  const minutes = interaction.options.getInteger('duree');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const resultat = await verrouiller(salon, {
    par: interaction.user,
    raison: interaction.options.getString('raison'),
    dureeMs: minutes ? minutes * MINUTE : null,
  });
  if (resultat.erreur) return interaction.editReply(`❌ ${resultat.erreur} Utilise \`/unlock\` pour le rouvrir.`);

  const staff = resultat.staff.map((r) => `${r}`).join(', ') || 'les admins';
  await interaction.editReply(
    `🔒 ${salon} est verrouillé.${resultat.jusqua ? ` Réouverture ${horodatage(resultat.jusqua, 'R')}.` : ' Rouvre-le avec `/unlock`.'}\n-# Peuvent encore écrire : ${staff}.`,
  );
}
