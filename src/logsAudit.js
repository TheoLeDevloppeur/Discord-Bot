import { AuditLogEvent, GuildMember, PermissionsBitField, Role } from 'discord.js';
import { COULEURS, couper, decrireUtilisateur, envoyerLog, horodatage, nouveauLog } from './logs.js';

// Nom de chaque action du journal d'audit (les actions absentes gardent leur nom anglais)
const NOMS_ACTIONS = {
  GuildUpdate: 'Serveur modifié',
  ChannelCreate: 'Salon créé',
  ChannelUpdate: 'Salon modifié',
  ChannelDelete: 'Salon supprimé',
  ChannelOverwriteCreate: 'Permissions de salon ajoutées',
  ChannelOverwriteUpdate: 'Permissions de salon modifiées',
  ChannelOverwriteDelete: 'Permissions de salon retirées',
  MemberKick: 'Membre expulsé',
  MemberPrune: 'Membres inactifs expulsés',
  MemberBanAdd: 'Membre banni',
  MemberBanRemove: 'Membre débanni',
  MemberUpdate: 'Membre modifié',
  MemberRoleUpdate: 'Rôles d\'un membre modifiés',
  MemberMove: 'Membre déplacé en vocal',
  MemberDisconnect: 'Membre déconnecté du vocal',
  BotAdd: 'Bot ajouté',
  RoleCreate: 'Rôle créé',
  RoleUpdate: 'Rôle modifié',
  RoleDelete: 'Rôle supprimé',
  InviteCreate: 'Invitation créée',
  InviteUpdate: 'Invitation modifiée',
  InviteDelete: 'Invitation supprimée',
  WebhookCreate: 'Webhook créé',
  WebhookUpdate: 'Webhook modifié',
  WebhookDelete: 'Webhook supprimé',
  EmojiCreate: 'Emoji ajouté',
  EmojiUpdate: 'Emoji modifié',
  EmojiDelete: 'Emoji supprimé',
  MessageDelete: 'Message supprimé par un modérateur',
  MessageBulkDelete: 'Messages supprimés en masse',
  MessagePin: 'Message épinglé',
  MessageUnpin: 'Message désépinglé',
  IntegrationCreate: 'Intégration ajoutée',
  IntegrationUpdate: 'Intégration modifiée',
  IntegrationDelete: 'Intégration supprimée',
  StickerCreate: 'Sticker ajouté',
  StickerUpdate: 'Sticker modifié',
  StickerDelete: 'Sticker supprimé',
  GuildScheduledEventCreate: 'Événement créé',
  GuildScheduledEventUpdate: 'Événement modifié',
  GuildScheduledEventDelete: 'Événement supprimé',
  ThreadCreate: 'Fil créé',
  ThreadUpdate: 'Fil modifié',
  ThreadDelete: 'Fil supprimé',
  ApplicationCommandPermissionUpdate: 'Permissions d\'une commande modifiées',
  AutoModerationRuleCreate: 'Règle AutoMod créée',
  AutoModerationRuleUpdate: 'Règle AutoMod modifiée',
  AutoModerationRuleDelete: 'Règle AutoMod supprimée',
  AutoModerationBlockMessage: 'Message bloqué par AutoMod',
  AutoModerationFlagToChannel: 'Message signalé par AutoMod',
  AutoModerationUserCommunicationDisabled: 'Membre exclu par AutoMod',
};

// Numéro de l'action → nom anglais (ex. 20 → "MemberKick")
const CLE_ACTION = Object.fromEntries(
  Object.entries(AuditLogEvent).filter(([, v]) => typeof v === 'number').map(([nom, v]) => [v, nom]),
);

