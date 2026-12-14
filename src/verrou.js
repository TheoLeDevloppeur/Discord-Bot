import { Events, OverwriteType, PermissionFlagsBits } from 'discord.js';
import { COULEURS, decrireUtilisateur, envoyerLog, horodatage, nouveauLog } from './logs.js';
import { enregistrerVerrou, lireVerrou, retirerVerrou, tousLesVerrous } from './stockage.js';

// Ce qui est bloqué quand un salon est verrouillé
const PERMISSIONS = ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads'];
// Un rôle "staff" peut toujours écrire dans un salon verrouillé
const PERMS_STAFF = PermissionFlagsBits.ModerateMembers | PermissionFlagsBits.ManageMessages;

const minuteurs = new Map(); // id du salon → déverrouillage automatique programmé

const etatDe = (overwrite, permission) =>
  overwrite?.allow.has(permission) ? true : overwrite?.deny.has(permission) ? false : null;
const etats = (overwrite) => Object.fromEntries(PERMISSIONS.map((p) => [p, etatDe(overwrite, p)]));
const toutes = (valeur) => Object.fromEntries(PERMISSIONS.map((p) => [p, valeur]));

// Rôles du staff (sauf admins et bots : ils écrivent déjà partout)
function rolesStaff(guild) {
  return guild.roles.cache.filter(
    (r) => !r.managed && !r.permissions.has(PermissionFlagsBits.Administrator) && (r.permissions.bitfield & PERMS_STAFF) !== 0n,
  );
}

// ─── Verrouiller ───
export async function verrouiller(salon, { par, raison, dureeMs }) {
  if (lireVerrou(salon.id)) return { erreur: 'Ce salon est déjà verrouillé.' };
  const guild = salon.guild;
  const staff = rolesStaff(guild);
  const motif = `Verrouillé par ${par.username}${raison ? ` : ${raison}` : ''}`;

  // Qui bloquer : @everyone + tous les rôles/membres (hors staff) qui avaient le droit explicite d'écrire ici
  const aBloquer = new Map([[guild.id, OverwriteType.Role]]);
  // (un membre absent du cache, par ex. parti du serveur, n'est pas considéré comme staff)
  const estStaff = (o) =>
    staff.has(o.id) ||
    o.id === guild.client.user.id ||
    (o.type === OverwriteType.Member && (guild.members.cache.get(o.id)?.permissions.any(PERMS_STAFF) ?? false));
  for (const o of salon.permissionOverwrites.cache.values()) {
    if (o.allow.has('SendMessages') && !estStaff(o)) aBloquer.set(o.id, o.type);
  }

  // On note l'état d'avant de chaque permission modifiée, pour tout remettre au /unlock
  const anciens = [];
  for (const [id, type] of aBloquer) anciens.push({ id, type, etats: etats(salon.permissionOverwrites.cache.get(id)) });
  for (const role of staff.values()) anciens.push({ id: role.id, type: OverwriteType.Role, etats: etats(salon.permissionOverwrites.cache.get(role.id)) });

  // Si une modification échoue (ex. permission manquante), on remet ce qui a déjà été changé :
  // le salon ne reste jamais à moitié verrouillé.
  const modifications = [
    ...[...aBloquer].map(([id, type]) => ({ id, type, valeurs: toutes(false) })),
    ...[...staff.values()].map((role) => ({ id: role.id, type: OverwriteType.Role, valeurs: toutes(true) })),
  ];
  let faites = 0;
  try {
    for (const { id, type, valeurs } of modifications) {
      await salon.permissionOverwrites.edit(id, valeurs, { reason: motif, type });
      faites++;
    }
  } catch (erreur) {
    await restaurer(salon, anciens.slice(0, faites), 'Verrouillage annulé (erreur)');
    return { erreur: `Impossible de verrouiller le salon (${erreur.message}). Vérifie que le bot a la permission « Gérer les permissions » ici.` };
  }

  const jusqua = dureeMs ? Date.now() + dureeMs : null;
  enregistrerVerrou(salon.id, { guildId: guild.id, parId: par.id, raison: raison ?? null, jusqua, anciens });
  if (jusqua) programmerDeverrouillage(guild.client, salon.id, jusqua);

  const annonce = nouveauLog('🔒 Salon verrouillé', COULEURS.rouge).setDescription(
    [
      'Seule l\'équipe peut écrire ici pour le moment.',
      raison && `**Raison :** ${raison}`,
      jusqua && `**Réouverture :** ${horodatage(jusqua, 'R')}`,
    ].filter(Boolean).join('\n'),
  );
  await salon.send({ embeds: [annonce] }).catch(() => {});

  const log = nouveauLog('🔒 /lock', COULEURS.rouge).addFields(
    { name: 'Par', value: decrireUtilisateur(par), inline: true },
    { name: 'Salon', value: `${salon}`, inline: true },
    { name: 'Réouverture', value: jusqua ? horodatage(jusqua) : 'Manuelle (/unlock)', inline: true },
  );
  if (raison) log.addFields({ name: 'Raison', value: raison });
  await envoyerLog(guild, 'moderation', log);
  return { jusqua, staff: [...staff.values()] };
}

