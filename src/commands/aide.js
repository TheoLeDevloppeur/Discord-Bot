import { ApplicationCommandOptionType, EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { COULEURS } from '../logs.js';

// Catégorie de chaque commande (une nouvelle commande non listée ici va dans "Autres")
const CATEGORIES = [
  { nom: '💬 Général', commandes: ['aide', 'niveau', 'classement', 'ping', 'bonjour'] },
  { nom: '🛡️ Modération', commandes: ['warn', 'unwarn', 'note', 'unnote', 'fiche', 'clear', 'lock', 'unlock', 'xp', 'ticket'] },
  { nom: '📣 Communication', commandes: ['annonce', 'giveaway', 'sondage'] },
  {
    nom: '⚙️ Configuration',
    commandes: ['installer', 'reglement', 'panneau-bug', 'panneau-notifications', 'logs', 'test-bienvenue', 'test-boost'],
  },
];

export const data = new SlashCommandBuilder().setName('aide').setDescription('Liste des commandes du bot que tu peux utiliser');

// "membre raison [regle]" : les options entre crochets sont facultatives
function usage(json) {
  return (json.options ?? [])
    .filter((o) => o.type !== ApplicationCommandOptionType.Subcommand)
    .map((o) => (o.required ? o.name : `[${o.name}]`))
    .join(' ');
}

export async function execute(interaction) {
  // Identifiants des commandes, pour les rendre cliquables
  const enregistrees = await interaction.guild?.commands.fetch().catch(() => null);
  const mention = (nom) => {
    const id = enregistrees?.find((c) => c.name === nom)?.id;
    return id ? `</${nom}:${id}>` : `\`/${nom}\``;
  };

  // Seulement les commandes que ce membre a le droit d'utiliser
  const disponibles = [...interaction.client.commandes.values()]
    .map((c) => c.data.toJSON())
    .filter((json) => !json.default_member_permissions || interaction.memberPermissions?.has(BigInt(json.default_member_permissions)));

  const ligne = (json) => {
    const options = usage(json);
    return `${mention(json.name)}${options ? ` \`${options}\`` : ''}\n-# ${json.description}`;
  };

  const embed = new EmbedBuilder()
    .setTitle('Commandes du bot')
    .setColor(COULEURS.bleu)
    .setDescription('Clique sur une commande pour l\'utiliser. Les options entre `[crochets]` sont facultatives.');

  const rangees = new Set();
  for (const categorie of CATEGORIES) {
    const liste = disponibles
      .filter((json) => categorie.commandes.includes(json.name))
      .sort((a, b) => categorie.commandes.indexOf(a.name) - categorie.commandes.indexOf(b.name));
    liste.forEach((json) => rangees.add(json.name));
    if (liste.length) embed.addFields({ name: categorie.nom, value: liste.map(ligne).join('\n') });
  }
  const autres = disponibles.filter((json) => !rangees.has(json.name));
  if (autres.length) embed.addFields({ name: '📦 Autres', value: autres.map(ligne).join('\n') });

  embed.setFooter({ text: 'Tu ne vois que les commandes que tu as le droit d\'utiliser.' });
  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}
