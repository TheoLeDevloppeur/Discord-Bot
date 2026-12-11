import { AttachmentBuilder, Events } from 'discord.js';
import { COULEURS, couper, decrireUtilisateur, duree, envoyerLog, horodatage, nouveauLog, suppressionIgnoree } from './logs.js';
import { gererAudit } from './logsAudit.js';
import { definirInvitation } from './stockage.js';

const SEPT_JOURS = 7 * 24 * 3600 * 1000;
const invitations = new Map(); // id du serveur → Map(code → { uses, inviterId })
const entreesVocal = new Map(); // "serveur-membre" → date de connexion au vocal

const estSalonLogs = (id) => id === process.env.LOGS_CHANNEL_ID;
const pied = (...morceaux) => ({ text: morceaux.filter(Boolean).join(' · ') });

// Écoute un événement sans jamais faire planter le bot si un log échoue
function ecouter(client, evenement, fonction) {
  client.on(evenement, (...args) => fonction(...args).catch((e) => console.error(`Log ${evenement} :`, e)));
}

// Garde en mémoire les invitations et leurs utilisations, pour savoir laquelle a servi à une arrivée
async function memoriserInvitations(guild) {
  const liste = await guild.invites.fetch().catch(() => null);
  if (!liste) return null;
  const avant = invitations.get(guild.id) ?? null;
  invitations.set(guild.id, new Map(liste.map((i) => [i.code, { uses: i.uses ?? 0, inviterId: i.inviterId }])));
  return avant;
}

async function trouverInvitation(guild) {
  const avant = await memoriserInvitations(guild);
  if (!avant) return 'Inconnue';
  const apres = invitations.get(guild.id);
  const utilisee = [...apres].find(([code, i]) => i.uses > (avant.get(code)?.uses ?? 0));
  if (utilisee) {
    const [code, { uses, inviterId }] = utilisee;
    return `\`${code}\` de ${inviterId ? `<@${inviterId}>` : 'inconnu'} (${uses} utilisation${uses > 1 ? 's' : ''})`;
  }
  // Invitation à usage unique : elle a disparu après avoir servi
  const disparue = [...avant.keys()].find((code) => !apres.has(code));
  if (disparue) return `Probablement \`${disparue}\` (invitation supprimée après usage)`;
  if (guild.vanityURLCode) return `Lien personnalisé \`${guild.vanityURLCode}\``;
  return 'Inconnue';
}

