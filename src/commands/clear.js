import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { COULEURS, decrireUtilisateur, envoyerLog, nouveauLog } from '../logs.js';

// Discord refuse de supprimer en masse les messages de plus de 14 jours
const QUATORZE_JOURS = 14 * 24 * 3600 * 1000;

export const data = new SlashCommandBuilder()
  .setName('clear')
  .setDescription('Supprimer les derniers messages du salon (les messages épinglés sont gardés)')
  .addIntegerOption((o) =>
    o.setName('nombre').setDescription('Combien de messages supprimer (1 à 100)').setRequired(true).setMinValue(1).setMaxValue(100),
  )
  .addUserOption((o) => o.setName('membre').setDescription('Supprimer seulement les messages de ce membre'))
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers);

export async function execute(interaction) {
  const nombre = interaction.options.getInteger('nombre');
  const membre = interaction.options.getUser('membre');
  const salon = interaction.channel;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // On regarde les 100 derniers messages du salon
  const derniers = await salon.messages.fetch({ limit: 100 });
  const limite = Date.now() - QUATORZE_JOURS;
  const candidats = derniers.filter((m) => !m.pinned && (!membre || m.author.id === membre.id));
  const aSupprimer = [...candidats.values()].slice(0, nombre);
  const tropVieux = aSupprimer.filter((m) => m.createdTimestamp < limite).length;
  const recents = aSupprimer.filter((m) => m.createdTimestamp >= limite);

  if (!recents.length) {
    return interaction.editReply(
      tropVieux ? '❌ Ces messages ont plus de 14 jours : Discord ne permet pas de les supprimer en masse.' : '❌ Aucun message à supprimer.',
    );
  }

  const supprimes = await salon.bulkDelete(recents, true);

  const log = nouveauLog('🧹 /clear', COULEURS.rouge).addFields(
    { name: 'Par', value: decrireUtilisateur(interaction.user), inline: true },
    { name: 'Salon', value: `${salon}`, inline: true },
    { name: 'Messages supprimés', value: `${supprimes.size}`, inline: true },
  );
  if (membre) log.addFields({ name: 'Seulement de', value: decrireUtilisateur(membre) });
  log.setFooter({ text: 'Le contenu des messages est dans le log « Messages supprimés en masse »' });
  await envoyerLog(interaction.guild, 'moderation', log);

  const details = [
    `🧹 **${supprimes.size}** message${supprimes.size > 1 ? 's' : ''} supprimé${supprimes.size > 1 ? 's' : ''}${membre ? ` de ${membre}` : ''}.`,
    tropVieux && `⚠️ ${tropVieux} message${tropVieux > 1 ? 's ont' : ' a'} plus de 14 jours et n'${tropVieux > 1 ? 'ont' : 'a'} pas pu être supprimé${tropVieux > 1 ? 's' : ''}.`,
    membre && supprimes.size < nombre && !tropVieux && `-# Seuls les 100 derniers messages du salon ont été regardés.`,
  ];
  await interaction.editReply(details.filter(Boolean).join('\n'));
}
