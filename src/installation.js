import { ChannelType, ContainerBuilder, MessageFlags, PermissionFlagsBits, TextDisplayBuilder } from 'discord.js';
import { STATS, actualiserStats, nomStat } from './stats.js';
import { creerPanneauTickets } from './tickets.js';
import { definirConfig, lireConfig, sansSerif } from './config.js';
import { NOTIFICATIONS } from './notifications.js';
import { NIVEAUX, RECOMPENSES, cleRecompense } from './niveaux.js';
import { STATUTS_SUGG } from './suggestions.js';
import { creerPanneauTesteur } from './testeur.js';

// ─── Ce que /installer met en place ───────────────────────────────────────
// Chaque élément est retrouvé (par son ID enregistré, puis par son nom) avant d'être créé :
// relancer /installer ne crée jamais de doublon.
const SALONS = [
  {
    cle: 'salonEvents',
    nom: `「🎉」${sansSerif('Events')}`,
    categorie: 'INFOS',
    sujet: 'Giveaways et sondages du serveur 🎉 Active le rôle Notifs-Events pour ne rien rater.',
  },
  {
    cle: 'salonTesteur',
    nom: `「🧪」${sansSerif('Devenir-testeur')}`,
    categorie: 'INFOS',
    sujet: 'Postule pour tester l\'appli RapDex avant tout le monde 🧪',
  },
  {
    cle: 'salonNiveaux',
    nom: `「🆙」${sansSerif('Niveaux')}`,
    categorie: 'COMMUNAUTÉ',
    sujet: 'Les passages de niveau 🆙 · /niveau pour ta carte · /classement pour le top',
    lectureSeule: true, // seul le bot y écrit
  },
  {
    cle: 'salonSupport',
    nom: `「🎫」${sansSerif('Support')}`,
    categorie: 'COMMUNAUTÉ',
    sujet: 'Ouvre un ticket pour parler en privé avec l\'équipe 🎫',
    lectureSeule: true,
  },
  {
    cle: 'salonCandidatures',
    nom: `「📥」${sansSerif('Candidatures')}`,
    categorie: 'ÉQUIPE',
    sujet: 'Candidatures Testeur à accepter ou refuser',
  },
];

const trouverCategorie = (guild, mot) =>
  guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name.toUpperCase().includes(mot)) ?? null;

async function preparerSalon(guild, def, rapport) {
  let salon = guild.channels.cache.get(lireConfig(def.cle) ?? '') ?? guild.channels.cache.find((c) => c.name === def.nom);
  if (salon) {
    rapport.push(`✅ ${salon} (existant)`);
  } else {
    const categorie = trouverCategorie(guild, def.categorie);
    salon = await guild.channels.create({
      name: def.nom,
      type: ChannelType.GuildText,
      parent: categorie ?? undefined,
      topic: def.sujet,
      reason: '/installer',
    });
    // Mêmes permissions que la catégorie (comme les autres salons du serveur)
    if (categorie) await salon.lockPermissions().catch(() => {});
    if (def.lectureSeule) {
      const membre = process.env.REGLEMENT_ROLE_ID;
      await salon.permissionOverwrites.edit(guild.id, { SendMessages: false }, { reason: '/installer : lecture seule' });
      if (membre) await salon.permissionOverwrites.edit(membre, { SendMessages: false }, { reason: '/installer : lecture seule' });
    }
    rapport.push(`🆕 ${salon} créé${categorie ? ` dans ${categorie.name.replace(/[╭╮─]/g, '').trim()}` : ''}`);
  }
  definirConfig(def.cle, salon.id);
  return salon;
}

// Catégorie retrouvée (ID enregistré, puis nom) ou créée
async function preparerCategorie(guild, cle, nom, options, rapport) {
  let categorie =
    guild.channels.cache.get(lireConfig(cle) ?? '') ??
    guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === nom);
  if (categorie) {
    rapport.push(`✅ Catégorie ${categorie.name} (existante)`);
  } else {
    categorie = await guild.channels.create({ name: nom, type: ChannelType.GuildCategory, reason: '/installer', ...options });
    rapport.push(`🆕 Catégorie ${categorie.name} créée`);
  }
  definirConfig(cle, categorie.id);
  return categorie;
}

// Tickets : catégorie visible seulement par le staff (mêmes droits que la catégorie STAFF)
async function preparerTickets(guild, rapport) {
  const staff = trouverCategorie(guild, 'STAFF');
  const droits = staff
    ? staff.permissionOverwrites.cache.map((o) => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny }))
    : [{ id: guild.id, deny: [PermissionFlagsBits.ViewChannel] }];
  if (!staff) rapport.push('⚠️ Catégorie STAFF introuvable : seuls les admins verront les tickets');
  await preparerCategorie(guild, 'categorieTickets', '╭─── 🎫 TICKETS ───╮', { permissionOverwrites: droits }, rapport);
}

// Stats : catégorie tout en haut, visible par tous, salons vocaux où on ne peut pas se connecter
async function preparerStats(guild, rapport) {
  const categorie = await preparerCategorie(
    guild,
    'categorieStats',
    '╭─── 📊 STATS ───╮',
    {
      position: 0,
      permissionOverwrites: [{ id: guild.id, allow: [PermissionFlagsBits.ViewChannel], deny: [PermissionFlagsBits.Connect] }],
    },
    rapport,
  );
  for (const stat of STATS) {
    let salon =
      guild.channels.cache.get(lireConfig(stat.cle) ?? '') ??
      categorie.children.cache.find((c) => c.name.startsWith(`「${stat.emoji}」`));
    if (salon) {
      rapport.push(`✅ ${salon} (existant)`);
    } else {
      salon = await guild.channels.create({
        name: nomStat(stat, guild),
        type: ChannelType.GuildVoice,
        parent: categorie,
        permissionOverwrites: categorie.permissionOverwrites.cache.map((o) => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny })),
        reason: '/installer : statistiques',
      });
      rapport.push(`🆕 ${salon} créé`);
    }
    definirConfig(stat.cle, salon.id);
  }
}

