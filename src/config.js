import { PermissionFlagsBits } from 'discord.js';
import { ouvrirDonnees } from './donnees.js';

// IDs des salons, rôles et messages créés par /installer (data/config.json).
// Pas besoin de les copier dans .env : /installer les retrouve ou les crée tout seul.
const config = ouvrirDonnees('config', {});

export const lireConfig = (cle) => config.data[cle] ?? null;

export function definirConfig(cle, valeur) {
  config.data[cle] = valeur;
  config.sauver();
}

// Salon configuré par /installer (null s'il n'existe plus)
export async function salonConfig(guild, cle) {
  const id = lireConfig(cle);
  if (!id) return null;
  return guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null));
}

export const roleConfig = (guild, cle) => guild.roles.cache.get(lireConfig(cle) ?? '') ?? null;

// Fait partie de l'équipe : peut gérer le serveur ou modérer, ou voit le salon des candidatures
// (catégorie ÉQUIPE : Développeur, Designer, Communication, Modérateur, Co-Fondateur…)
export function estEquipe(membre) {
  if (!membre?.permissions) return false;
  if (membre.permissions.any(PermissionFlagsBits.ManageGuild | PermissionFlagsBits.ModerateMembers)) return true;
  const salon = membre.guild.channels.cache.get(lireConfig('salonCandidatures') ?? '');
  return Boolean(salon && membre.permissionsIn(salon).has(PermissionFlagsBits.ViewChannel));
}

// Écrit un texte avec la police "sans-serif" des noms de salons du serveur (𝖤𝗏𝖾𝗇𝗍𝗌)
export function sansSerif(texte) {
  return [...texte]
    .map((c) => {
      const n = c.charCodeAt(0);
      if (n >= 65 && n <= 90) return String.fromCodePoint(0x1d5a0 + n - 65);
      if (n >= 97 && n <= 122) return String.fromCodePoint(0x1d5ba + n - 97);
      return c;
    })
    .join('');
}
