import { Events, PermissionFlagsBits } from 'discord.js';
import { COULEURS, couper, decrireUtilisateur, envoyerLog, ignorerSuppression, nouveauLog } from './logs.js';
import { avertir } from './moderation.js';

// ─── Réglages de l'auto-modération ────────────────────────────────────────
// Passe "actif" à false pour couper une règle, puis redémarre le bot.
// Le staff (Administrateur, Exclure temporairement, Gérer les messages) n'est jamais concerné.
export const AUTOMOD = {
  invitations: { actif: true }, // liens d'invitation vers un AUTRE serveur Discord
  mentions: { actif: true, max: 5 }, // plus de 5 personnes ou rôles mentionnés dans un message
  everyone: { actif: true }, // @everyone ou @here écrit par un membre
  majuscules: { actif: true, minLettres: 20, pourcentage: 70 }, // message de 20 lettres ou plus, à 70 % en majuscules
  flood: { actif: true, messages: 5, secondes: 7, exclusionMinutes: 5 }, // 5 messages en 7 s → exclu 5 min
  doublons: { actif: true, repetitions: 3, secondes: 60 }, // le même message 3 fois en 1 min
  // Au bout de 3 infractions en 10 min : avertissement automatique (compte pour les paliers de /warn)
  avertissement: { infractions: 3, minutes: 10 },
  // Salons où l'auto-modération ne s'applique pas (IDs)
  salonsIgnores: [],
};

const STAFF = PermissionFlagsBits.Administrator | PermissionFlagsBits.ModerateMembers | PermissionFlagsBits.ManageMessages;
const REGEX_INVITATION = /(?:discord(?:app)?\.com\/invite|discord\.gg|dsc\.gg)\/([a-z0-9-]+)/gi;
const CARACTERES_INVISIBLES = /[​-‍⁠﻿\\]/g;

const historique = new Map(); // "serveur:membre" → [{ message, date, texte }] (messages récents)
const infractions = new Map(); // "serveur:membre" → [dates des infractions récentes]
const derniersAvis = new Map(); // "serveur:membre" → date du dernier avis dans le salon
const serveursInvitations = new Map(); // code d'invitation → ID du serveur (null si invalide)

const cle = (message) => `${message.guildId}:${message.author.id}`;

export function estExempte(message) {
  if (!message.inGuild() || message.author.bot || message.webhookId || message.system) return true;
  if (message.channelId === process.env.LOGS_CHANNEL_ID || AUTOMOD.salonsIgnores.includes(message.channelId)) return true;
  if (!message.member) return true;
  return message.member.permissions.any(STAFF);
}

// ─── Règles sur le contenu d'un message ───

async function serveurDeLInvitation(client, code) {
  if (serveursInvitations.has(code)) return serveursInvitations.get(code);
  const id = await client.fetchInvite(code).then((i) => i.guild?.id ?? null).catch(() => null);
  serveursInvitations.set(code, id);
  return id;
}

async function invitationExterne(message) {
  const texte = message.content.replace(CARACTERES_INVISIBLES, '');
  const codes = new Set([...texte.matchAll(REGEX_INVITATION)].map((m) => m[1]));
  for (const code of codes) {
    // Les invitations vers RapDex sont autorisées
    if ((await serveurDeLInvitation(message.client, code)) !== message.guildId) return true;
  }
  return false;
}

export function nombreDeMentions(message) {
  const repondu = message.mentions.repliedUser?.id;
  const personnes = message.mentions.users.filter((u) => u.id !== repondu && u.id !== message.author.id).size;
  return personnes + message.mentions.roles.size;
}