// Remet chaque permission notée dans "anciens" comme elle était
async function restaurer(salon, anciens, motif) {
  for (const { id, type, etats: avant } of anciens) {
    await salon.permissionOverwrites.edit(id, avant, { reason: motif, type }).catch(() => {});
    // Une règle de permission devenue vide est supprimée (le salon redevient comme avant)
    const regle = salon.permissionOverwrites.cache.get(id);
    if (regle && regle.allow.bitfield === 0n && regle.deny.bitfield === 0n) await regle.delete(motif).catch(() => {});
  }
}

// ─── Déverrouiller : remet chaque permission exactement comme avant ───
export async function deverrouiller(salon, { par }) {
  clearTimeout(minuteurs.get(salon.id));
  minuteurs.delete(salon.id);
  const verrou = lireVerrou(salon.id);

  // Salon pas verrouillé avec /lock (ex. salon d'annonces en lecture seule) : on ne touche à rien,
  // sinon on risquerait d'ouvrir à tout le monde un salon qui doit rester fermé.
  if (!verrou) return { etaitVerrouille: false };

  const motif = par ? `Déverrouillé par ${par.username}` : 'Déverrouillage automatique';
  await restaurer(salon, verrou.anciens, motif);
  retirerVerrou(salon.id);

  await salon.send({ embeds: [nouveauLog('🔓 Salon déverrouillé', COULEURS.vert).setDescription('Tout le monde peut de nouveau écrire.')] }).catch(() => {});
  const log = nouveauLog('🔓 /unlock', COULEURS.vert).addFields(
    { name: 'Par', value: par ? decrireUtilisateur(par) : 'Automatique (fin de la durée)', inline: true },
    { name: 'Salon', value: `${salon}`, inline: true },
  );
  await envoyerLog(salon.guild, 'moderation', log);
  return { etaitVerrouille: true };
}

function programmerDeverrouillage(client, salonId, jusqua) {
  clearTimeout(minuteurs.get(salonId));
  minuteurs.set(
    salonId,
    setTimeout(async () => {
      const salon = await client.channels.fetch(salonId).catch(() => null);
      if (salon) await deverrouiller(salon, { par: null }).catch((e) => console.error('Déverrouillage automatique :', e.message));
      else retirerVerrou(salonId);
    }, Math.max(0, jusqua - Date.now())),
  );
}

// Au démarrage : reprogramme les déverrouillages automatiques (le bot a pu redémarrer entre-temps)
export function brancherVerrous(client) {
  client.once(Events.ClientReady, () => {
    for (const [salonId, verrou] of tousLesVerrous()) {
      if (verrou.jusqua) programmerDeverrouillage(client, salonId, verrou.jusqua);
    }
  });
}
