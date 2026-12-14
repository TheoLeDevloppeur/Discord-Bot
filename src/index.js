import 'dotenv/config';
import { Client, Events, GatewayIntentBits, MessageFlags, Partials, REST, Routes } from 'discord.js';
import { loadCommands } from './loadCommands.js';
import { envoyerBienvenue } from './welcome.js';
import { envoyerBoost } from './boost.js';
import { ID_BOUTON_REGLEMENT, gererBoutonReglement } from './reglement.js';
import { ID_BOUTON_BUG, ID_FORMULAIRE_BUG, gererBoutonBug, gererFormulaireBug } from './bug.js';
import { PREFIXE_SUIVI, gererSuiviBug } from './suiviBug.js';
import { brancherLogs, logCommande } from './logsEvenements.js';
import { PREFIXE_ANNONCE, estFormulaireAnnonce, gererBoutonAnnonce, gererFormulaireAnnonce } from './annonce.js';
import { brancherVerrous } from './verrou.js';
import { brancherAutomod } from './automod.js';
import { PREFIXE_NOTIF, gererBoutonNotification } from './notifications.js';
import { PREFIXE_TESTEUR, gererTesteur } from './testeur.js';
import { PREFIXE_SUGG, brancherSuggestions, gererSuggestion } from './suggestions.js';
import { brancherNiveaux } from './niveaux.js';
import { PREFIXE_GIVEAWAY, brancherGiveaways, gererBoutonGiveaway } from './giveaway.js';
import { PREFIXE_TICKET, brancherTickets, gererTicket } from './tickets.js';
import { brancherStats } from './stats.js';
// "Message Content Intent" doit être activé dans le portail développeur (Bot → Privileged Gateway Intents)
// pour lire le texte des messages. On vérifie avant de se connecter : s'il est désactivé,
// le bot démarre quand même, mais les logs de messages n'ont pas leur texte.
async function contenuMessagesActif() {
  try {
    const application = await new REST().setToken(process.env.DISCORD_TOKEN).get(Routes.currentApplication());
    return Boolean(application.flags & ((1 << 18) | (1 << 19)));
  } catch {
    return false;
  }
}
const contenuActif = await contenuMessagesActif();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers, // arrivées, départs, boosts (Server Members Intent)
    GatewayIntentBits.GuildMessages, // logs : messages modifiés / supprimés
    GatewayIntentBits.GuildVoiceStates, // logs : vocal
    GatewayIntentBits.GuildModeration, // logs : journal d'audit (bans, expulsions…)
    GatewayIntentBits.GuildInvites, // logs : invitation utilisée à l'arrivée
    ...(contenuActif ? [GatewayIntentBits.MessageContent] : []),
  ],
  // Permet d'être prévenu même pour les messages envoyés avant le démarrage du bot
  partials: [Partials.Message],
});
client.contenuMessagesActif = contenuActif;
const commandes = await loadCommands();
client.commandes = commandes; // utilisé par /aide
brancherLogs(client, { contenuActif });
brancherVerrous(client);
brancherAutomod(client, { contenuActif });
brancherSuggestions(client);
brancherNiveaux(client);
brancherGiveaways(client);
brancherTickets(client);
brancherStats(client);

client.once(Events.ClientReady, async (c) => {
  console.log(`✅ Connecté en tant que ${c.user.tag}`);
  // On charge tous les membres en mémoire : sans ça, Discord ne nous donne pas
  // "l'ancien état" d'un membre et on ne peut pas détecter qu'il vient de booster.
  for (const guild of c.guilds.cache.values()) {
    await guild.members.fetch().catch((e) => console.error(`Membres de ${guild.name} :`, e));

    // Vérifie que le bot a le droit de donner le rôle du règlement
    const roleId = process.env.REGLEMENT_ROLE_ID;
    if (!roleId) console.warn('⚠️ REGLEMENT_ROLE_ID manquant dans .env : le bouton du règlement ne pourra pas donner de rôle.');
    else {
      const role = guild.roles.cache.get(roleId);
      if (!role) console.warn(`⚠️ Rôle du règlement ${roleId} introuvable sur ${guild.name}.`);
      else if (!role.editable)
        console.warn(`⚠️ Le bot ne peut pas donner le rôle "${role.name}" : il lui faut la permission "Gérer les rôles" et son propre rôle doit être AU-DESSUS de "${role.name}".`);
      else console.log(`✅ Rôle du règlement : "${role.name}"`);
    }

    // Vérifie le salon où l'équipe reçoit les bugs
    const salonBugs = guild.channels.cache.get(process.env.BUG_EQUIPE_CHANNEL_ID ?? '');
    if (salonBugs?.isTextBased()) console.log(`✅ Salon des bugs (équipe) : "${salonBugs.name}"`);
    else console.warn('⚠️ BUG_EQUIPE_CHANNEL_ID manquant ou introuvable : les bugs signalés ne pourront pas être transmis.');
  }
});

// Le rôle Membres n'est plus donné à l'arrivée : il s'obtient avec le bouton du règlement
client.on(Events.GuildMemberAdd, async (member) => {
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
  // Autocomplétion (ex. liste des avertissements dans /unwarn)
  if (interaction.isAutocomplete()) {
    await commandes
      .get(interaction.commandName)
      ?.autocomplete?.(interaction)
      .catch((e) => console.error('Autocomplétion :', e.message));
    return;
  }

  let action;
  if (interaction.isButton() && interaction.customId === ID_BOUTON_REGLEMENT) {
    action = gererBoutonReglement;
  } else if (interaction.isButton() && interaction.customId === ID_BOUTON_BUG) {
    action = gererBoutonBug;
  } else if (interaction.isButton() && interaction.customId.startsWith(PREFIXE_SUIVI)) {
    action = gererSuiviBug;
  } else if (interaction.isModalSubmit() && interaction.customId === ID_FORMULAIRE_BUG) {
    action = gererFormulaireBug;
  } else if (interaction.isModalSubmit() && estFormulaireAnnonce(interaction.customId)) {
    action = gererFormulaireAnnonce;
  } else if (interaction.isButton() && interaction.customId.startsWith(PREFIXE_ANNONCE)) {
    action = gererBoutonAnnonce;
  } else if (interaction.isButton() && interaction.customId.startsWith(PREFIXE_NOTIF)) {
    action = gererBoutonNotification;
  } else if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith(PREFIXE_TESTEUR)) {
    action = gererTesteur;
  } else if ((interaction.isButton() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(PREFIXE_SUGG)) {
    action = gererSuggestion;
  } else if (interaction.isButton() && interaction.customId.startsWith(PREFIXE_GIVEAWAY)) {
    action = gererBoutonGiveaway;
  } else if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith(PREFIXE_TICKET)) {
    action = gererTicket;
  } else if (interaction.isChatInputCommand()) {
    action = commandes.get(interaction.commandName)?.execute;
    logCommande(interaction).catch((e) => console.error('Log de commande :', e.message));
  }
  if (!action) return;

  try {
    await action(interaction);
  } catch (erreur) {
    console.error(erreur);
    const reponse = { content: '❌ Une erreur est survenue.', flags: MessageFlags.Ephemeral };
    const envoi = interaction.replied || interaction.deferred ? interaction.followUp(reponse) : interaction.reply(reponse);
    await envoi.catch((e) => console.error('Impossible de signaler l\'erreur :', e.message));
  }
});

client.login(process.env.DISCORD_TOKEN);