export function brancherLogs(client, { contenuActif }) {
  const texte = (message) => {
    if (message.content) return couper(message.content);
    if (message.embeds?.length) return '*(intégration sans texte)*';
    if (message.attachments?.size) return '*(pièce jointe seule)*';
    return contenuActif ? '*(aucun texte)*' : '*(texte non disponible : « Message Content Intent » désactivé)*';
  };

  client.once(Events.ClientReady, async (c) => {
    for (const guild of c.guilds.cache.values()) {
      await memoriserInvitations(guild);
      const salon = guild.channels.cache.get(process.env.LOGS_CHANNEL_ID ?? '');
      if (salon?.isTextBased()) console.log(`✅ Salon des logs : "${salon.name}"`);
      else console.warn('⚠️ LOGS_CHANNEL_ID manquant ou introuvable : aucun log ne sera envoyé.');
    }
    if (!contenuActif) console.warn('⚠️ « Message Content Intent » désactivé : les logs de messages n\'auront pas leur texte.');
  });

  // Les invitations créées ou supprimées sont déjà dans le journal d'audit : ici on met juste à jour la mémoire
  ecouter(client, Events.InviteCreate, async (invitation) => invitation.guild && memoriserInvitations(invitation.guild));
  ecouter(client, Events.InviteDelete, async (invitation) => invitation.guild && memoriserInvitations(invitation.guild));

  // ─── Membres ───
  ecouter(client, Events.GuildMemberAdd, async (membre) => {
    const age = Date.now() - membre.user.createdTimestamp;
    const invitation = await trouverInvitation(membre.guild);
    definirInvitation(membre.guild.id, membre.id, invitation); // affichée dans /fiche
    const log = nouveauLog('📥 Arrivée', COULEURS.vert)
      .setThumbnail(membre.user.displayAvatarURL())
      .setDescription(decrireUtilisateur(membre.user))
      .addFields(
        {
          name: 'Compte créé',
          value: `${horodatage(membre.user.createdTimestamp)} (il y a ${duree(age)})${age < SEPT_JOURS ? '\n⚠️ **Compte récent**' : ''}`,
        },
        { name: 'Invitation', value: invitation, inline: true },
        { name: 'Membres', value: `${membre.guild.memberCount}`, inline: true },
      )
      .setFooter(pied(`ID ${membre.id}`));
    await envoyerLog(membre.guild, 'arrivee', log);
  });

  ecouter(client, Events.GuildMemberRemove, async (membre) => {
    const roles = membre.roles?.cache
      .filter((r) => r.id !== membre.guild.id)
      .sort((a, b) => b.position - a.position)
      .map((r) => `${r}`) ?? [];
    const log = nouveauLog('📤 Départ', COULEURS.rouge)
      .setThumbnail(membre.user.displayAvatarURL())
      .setDescription(decrireUtilisateur(membre.user))
      .addFields(
        {
          name: 'Arrivé',
          value: membre.joinedTimestamp
            ? `${horodatage(membre.joinedTimestamp)} (resté ${duree(Date.now() - membre.joinedTimestamp)})`
            : 'Inconnu',
        },
        { name: `Rôles (${roles.length})`, value: couper(roles.join(' ')) },
        { name: 'Membres', value: `${membre.guild.memberCount}`, inline: true },
      )
      .setFooter(pied(`ID ${membre.id}`, 'Expulsion ou ban : voir le log du journal d\'audit'));
    await envoyerLog(membre.guild, 'depart', log);
  });

  // ─── Messages ───
  ecouter(client, Events.MessageDelete, async (message) => {
    if (!message.guild || estSalonLogs(message.channelId) || suppressionIgnoree(message.id)) return;
    const log = nouveauLog('🗑️ Message supprimé', COULEURS.rouge);
    if (message.partial) {
      log
        .setDescription(`Un message a été supprimé dans ${message.channel}.\nSon contenu est inconnu : il a été envoyé avant le démarrage du bot.`)
        .setFooter(pied(`Message ${message.id}`));
      return envoyerLog(message.guild, 'messageSupprime', log);
    }
    log.addFields(
      { name: 'Auteur', value: decrireUtilisateur(message.author), inline: true },
      { name: 'Salon', value: `${message.channel}`, inline: true },
      { name: 'Envoyé', value: horodatage(message.createdTimestamp, 'R'), inline: true },
      { name: 'Contenu', value: texte(message) },
    );
    if (message.attachments.size) {
      log.addFields({
        name: `Pièces jointes (${message.attachments.size})`,
        value: couper(message.attachments.map((a) => `[${a.name}](${a.url})`).join('\n')),
      });
    }
    if (message.reference?.messageId) {
      log.addFields({ name: 'En réponse à', value: `https://discord.com/channels/${message.guildId}/${message.reference.channelId}/${message.reference.messageId}` });
    }
    log.setFooter(pied(`Auteur ${message.author.id}`, `Message ${message.id}`));
    await envoyerLog(message.guild, 'messageSupprime', log);
  });

  ecouter(client, Events.MessageUpdate, async (ancien, nouveau) => {
    if (!nouveau.guildId || estSalonLogs(nouveau.channelId)) return;
    if (nouveau.partial) nouveau = await nouveau.fetch().catch(() => null);
    if (!nouveau || nouveau.author.bot) return;
    // Pas une vraie modification (ex. Discord qui ajoute l'aperçu d'un lien)
    if (!nouveau.editedTimestamp || ancien.editedTimestamp === nouveau.editedTimestamp) return;
    if (!ancien.partial && ancien.content === nouveau.content && ancien.attachments.size === nouveau.attachments.size) return;

    const log = nouveauLog('✏️ Message modifié', COULEURS.orange).addFields(
      { name: 'Auteur', value: decrireUtilisateur(nouveau.author), inline: true },
      { name: 'Salon', value: `${nouveau.channel}`, inline: true },
      { name: 'Message', value: `[Aller au message](${nouveau.url})`, inline: true },
      { name: 'Avant', value: ancien.partial ? '*(inconnu : message envoyé avant le démarrage du bot)*' : texte(ancien) },
      { name: 'Après', value: texte(nouveau) },
    );
    const retirees = ancien.partial ? [] : [...ancien.attachments.values()].filter((a) => !nouveau.attachments.has(a.id));
    if (retirees.length) {
      log.addFields({ name: 'Pièces jointes retirées', value: couper(retirees.map((a) => `[${a.name}](${a.url})`).join('\n')) });
    }
    log.setFooter(pied(`Auteur ${nouveau.author.id}`, `Message ${nouveau.id}`));
    await envoyerLog(nouveau.guild, 'messageModifie', log);
  });

  ecouter(client, Events.MessageBulkDelete, async (messages, salon) => {
    if (estSalonLogs(salon.id)) return;
    const lignes = [...messages.values()]
      .sort((a, b) => a.createdTimestamp - b.createdTimestamp)
      .map((m) =>
        m.partial
          ? `[inconnu] message ${m.id} (envoyé avant le démarrage du bot)`
          : `[${new Date(m.createdTimestamp).toLocaleString('fr-FR')}] ${m.author.username} : ${m.content || '(sans texte)'}${m.attachments.size ? ` [+${m.attachments.size} pièce(s) jointe(s)]` : ''}`,
      );
    const fichier = new AttachmentBuilder(Buffer.from(lignes.join('\n'), 'utf8'), { name: 'messages-supprimes.txt' });
    const log = nouveauLog('🧹 Messages supprimés en masse', COULEURS.rouge)
      .setDescription(`**${messages.size}** messages supprimés dans ${salon}.\nLeur contenu est dans le fichier ci-dessous.`);
    await envoyerLog(salon.guild, 'messagesEnMasse', log, [fichier]);
  });

  // ─── Vocal ───
  ecouter(client, Events.VoiceStateUpdate, async (ancien, nouveau) => {
    const membre = nouveau.member ?? ancien.member;
    if (!membre) return;
    const guild = nouveau.guild;
    const cle = `${guild.id}-${membre.id}`;
    const qui = decrireUtilisateur(membre.user);

    if (ancien.channelId !== nouveau.channelId) {
      let log;
      if (!ancien.channelId) {
        entreesVocal.set(cle, Date.now());
        log = nouveauLog('🔊 Connexion vocale', COULEURS.vert).setDescription(`${qui}\na rejoint ${nouveau.channel}`);
      } else if (!nouveau.channelId) {
        const debut = entreesVocal.get(cle);
        entreesVocal.delete(cle);
        log = nouveauLog('🔇 Déconnexion vocale', COULEURS.rouge).setDescription(
          `${qui}\na quitté ${ancien.channel}${debut ? `\nResté ${duree(Date.now() - debut)}` : ''}`,
        );
      } else {
        log = nouveauLog('🔀 Changement de salon vocal', COULEURS.orange).setDescription(`${qui}\n${ancien.channel} → ${nouveau.channel}`);
      }
      return envoyerLog(guild, 'vocal', log.setFooter(pied(`ID ${membre.id}`)));
    }

    const changements = [];
    const verifier = (propriete, active, desactive) => {
      if (ancien[propriete] != null && ancien[propriete] !== nouveau[propriete]) changements.push(nouveau[propriete] ? active : desactive);
    };
    verifier('serverMute', 'Rendu muet par un modérateur', 'N\'est plus muet (modérateur)');
    verifier('serverDeaf', 'Rendu sourd par un modérateur', 'N\'est plus sourd (modérateur)');
    verifier('selfMute', 'A coupé son micro', 'A réactivé son micro');
    verifier('selfDeaf', 'A coupé son casque', 'A réactivé son casque');
    verifier('streaming', 'A lancé un partage d\'écran', 'A arrêté son partage d\'écran');
    verifier('selfVideo', 'A allumé sa caméra', 'A éteint sa caméra');
    if (!changements.length) return;

    const log = nouveauLog('🎙️ Vocal', COULEURS.gris)
      .setDescription(`${qui} dans ${nouveau.channel}\n${changements.map((c) => `• ${c}`).join('\n')}`)
      .setFooter(pied(`ID ${membre.id}`));
    await envoyerLog(guild, 'vocalDetails', log);
  });

  // ─── Journal d'audit (qui a fait quoi) ───
  ecouter(client, Events.GuildAuditLogEntryCreate, async (entree, guild) => gererAudit(entree, guild));
}

// Appelé depuis index.js à chaque commande slash utilisée
export async function logCommande(interaction) {
  if (!interaction.guild) return;
  const options = interaction.options.data
    .map((o) => `${o.name} : ${o.user ?? o.channel ?? o.role ?? o.attachment?.name ?? o.value}`)
    .join(' · ');
  const log = nouveauLog('⌨️ Commande utilisée', COULEURS.bleu)
    .setDescription(`${decrireUtilisateur(interaction.user)}\na utilisé \`/${interaction.commandName}\` dans ${interaction.channel}${options ? `\nOptions : ${options}` : ''}`)
    .setFooter(pied(`ID ${interaction.user.id}`));
  await envoyerLog(interaction.guild, 'commandes', log);
}
