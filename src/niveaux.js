import { AttachmentBuilder, Events } from 'discord.js';
import { lireConfig, salonConfig } from './config.js';
import { ouvrirDonnees } from './donnees.js';
import { carteLevelUp } from './carteNiveau.js';

// ─── Réglages des niveaux ─────────────────────────────────────────────────
export const NIVEAUX = {
  messageXp: [15, 25], // XP gagnée par message (au hasard entre les deux)
  messageDelai: 60, // secondes : un seul message rapporte de l'XP par minute (anti-spam)
  vocalXp: 10, // XP par minute en vocal (à au moins 2 personnes, casque non coupé)
};

// Rôles donnés en récompense (créés par /installer). Le membre garde seulement le plus haut atteint.
export const RECOMPENSES = [
  { niveau: 5, nom: '「🎧」Fan' },
  { niveau: 10, nom: '「🎟️」Habitué' },
  { niveau: 20, nom: '「🤘」Fosse' },
  { niveau: 30, nom: '「🎸」Backstage' },
  { niveau: 50, nom: '「💎」Légende' },
];
export const cleRecompense = (r) => `recompense${r.niveau}`;

// XP pour passer du niveau n au niveau n+1 (100, 155, 220, 295…)
export const xpPourNiveau = (n) => 5 * n * n + 50 * n + 100;

export function niveauDepuisXp(xp) {
  let niveau = 0;
  let reste = xp;
  while (reste >= xpPourNiveau(niveau)) reste -= xpPourNiveau(niveau++);
  return { niveau, xpDansNiveau: reste, xpRequis: xpPourNiveau(niveau) };
}

// serveurs[serveur][membre] = { xp, messages, vocal (minutes) }
const store = ouvrirDonnees('niveaux', { serveurs: {} });
const fiche = (guildId, userId) => (((store.data.serveurs[guildId] ??= {})[userId]) ??= { xp: 0, messages: 0, vocal: 0 });
const derniersMessages = new Map(); // "serveur:membre" → date du dernier message qui a rapporté de l'XP

export const niveauDe = (guildId, userId) => niveauDepuisXp(store.data.serveurs[guildId]?.[userId]?.xp ?? 0).niveau;

export function classement(guildId) {
  return Object.entries(store.data.serveurs[guildId] ?? {})
    .filter(([, f]) => f.xp > 0)
    .sort(([, a], [, b]) => b.xp - a.xp)
    .map(([userId, f]) => ({ userId, ...f, ...niveauDepuisXp(f.xp) }));
}

export function infosNiveau(guildId, userId) {
  const f = store.data.serveurs[guildId]?.[userId] ?? { xp: 0, messages: 0, vocal: 0 };
  const liste = classement(guildId);
  const position = liste.findIndex((e) => e.userId === userId);
  return { ...f, ...niveauDepuisXp(f.xp), rang: position >= 0 ? position + 1 : liste.length + 1 };
}

// Récompense correspondant à un niveau (la plus haute atteinte), ou null
export const recompensePour = (niveau) => [...RECOMPENSES].reverse().find((r) => niveau >= r.niveau) ?? null;

// Donne le rôle de récompense du niveau et retire les autres. Renvoie le rôle s'il vient d'être donné.
export async function synchroniserRecompense(membre, niveau) {
  const voulue = recompensePour(niveau);
  let nouveau = null;
  for (const r of RECOMPENSES) {
    const role = membre.guild.roles.cache.get(lireConfig(cleRecompense(r)) ?? '');
    if (!role) continue;
    const doitAvoir = r === voulue;
    const a = membre.roles.cache.has(role.id);
    try {
      if (doitAvoir && !a) {
        await membre.roles.add(role, `Niveau ${niveau} atteint`);
        nouveau = role;
      } else if (!doitAvoir && a) {
        await membre.roles.remove(role, `Niveau ${niveau}`);
      }
    } catch (erreur) {
      console.error(`Récompense "${role.name}" pour ${membre.user.tag} :`, erreur.message);
    }
  }
  return nouveau;
}

async function annoncerNiveau(membre, niveau, roleRecompense) {
  const salon = await salonConfig(membre.guild, 'salonNiveaux');
  if (!salon) return;
  const infos = infosNiveau(membre.guild.id, membre.id);
  const image = await carteLevelUp({
    avatar: membre.displayAvatarURL({ extension: 'png', size: 256 }),
    pseudo: membre.displayName,
    niveau,
    xp: infos.xp,
    rang: infos.rang,
    xpRestant: infos.xpRequis - infos.xpDansNiveau,
    recompense: roleRecompense?.name,
  });
  await salon.send({
    content: `🆙 ${membre} passe **niveau ${niveau}** !${roleRecompense ? ` Nouveau rôle : ${roleRecompense} 🎉` : ''}`,
    files: [new AttachmentBuilder(image, { name: 'niveau.png' })],
    allowedMentions: { users: [membre.id] },
  });
}

// Ajoute (ou retire, si quantite < 0) de l'XP. Annonce le passage de niveau si besoin.
export async function ajouterXp(membre, quantite, { source, annoncer = true } = {}) {
  const f = fiche(membre.guild.id, membre.id);
  const avant = niveauDepuisXp(f.xp).niveau;
  f.xp = Math.max(0, f.xp + quantite);
  if (source === 'message') f.messages += 1;
  if (source === 'vocal') f.vocal += 1;
  store.sauverBientot();

  const apres = niveauDepuisXp(f.xp).niveau;
  if (apres === avant) return { avant, apres };
  const role = await synchroniserRecompense(membre, apres);
  if (apres > avant && annoncer) await annoncerNiveau(membre, apres, role).catch((e) => console.error('Annonce de niveau :', e.message));
  return { avant, apres };
}

const auHasard = ([min, max]) => min + Math.floor(Math.random() * (max - min + 1));

// ─── XP des messages ───
async function surMessage(message) {
  if (!message.inGuild() || message.author.bot || message.webhookId || message.system || !message.member) return;
  if (message.channelId === process.env.LOGS_CHANNEL_ID) return;
  const cle = `${message.guildId}:${message.author.id}`;
  if (Date.now() - (derniersMessages.get(cle) ?? 0) < NIVEAUX.messageDelai * 1000) return;
  derniersMessages.set(cle, Date.now());
  await ajouterXp(message.member, auHasard(NIVEAUX.messageXp), { source: 'message' });
}

// ─── XP du vocal (toutes les minutes) ───
async function tourVocal(client) {
  for (const guild of client.guilds.cache.values()) {
    for (const salon of guild.channels.cache.filter((c) => c.isVoiceBased()).values()) {
      if (salon.id === guild.afkChannelId) continue;
      const presents = salon.members.filter((m) => !m.user.bot);
      if (presents.size < 2) continue; // seul dans un salon : pas d'XP
      for (const membre of presents.values()) {
        if (membre.voice.selfDeaf || membre.voice.serverDeaf) continue;
        await ajouterXp(membre, NIVEAUX.vocalXp, { source: 'vocal' }).catch((e) => console.error('XP vocal :', e.message));
      }
    }
  }
}

export function brancherNiveaux(client) {
  client.on(Events.MessageCreate, (message) => surMessage(message).catch((e) => console.error('XP message :', e)));
  client.once(Events.ClientReady, () => {
    setInterval(() => tourVocal(client).catch((e) => console.error('XP vocal :', e)), 60_000).unref();
  });
}