export function tropDeMajuscules(contenu) {
  const texte = contenu
    .replace(/<a?:\w+:\d+>|<[@#&!]+\d+>|<\/[\w -]+:\d+>/g, '') // émojis, mentions, commandes
    .replace(/https?:\/\/\S+/g, ''); // liens
  const lettres = texte.match(/\p{L}/gu) ?? [];
  if (lettres.length < AUTOMOD.majuscules.minLettres) return false;
  const majuscules = texte.match(/\p{Lu}/gu) ?? [];
  return (majuscules.length / lettres.length) * 100 >= AUTOMOD.majuscules.pourcentage;
}

// Renvoie la règle enfreinte par le contenu du message, ou null
export async function regleDuContenu(message) {
  if (AUTOMOD.invitations.actif && (await invitationExterne(message))) {
    return { nom: 'Lien vers un autre serveur', avis: 'les liens vers d\'autres serveurs Discord sont interdits.' };
  }
  if (AUTOMOD.everyone.actif && /@(everyone|here)\b/.test(message.content)) {
    return { nom: 'Mention @everyone / @here', avis: 'pas de @everyone ni de @here.' };
  }
  if (AUTOMOD.mentions.actif && nombreDeMentions(message) > AUTOMOD.mentions.max) {
    return { nom: `Trop de mentions (${nombreDeMentions(message)})`, avis: 'trop de mentions dans un seul message.' };
  }
  if (AUTOMOD.majuscules.actif && tropDeMajuscules(message.content)) {
    return { nom: 'Trop de majuscules', avis: 'évite d\'écrire tout en majuscules.' };
  }
  return null;
}

// ─── Règles sur la suite des messages (flood, doublons) ───

const normaliser = (texte) => texte.toLowerCase().replace(/\s+/g, ' ').trim();

export function regleDeLaSuite(message, maintenant = Date.now()) {
  const garde = Math.max(AUTOMOD.flood.secondes, AUTOMOD.doublons.secondes) * 1000;
  const liste = (historique.get(cle(message)) ?? []).filter((e) => maintenant - e.date < garde);
  liste.push({ message, date: maintenant, texte: normaliser(message.content) });
  historique.set(cle(message), liste);

  if (AUTOMOD.flood.actif) {
    const recents = liste.filter((e) => maintenant - e.date < AUTOMOD.flood.secondes * 1000);
    if (recents.length >= AUTOMOD.flood.messages) {
      historique.delete(cle(message));
      return {
        nom: `Flood (${recents.length} messages en ${AUTOMOD.flood.secondes} s)`,
        avis: `doucement ! Tu envoies trop de messages : tu es exclu(e) ${AUTOMOD.flood.exclusionMinutes} min.`,
        messages: recents.map((e) => e.message),
        exclusion: AUTOMOD.flood.exclusionMinutes * 60_000,
      };
    }
  }
  if (AUTOMOD.doublons.actif && message.content) {
    const texte = normaliser(message.content);
    const identiques = liste.filter((e) => e.texte === texte && maintenant - e.date < AUTOMOD.doublons.secondes * 1000);
    if (identiques.length >= AUTOMOD.doublons.repetitions) {
      return { nom: `Message répété (${identiques.length} fois)`, avis: 'évite d\'envoyer plusieurs fois le même message.' };
    }
  }
  return null;
}

// Compte les infractions récentes ; renvoie true quand il faut un avertissement automatique
export function compterInfraction(cleMembre, maintenant = Date.now()) {
  const fenetre = AUTOMOD.avertissement.minutes * 60_000;
  const liste = (infractions.get(cleMembre) ?? []).filter((d) => maintenant - d < fenetre);
  liste.push(maintenant);
  if (liste.length >= AUTOMOD.avertissement.infractions) {
    infractions.delete(cleMembre);
    return { total: liste.length, avertir: true };
  }
  infractions.set(cleMembre, liste);
  return { total: liste.length, avertir: false };
}

// ─── Sanction ───

async function avisDansLeSalon(message, texte, forcer) {
  const k = cle(message);
  if (!forcer && Date.now() - (derniersAvis.get(k) ?? 0) < 10_000) return; // pas de spam du bot pendant un flood
  derniersAvis.set(k, Date.now());
  const avis = await message.channel
    .send({ content: `${message.author}, ${texte}`, allowedMentions: { users: [message.author.id] } })
    .catch(() => null);
  if (avis) {
    setTimeout(() => {
      ignorerSuppression(avis.id);
      avis.delete().catch(() => {});
    }, 8000);
  }
}

async function sanctionner(message, infraction) {
  const messages = infraction.messages ?? [message];
  const membre = message.member;
  const actions = [messages.length > 1 ? `${messages.length} messages supprimés` : 'Message supprimé'];

  await Promise.all(
    messages.map((m) => {
      ignorerSuppression(m.id);
      return m.delete().catch(() => {});
    }),
  );

  if (infraction.exclusion) {
    const ok = await membre.timeout(infraction.exclusion, `Auto-modération : ${infraction.nom}`).then(() => true).catch(() => false);
    actions.push(ok ? `Exclu ${infraction.exclusion / 60_000} min` : '⚠️ Exclusion impossible');
  }

  const { total, avertir: doitAvertir } = compterInfraction(cle(message));
  let texteAvis = infraction.avis;
  if (doitAvertir) {
    const resultat = await avertir({
      cible: membre,
      raison: `Auto-modération : ${AUTOMOD.avertissement.infractions} infractions en ${AUTOMOD.avertissement.minutes} min (dernière : ${infraction.nom})`,
      regle: 'messages',
      par: message.client.user,
      auto: true,
    }).catch((e) => {
      console.error('Avertissement automatique :', e);
      return null;
    });
    if (resultat) {
      actions.push(`Avertissement automatique #${resultat.avertissement.id}${resultat.sanction ? ` · ${resultat.sanction}` : ''}`);
      texteAvis += '\nTu as reçu un **avertissement** (plusieurs infractions de suite).';
    }
  }
  await avisDansLeSalon(message, texteAvis, doitAvertir);

  const contenu = messages.map((m) => m.content || '*(sans texte)*').join('\n');
  const log = nouveauLog('🛡️ Auto-modération', COULEURS.orange).addFields(
    { name: 'Membre', value: decrireUtilisateur(message.author), inline: true },
    { name: 'Salon', value: `${message.channel}`, inline: true },
    { name: 'Infraction', value: infraction.nom, inline: true },
    { name: messages.length > 1 ? 'Messages' : 'Message', value: couper(contenu) },
    { name: 'Sanction', value: actions.join('\n') },
  );
  log.setFooter({ text: `Infractions récentes : ${doitAvertir ? 'avertissement donné' : `${total}/${AUTOMOD.avertissement.infractions}`} · Membre ${message.author.id}` });
  await envoyerLog(message.guild, 'automod', log);
}

export async function verifierMessage(message, { nouveau = true } = {}) {
  if (estExempte(message)) return;
  const infraction = (await regleDuContenu(message)) ?? (nouveau ? regleDeLaSuite(message) : null);
  if (infraction) await sanctionner(message, infraction);
}

export function brancherAutomod(client, { contenuActif }) {
  if (!contenuActif) {
    console.warn('⚠️ Auto-modération désactivée : il faut activer « Message Content Intent » pour lire les messages.');
    return;
  }
  client.on(Events.MessageCreate, (message) => verifierMessage(message).catch((e) => console.error('Auto-modération :', e)));
  // Un message modifié pour y ajouter un lien ou des mentions est aussi vérifié
  client.on(Events.MessageUpdate, async (ancien, message) => {
    try {
      if (message.partial) message = await message.fetch();
      if (!ancien.partial && ancien.content === message.content) return;
      await verifierMessage(message, { nouveau: false });
    } catch (e) {
      console.error('Auto-modération (modification) :', e);
    }
  });
  console.log('✅ Auto-modération active');
}
