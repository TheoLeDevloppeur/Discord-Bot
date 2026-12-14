import { AttachmentBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { infosNiveau, recompensePour } from '../niveaux.js';
import { carteRang } from '../carteNiveau.js';

export const data = new SlashCommandBuilder()
  .setName('niveau')
  .setDescription('Affiche ta carte de niveau (ou celle d\'un autre membre)')
  .addUserOption((o) => o.setName('membre').setDescription('Le membre (par défaut : toi)'));

export async function execute(interaction) {
  const choisi = interaction.options.getUser('membre');
  const membre = choisi ? interaction.options.getMember('membre') : interaction.member;
  const refuser = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (!membre) return refuser('❌ Ce membre n\'est plus sur le serveur.');
  if (membre.user.bot) return refuser('🤖 Les bots n\'ont pas de niveau.');
  await interaction.deferReply();

  const infos = infosNiveau(interaction.guildId, membre.id);
  const image = await carteRang({
    avatar: membre.displayAvatarURL({ extension: 'png', size: 256 }),
    pseudo: membre.displayName,
    niveau: infos.niveau,
    rang: infos.rang,
    xp: infos.xp,
    xpDansNiveau: infos.xpDansNiveau,
    xpRequis: infos.xpRequis,
    messages: infos.messages,
    vocalMinutes: infos.vocal,
    recompense: recompensePour(infos.niveau)?.nom,
  });
  await interaction.editReply({ files: [new AttachmentBuilder(image, { name: 'niveau.png' })] });
}