// Nom lisible de chaque propriété modifiée
const NOMS_CHAMPS = {
  name: 'Nom',
  topic: 'Sujet',
  nick: 'Pseudo',
  communication_disabled_until: 'Exclu jusqu\'au',
  $add: 'Rôles ajoutés',
  $remove: 'Rôles retirés',
  permissions: 'Permissions',
  allow: 'Permissions autorisées',
  deny: 'Permissions refusées',
  color: 'Couleur',
  hoist: 'Affiché séparément',
  mentionable: 'Mentionnable',
  nsfw: 'NSFW',
  rate_limit_per_user: 'Mode lent (secondes)',
  bitrate: 'Débit audio',
  user_limit: 'Limite de membres',
  position: 'Position',
  deaf: 'Sourd (serveur)',
  mute: 'Muet (serveur)',
  code: 'Code',
  max_uses: 'Utilisations max',
  max_age: 'Durée de validité (secondes)',
  uses: 'Utilisations',
  temporary: 'Membre temporaire',
  channel_id: 'Salon',
  inviter_id: 'Créée par',
  parent_id: 'Catégorie',
  type: 'Type',
  archived: 'Archivé',
  locked: 'Verrouillé',
  auto_archive_duration: 'Archivage auto (minutes)',
  description: 'Description',
  icon_hash: 'Icône',
  avatar_hash: 'Avatar',
  banner_hash: 'Bannière',
  unicode_emoji: 'Emoji',
  verification_level: 'Niveau de vérification',
  explicit_content_filter: 'Filtre de contenu',
  default_message_notifications: 'Notifications par défaut',
  system_channel_id: 'Salon système',
  rules_channel_id: 'Salon du règlement',
  afk_channel_id: 'Salon AFK',
  afk_timeout: 'Délai AFK (secondes)',
  vanity_url_code: 'Lien personnalisé',
  prune_delete_days: 'Jours d\'inactivité',
};

const PERMISSIONS = new Set(['permissions', 'allow', 'deny']);
const SALONS = new Set(['channel_id', 'parent_id', 'system_channel_id', 'rules_channel_id', 'afk_channel_id']);

function valeur(cle, v) {
  if (v === undefined || v === null || v === '') return '*(aucun)*';
  if (cle === '$add' || cle === '$remove') return v.map((r) => `<@&${r.id}>`).join(' ');
  if (cle === 'communication_disabled_until') return horodatage(Date.parse(v));
  if (SALONS.has(cle)) return `<#${v}>`;
  if (cle === 'inviter_id') return `<@${v}>`;
  if (cle === 'color') return `#${Number(v).toString(16).padStart(6, '0')}`;
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (typeof v === 'object') return `\`${couper(JSON.stringify(v), 200)}\``;
  return couper(String(v), 300);
}

// Permissions : on affiche seulement celles ajoutées (+) et retirées (−)
function lignePermissions(nom, ancien, nouveau) {
  const liste = (bits) => new Set(bits == null ? [] : new PermissionsBitField(BigInt(bits)).toArray());
  const avant = liste(ancien);
  const apres = liste(nouveau);
  const ajoutees = [...apres].filter((p) => !avant.has(p));
  const retirees = [...avant].filter((p) => !apres.has(p));
  const morceaux = [];
  if (ajoutees.length) morceaux.push(`+ ${ajoutees.join(', ')}`);
  if (retirees.length) morceaux.push(`− ${retirees.join(', ')}`);
  return `**${nom}** : ${morceaux.join('\n') || 'aucune'}`;
}

function ligneChangement({ key: cle, old: ancien, new: nouveau }) {
  const nom = NOMS_CHAMPS[cle] ?? cle;
  if (PERMISSIONS.has(cle)) return lignePermissions(nom, ancien, nouveau);
  if (cle === '$add' || cle === '$remove') return `**${nom}** : ${valeur(cle, nouveau ?? ancien)}`;
  if (ancien === undefined) return `**${nom}** : ${valeur(cle, nouveau)}`;
  if (nouveau === undefined) return `**${nom}** : ~~${valeur(cle, ancien)}~~`;
  return `**${nom}** : ${valeur(cle, ancien)} → ${valeur(cle, nouveau)}`;
}

