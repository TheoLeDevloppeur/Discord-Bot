import { Events } from 'discord.js';
import { lireConfig, roleConfig, sansSerif } from './config.js';

// ─── Salons vocaux qui affichent les chiffres du serveur ──────────────────
// Discord n'autorise que 2 renommages de salon toutes les 10 minutes : on attend au moins
// 5 min 10 s entre deux renommages d'un même salon. Les chiffres peuvent donc avoir quelques
// minutes de retard, c'est normal.
export const STATS = [
  { cle: 'statMembres', emoji: '👥', nom: 'Membres', valeur: (g) => g.members.cache.filter((m) => !m.user.bot).size },
  { cle: 'statTesteurs', emoji: '🧪', nom: 'Testeurs', valeur: (g) => roleConfig(g, 'roleTesteur')?.members.size ?? 0 },
  { cle: 'statBoosts', emoji: '🚀', nom: 'Boosts', valeur: (g) => g.premiumSubscriptionCount ?? 0 },
];
const INTERVALLE = 310_000;

export const nomStat = (stat, guild) => `「${stat.emoji}」${sansSerif(stat.nom)} : ${stat.valeur(guild)}`;

const derniersRenommages = new Map(); // salonId → date
const minuteurs = new Map(); // guildId → setTimeout

export async function actualiserStats(guild) {
  let attente = 0;
  for (const stat of STATS) {
    const salon = guild.channels.cache.get(lireConfig(stat.cle) ?? '');
    if (!salon) continue;
    const nom = nomStat(stat, guild);
    if (salon.name === nom) continue;
    const reste = INTERVALLE - (Date.now() - (derniersRenommages.get(salon.id) ?? 0));
    if (reste > 0) {
      attente = Math.max(attente, reste);
      continue;
    }
    derniersRenommages.set(salon.id, Date.now());
    await salon.setName(nom, 'Statistiques du serveur').catch((e) => console.error(`Stat "${stat.nom}" :`, e.message));
  }
  if (attente) planifier(guild, attente + 1000);
}

// Regroupe les changements (10 arrivées d'affilée = un seul renommage)
function planifier(guild, delai = 15_000) {
  if (minuteurs.has(guild.id)) return;
  minuteurs.set(
    guild.id,
    setTimeout(() => {
      minuteurs.delete(guild.id);
      actualiserStats(guild).catch((e) => console.error('Stats :', e.message));
    }, delai),
  );
}

export function brancherStats(client) {
  client.once(Events.ClientReady, (c) => {
    // Laisse le temps au chargement des membres (index.js) avant le premier calcul
    for (const guild of c.guilds.cache.values()) planifier(guild, 20_000);
    // Filet de sécurité : un contrôle toutes les 15 minutes
    setInterval(() => c.guilds.cache.forEach((g) => planifier(g)), 15 * 60_000).unref();
  });
  client.on(Events.GuildMemberAdd, (m) => planifier(m.guild));
  client.on(Events.GuildMemberRemove, (m) => planifier(m.guild));
  client.on(Events.GuildMemberUpdate, (ancien, nouveau) => {
    if (ancien.partial || !ancien.roles.cache.equals(nouveau.roles.cache)) planifier(nouveau.guild);
  });
  client.on(Events.GuildUpdate, (ancien, nouveau) => {
    if (ancien.premiumSubscriptionCount !== nouveau.premiumSubscriptionCount) planifier(nouveau);
  });
}