// Rôle retrouvé par son nom (ou créé), juste au-dessus d'un autre rôle
async function preparerRole(guild, cle, nom, { auDessusDe, creer = true } = {}, rapport) {
  let role = guild.roles.cache.get(lireConfig(cle) ?? '') ?? guild.roles.cache.find((r) => r.name === nom);
  if (role) {
    rapport.push(`✅ ${role} (existant)`);
  } else if (creer) {
    role = await guild.roles.create({
      name: nom,
      permissions: [],
      mentionable: false,
      hoist: false,
      position: auDessusDe ? auDessusDe.position + 1 : undefined,
      reason: '/installer',
    });
    rapport.push(`🆕 ${role} créé`);
  } else {
    rapport.push(`⚠️ Rôle « ${nom} » introuvable`);
    return null;
  }
  definirConfig(cle, role.id);
  if (!role.editable) rapport.push(`⚠️ Le rôle du bot doit être au-dessus de ${role} pour pouvoir le donner`);
  return role;
}

// Étiquettes de statut sur le forum des idées
async function preparerForum(guild, rapport) {
  const forum =
    guild.channels.cache.get(lireConfig('forumIdees') ?? '') ??
    // NFKC transforme la police spéciale des noms (𝗂𝖽𝖾𝖾𝗌) en lettres normales (idees)
    guild.channels.cache.find((c) => c.type === ChannelType.GuildForum && /id[eé]e/i.test(c.name.normalize('NFKC')));
  if (!forum) {
    rapport.push('⚠️ Forum des idées introuvable : les suggestions ne sont pas actives');
    return;
  }
  definirConfig('forumIdees', forum.id);
  const manquantes = Object.values(STATUTS_SUGG).filter((st) => !forum.availableTags.some((t) => t.name === st.nom));
  if (manquantes.length) {
    await forum.setAvailableTags(
      [...forum.availableTags, ...manquantes.map((st) => ({ name: st.nom, emoji: { id: null, name: st.emoji }, moderated: true }))],
      '/installer : étiquettes des suggestions',
    );
  }
  rapport.push(`✅ ${forum} : votes et étiquettes de statut${manquantes.length ? ` (${manquantes.length} étiquette(s) ajoutée(s))` : ''}`);
}

// Publie un message (panneau) s'il n'existe pas déjà dans le salon
async function publierSiAbsent(salon, cle, message, nom, rapport) {
  const ancien = lireConfig(cle) ? await salon.messages.fetch(lireConfig(cle)).catch(() => null) : null;
  if (ancien) return rapport.push(`✅ ${nom} déjà publié`);
  const envoye = await salon.send(message);
  definirConfig(cle, envoye.id);
  rapport.push(`🆕 ${nom} publié dans ${salon}`);
}

function messageNiveaux() {
  const texte = [
    '## 🆙 Les niveaux du Dex',
    'Plus tu participes, plus tu montes en niveau !',
    '',
    `💬 **Messages** : ${NIVEAUX.messageXp[0]} à ${NIVEAUX.messageXp[1]} XP (un message par minute compte)`,
    `🔊 **Vocal** : ${NIVEAUX.vocalXp} XP par minute, à 2 ou plus et casque non coupé`,
    '',
    '**Récompenses :**',
    ...RECOMPENSES.map((r) => `• Niveau **${r.niveau}** · <@&${lireConfig(cleRecompense(r))}>`),
    '',
    '-# /niveau pour voir ta carte · /classement pour le top 10',
  ].join('\n');
  return {
    components: [new ContainerBuilder().setAccentColor(0xdfff3a).addTextDisplayComponents(new TextDisplayBuilder().setContent(texte))],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  };
}

export async function installer(guild) {
  await guild.channels.fetch();
  await guild.roles.fetch();
  await guild.members.fetch(); // pour compter membres et testeurs (stats)
  const rapport = { salons: [], roles: [], autres: [] };

  const salons = {};
  for (const def of SALONS) salons[def.cle] = await preparerSalon(guild, def, rapport.salons);

  const membre = guild.roles.cache.get(process.env.REGLEMENT_ROLE_ID ?? '');
  await preparerRole(guild, 'roleTesteur', '「🧪」Testeur', { auDessusDe: membre }, rapport.roles);
  const events = NOTIFICATIONS.find((n) => n.cle === 'events');
  await preparerRole(guild, 'roleNotifEvents', events.nom, { creer: false }, rapport.roles);
  // Du plus haut au plus bas : chaque nouveau rôle se place juste au-dessus de Membre, donc
  // l'ordre final est Fan (le plus bas) → Légende (le plus haut)
  for (const r of [...RECOMPENSES].reverse()) await preparerRole(guild, cleRecompense(r), r.nom, { auDessusDe: membre }, rapport.roles);

  await preparerTickets(guild, rapport.salons);
  await preparerStats(guild, rapport.salons);
  await actualiserStats(guild);

  await preparerForum(guild, rapport.autres);
  await publierSiAbsent(salons.salonSupport, 'messageTickets', creerPanneauTickets(), 'Panneau des tickets', rapport.autres);
  await publierSiAbsent(salons.salonTesteur, 'messageTesteur', creerPanneauTesteur(), 'Panneau de candidature', rapport.autres);
  await publierSiAbsent(salons.salonNiveaux, 'messageNiveaux', messageNiveaux(), 'Explication des niveaux', rapport.autres);
  return rapport;
}
