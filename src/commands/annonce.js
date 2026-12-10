import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { creerFormulaireAnnonce } from '../annonce.js';

export const data = new SlashCommandBuilder()
  .setName('annonce')
  .setDescription('Écrire une annonce (tu verras un aperçu avant de la publier)')
  .addChannelOption((o) =>
    o
      .setName('salon')
      .setDescription('Où la publier (par défaut : le salon des annonces)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addStringOption((o) =>
    o
      .setName('notifier')
      .setDescription('Qui notifier (par défaut : personne)')
      .addChoices(
        { name: 'Personne', value: 'aucun' },
        { name: '@everyone', value: 'everyone' },
        { name: '@here', value: 'here' },
      ),
  )
  .addRoleOption((o) => o.setName('role').setDescription('Notifier aussi un rôle (ex. Testeur)'))
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

export async function execute(interaction) {
  const salonId = interaction.options.getChannel('salon')?.id ?? process.env.ANNONCES_CHANNEL_ID ?? interaction.channelId;
  await interaction.showModal(
    creerFormulaireAnnonce({
      salonId,
      notifier: interaction.options.getString('notifier') ?? 'aucun',
      roleId: interaction.options.getRole('role')?.id,
    }),
  );
}
