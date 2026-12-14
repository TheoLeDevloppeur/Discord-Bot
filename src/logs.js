import { EmbedBuilder } from 'discord.js';

// ─── Liste de tous les logs ───────────────────────────────────────────────
// Passe "actif" à false pour ne plus envoyer un type de log, puis redémarre le bot.
export const LOGS = {
  messageSupprime: { actif: true, description: 'Message supprimé (contenu et pièces jointes)' },
  messageModifie: { actif: true, description: 'Message modifié (avant / après)' },
  messagesEnMasse: { actif: true, description: 'Messages supprimés en masse (fichier avec leur contenu)' },
  arrivee: { actif: true, description: 'Arrivée d\'un membre (âge du compte, invitation utilisée)' },
  depart: { actif: true, description: 'Départ d\'un membre (rôles, temps passé sur le serveur)' },
  vocal: { actif: true, description: 'Connexion, déconnexion et changement de salon vocal' },
  vocalDetails: { actif: true, description: 'Micro ou casque coupé, partage d\'écran, caméra' },
  commandes: { actif: true, description: 'Commandes du bot utilisées' },
  moderation: {
    actif: true,
    description: 'Actions du staff avec le bot (/warn, /note, /clear, /lock, /xp, candidatures Testeur, giveaways, sondages…)',
  },
  tickets: { actif: true, description: 'Tickets ouverts et fermés (avec la transcription de la conversation)' },
  automod: { actif: true, description: 'Messages supprimés par l\'auto-modération (règle enfreinte, contenu, sanction)' },
  audit: {
    actif: true,
    description: 'Journal d\'audit, avec qui l\'a fait : rôles, pseudos, exclusions, bans, expulsions, salons, permissions, invitations, épingles…',
  },
};

export const COULEURS = {
  vert: 0x3dd68c,
  rouge: 0xe5484d,
  orange: 0xf5a524,
  bleu: 0x5b8def,
  gris: 0x8b8d98,
};

// Messages supprimés par le bot lui-même (auto-modération) : ils ont déjà leur propre log,
// on ne les remet pas dans "Message supprimé".
const suppressionsIgnorees = new Set();
export function ignorerSuppression(id) {
  suppressionsIgnorees.add(id);
  setTimeout(() => suppressionsIgnorees.delete(id), 60_000).unref?.();
}
export const suppressionIgnoree = (id) => suppressionsIgnorees.delete(id);

export const nouveauLog =(titre, couleur) => new EmbedBuilder().setTitle(titre).setColor(couleur).setTimestamp();

// Envoie un log dans le salon LOGS_CHANNEL_ID (si ce type de log est actif)
export async function envoyerLog(guild, type, embed, fichiers = []) {
  if (!LOGS[type]?.actif) return;
  const id = process.env.LOGS_CHANNEL_ID;
  const salon = id ? (guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null))) : null;
  if (!salon?.isTextBased()) return;
  await salon
    .send({ embeds: [embed], files: fichiers, allowedMentions: { parse: [] } })
    .catch((erreur) => console.error(`Log "${type}" non envoyé :`, erreur.message));
}

// Coupe un texte trop long pour Discord (1024 caractères par champ)
export function couper(texte, max = 1024) {
  if (!texte) return '*(vide)*';
  return texte.length > max ? `${texte.slice(0, max - 1)}…` : texte;
}

// Date affichée dans le fuseau de chacun (style f = date complète, R = "il y a 3 h")
export const horodatage = (ms, style = 'f') => `<t:${Math.floor(ms / 1000)}:${style}>`;

// Durée lisible : "2 j 3 h", "5 min 12 s"
export function duree(ms) {
  const unites = [['an', 31_536_000], ['j', 86_400], ['h', 3600], ['min', 60], ['s', 1]];
  let reste = Math.floor(ms / 1000);
  const morceaux = [];
  for (const [unite, secondes] of unites) {
    const n = Math.floor(reste / secondes);
    if (n > 0) {
      morceaux.push(`${n} ${unite === 'an' && n > 1 ? 'ans' : unite}`);
      reste -= n * secondes;
    }
    if (morceaux.length === 2) break;
  }
  return morceaux.join(' ') || '0 s';
}

// "@Théo · theo" (+ "· bot" pour les bots)
export const decrireUtilisateur = (user) => `${user} · ${user.username}${user.bot ? ' · bot' : ''}`;