function decrireCible(entree) {
  const changement = (cle) => entree.changes.find((c) => c.key === cle);
  const nom = entree.target?.name ?? changement('name')?.new ?? changement('name')?.old;
  const avecNom = (texte) => (nom ? `${texte} · ${nom}` : texte);
  const id = entree.targetId;

  switch (entree.targetType) {
    case 'Invite': {
      const code = entree.target?.code ?? changement('code')?.new ?? changement('code')?.old;
      return code ? `\`${code}\`` : null;
    }
    case 'User':
    case 'Message': // pour un message supprimé, la cible est son auteur
      return id ? (entree.target?.username ? decrireUtilisateur(entree.target) : `<@${id}>`) : null;
    case 'Channel':
    case 'Thread':
      return id ? avecNom(`<#${id}>`) : null;
    case 'Role':
      return id ? avecNom(`<@&${id}>`) : null;
    case 'Guild':
      return null;
    default:
      return id ? avecNom(`\`${id}\``) : nom ?? null;
  }
}

function decrireExtra(extra, guildId) {
  if (!extra) return [];
  const lignes = [];
  if (extra.channel) lignes.push(`**Salon** : <#${extra.channel.id}>`);
  if (extra.count) lignes.push(`**Nombre** : ${extra.count}`);
  if (extra.removed !== undefined) lignes.push(`**Membres retirés** : ${extra.removed}`);
  if (extra.days) lignes.push(`**Inactifs depuis** : ${extra.days} jours`);
  if (extra.messageId && extra.channel) {
    lignes.push(`**Message** : https://discord.com/channels/${guildId}/${extra.channel.id}/${extra.messageId}`);
  }
  if (extra.autoModerationRuleName) lignes.push(`**Règle AutoMod** : ${extra.autoModerationRuleName}`);
  // Permissions de salon : le rôle ou le membre concerné
  if (extra instanceof Role || extra.type === '0' || extra.type === 0) lignes.push(`**Pour le rôle** : <@&${extra.id}>`);
  else if (extra instanceof GuildMember || extra.type === '1' || extra.type === 1) lignes.push(`**Pour le membre** : <@${extra.id}>`);
  return lignes;
}

// Titre plus précis pour les cas fréquents
function titre(entree, nomAction) {
  if (nomAction === 'MemberUpdate') {
    const exclusion = entree.changes.find((c) => c.key === 'communication_disabled_until');
    if (exclusion) return exclusion.new ? 'Membre exclu temporairement' : 'Exclusion levée';
    if (entree.changes.some((c) => c.key === 'nick')) return 'Pseudo modifié';
  }
  return NOMS_ACTIONS[nomAction] ?? nomAction ?? `Action ${entree.action}`;
}

const COULEUR_PAR_TYPE = { Create: COULEURS.vert, Delete: COULEURS.rouge, Update: COULEURS.orange };

export async function gererAudit(entree, guild) {
  const nomAction = CLE_ACTION[entree.action];
  const auteur = entree.executor ?? (entree.executorId ? await guild.client.users.fetch(entree.executorId).catch(() => null) : null);
  const cible = decrireCible(entree);

  const log = nouveauLog(`🛡️ ${titre(entree, nomAction)}`, COULEUR_PAR_TYPE[entree.actionType] ?? COULEURS.gris);
  const champs = [];
  if (auteur) champs.push({ name: 'Par', value: decrireUtilisateur(auteur), inline: true });
  if (cible) champs.push({ name: 'Cible', value: couper(cible), inline: true });
  if (entree.reason) champs.push({ name: 'Raison', value: couper(entree.reason) });
  if (champs.length) log.addFields(champs);

  const details = [...decrireExtra(entree.extra, guild.id),...entree.changes.map(ligneChangement)];
  if (details.length) log.setDescription(couper(details.join('\n'), 4000));

  log.setFooter({ text: [nomAction, auteur && `Par ${auteur.id}`, entree.targetId && `Cible ${entree.targetId}`].filter(Boolean).join(' · ') });
  await envoyerLog(guild, 'audit', log);
}
