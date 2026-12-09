import 'dotenv/config';
import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { loadCommands } from './loadCommands.js';
import { envoyerBienvenue } from './welcome.js';
import { envoyerBoost } from './boost.js';

// GuildMembers est nécessaire pour savoir quand quelqu'un rejoint le serveur
// (à activer aussi dans le portail développeur : Bot → Server Members Intent)
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const commandes = await loadCommands();

client.once(Events.ClientReady, async (c) => {
  console.log(`✅ Connecté en tant que ${c.user.tag}`);
  // On charge tous les membres en mémoire : sans ça, Discord ne nous donne pas
  // "l'ancien état" d'un membre et on ne peut pas détecter qu'il vient de booster.
  for (const guild of c.guilds.cache.values()) {
    await guild.members.fetch().catch((e) => console.error(`Membres de ${guild.name} :`, e));

    // Vérifie que le bot a le droit de donner le rôle automatique
    const roleId = process.env.AUTO_ROLE_ID;
    if (roleId) {
      const role = guild.roles.cache.get(roleId);
      if (!role) console.warn(`⚠️ Rôle automatique ${roleId} introuvable sur ${guild.name}.`);
      else if (!role.editable)
        console.warn(`⚠️ Le bot ne peut pas donner le rôle "${role.name}" : il lui faut la permission "Gérer les rôles" et son propre rôle doit être AU-DESSUS de "${role.name}".`);
      else console.log(`✅ Rôle automatique : "${role.name}"`);
    }
  }
});

client.on(Events.GuildMemberAdd, async (member) => {
  // Rôle automatique (AUTO_ROLE_ID dans .env)
  const roleId = process.env.AUTO_ROLE_ID;
  if (roleId) {
    try {
      await member.roles.add(roleId, 'Rôle automatique à l\'arrivée');
    } catch (erreur) {
      console.error(`Impossible d'ajouter le rôle automatique à ${member.user.tag} :`, erreur.message);
    }
  }

  try {
    await envoyerBienvenue(member);
  } catch (erreur) {
    console.error('Erreur lors du message de bienvenue :', erreur);
  }
});

// Boost : le membre n'avait pas de date de boost et en a une maintenant
client.on(Events.GuildMemberUpdate, async (ancien, nouveau) => {
  if (ancien.partial || ancien.premiumSince || !nouveau.premiumSince) return;
  try {
    await envoyerBoost(nouveau);
  } catch (erreur) {
    console.error('Erreur lors du message de boost :', erreur);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const commande = commandes.get(interaction.commandName);
  if (!commande) return;

  try {
    await commande.execute(interaction);
  } catch (erreur) {
    console.error(erreur);
    const reponse = { content: '❌ Une erreur est survenue.', flags: MessageFlags.Ephemeral };
    if (interaction.replied || interaction.deferred) await interaction.followUp(reponse);
    else await interaction.reply(reponse);
  }
});

client.login(process.env.DISCORD_TOKEN);
