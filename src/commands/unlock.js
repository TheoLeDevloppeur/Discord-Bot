import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { deverrouiller } from '../verrou.js';

export const data = new SlashCommandBuilder()
  .setName('unlock')
  .setDescription('Déverrouiller un salon verrouillé avec /lock')
  .addChannelOption((o) =>
    o
      .setName('salon')
      .setDescription('Le salon à déverrouiller (par défaut : celui-ci)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum),
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers);

export async function execute(interaction) {
  const salon = interaction.options.getChannel('salon') ?? interaction.channel;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { etaitVerrouille } = await deverrouiller(salon, { par: interaction.user });
  await interaction.editReply(
    etaitVerrouille
      ? `🔓 ${salon} est déverrouillé : les permissions sont revenues comme avant.`
      : `❌ ${salon} n'a pas été verrouillé avec \`/lock\` : je n'ai rien changé.\n-# Si ce salon est fermé exprès (annonces, règlement…), c'est normal. Sinon, modifie ses permissions à la main.`,
  );
}
