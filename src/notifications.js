import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} from 'discord.js';

// ─── Les rôles de notifications ──────────────────────────────────────────
// "nom" = nom exact du rôle sur le serveur. Il est créé par /panneau-notifications s'il n'existe pas.
// Pour ajouter un sujet (5 maximum), ajoute une ligne puis relance /panneau-notifications.
export const NOTIFICATIONS = [
  { cle: 'annonces', nom: '「📢」Notifs-Annonces', emoji: '📢', label: 'Annonces', description: 'Les grosses nouvelles du serveur et de RapDex' },
  { cle: 'maj', nom: '「🔔」Notifs-MAJ', emoji: '🔔', label: 'Mises à jour', description: 'Nouvelle version de l\'appli, nouveautés et corrections' },
  { cle: 'concerts', nom: '「🎫」Notifs-Concerts', emoji: '🎫', label: 'Concerts', description: 'Concerts, festivals et sorties à ne pas rater' },
  { cle: 'events', nom: '「🎉」Notifs-Events', emoji: '🎉', label: 'Événements', description: 'Giveaways, sondages et animations du serveur' },];

export const PREFIXE_NOTIF = 'notif:';
const COULEUR_RAPDEX = 0xdfff3a;

// Trouve chaque rôle par son nom, ou le crée (sans couleur ni permission, pour ne rien changer
// à l'apparence des pseudos). Renvoie [{ notif, role, cree }].
export async function preparerRoles(guild) {
  await guild.roles.fetch();
  const resultat = [];
  for (const notif of NOTIFICATIONS) {
    let role = guild.roles.cache.find((r) => r.name === notif.nom);
    let cree = false;
    if (!role) {
      role = await guild.roles.create({
        name: notif.nom,
        permissions: [],
        mentionable: false,
        hoist: false,
        reason: 'Rôle de notifications (/panneau-notifications)',
      });
      cree = true;
    }
    resultat.push({ notif, role, cree });
  }
  return resultat;
}

// Message avec un bouton par sujet. L'ID du rôle est dans le bouton :
// renommer le rôle ne casse donc pas le panneau.
export function creerPanneauNotifications(roles) {
  const texte = [
    '## 🔔 Choisis tes notifications',
    'Clique sur un bouton pour **recevoir** les notifications d\'un sujet. Reclique dessus pour **ne plus les recevoir**.',
    '',
    ...roles.map(({ notif }) => `${notif.emoji} **${notif.label}** · ${notif.description}`),
    '',
    '-# Tu peux changer d\'avis quand tu veux.',
  ].join('\n');

  const boutons = roles.map(({ notif, role }) =>
    new ButtonBuilder()
      .setCustomId(`${PREFIXE_NOTIF}${notif.cle}:${role.id}`)
      .setLabel(notif.label)
      .setEmoji(notif.emoji)
      .setStyle(ButtonStyle.Secondary),
  );

  const conteneur = new ContainerBuilder()
    .setAccentColor(COULEUR_RAPDEX)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(texte))
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(new ActionRowBuilder().addComponents(boutons));

  return { components: [conteneur], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

// Liste des notifications que le membre reçoit
function resume(membre) {
  const actives = NOTIFICATIONS.filter((n) => membre.roles.cache.some((r) => r.name === n.nom));
  return actives.length
    ? `-# Tes notifications : ${actives.map((n) => `${n.emoji} ${n.label}`).join(' · ')}`
    : '-# Tu ne reçois aucune notification.';
}

// Clic sur un bouton : ajoute le rôle s'il ne l'a pas, l'enlève sinon
export async function gererBoutonNotification(interaction) {
  const [, cle, roleId] = interaction.customId.split(':');
  const repondre = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  const notif = NOTIFICATIONS.find((n) => n.cle === cle);
  const role = interaction.guild.roles.cache.get(roleId) ?? interaction.guild.roles.cache.find((r) => r.name === notif?.nom);
  if (!notif || !role) return repondre('❌ Ce rôle n\'existe plus. Préviens un Modérateur.');

  const membre = interaction.member;
  const avait = membre.roles.cache.has(role.id);
  // roles.add / roles.remove renvoient le membre À JOUR (l'objet "membre" garde ses anciens rôles)
  let membreAJour;
  try {
    membreAJour = avait
      ? await membre.roles.remove(role, 'Notifications : désinscription')
      : await membre.roles.add(role, 'Notifications : inscription');
  } catch (erreur) {
    console.error(`Notifications : rôle "${role.name}" non modifié pour ${membre.user.tag} :`, erreur.message);
    return repondre('❌ Je n\'ai pas pu changer tes notifications. Préviens un Modérateur.');
  }

  const message = avait
    ? `🔕 Tu ne recevras plus les notifications **${notif.label}**.`
    : `${notif.emoji} Tu recevras les notifications **${notif.label}**.`;
  return repondre(`${message}\n${resume(membreAJour)}`);
}
