import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContainerBuilder,
  Events,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  OverwriteType,
  PermissionFlagsBits,
  SeparatorBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { estEquipe, salonConfig } from './config.js';
import { ouvrirDonnees } from './donnees.js';
import { COULEURS, couper, decrireUtilisateur, duree, envoyerLog, horodatage, nouveauLog } from './logs.js';

// Tous les identifiants commencent par "ticket:"
//   ticket:ouvrir:<type>   → bouton du panneau public
//   ticket:form:<type>     → formulaire d'ouverture
//   ticket:prendre         → l'équipe prend le ticket en charge
//   ticket:fermer          → bouton Fermer (ouvre le formulaire de fermeture)
//   ticket:cloture         → formulaire de fermeture (raison facultative)
export const PREFIXE_TICKET = 'ticket:';
const COULEUR_TICKET = 0xdfff3a;
const DELAI_SUPPRESSION = 10_000; // le salon est supprimé 10 s après la fermeture

export const TYPES_TICKET = {
  aide: { emoji: '❓', nom: 'Aide sur l\'appli', style: ButtonStyle.Primary },
  signalement: { emoji: '🚨', nom: 'Signaler un membre', style: ButtonStyle.Danger },
  partenariat: { emoji: '🤝', nom: 'Partenariat', style: ButtonStyle.Secondary },
  autre: { emoji: '💬', nom: 'Autre demande', style: ButtonStyle.Secondary },
};

// tickets[serveur] = { compteur, ouverts: { [salonId]: { numero, auteur, type, sujet, details, date, prisPar } } }
const store = ouvrirDonnees('tickets', { serveurs: {} });
const serveur = (guildId) => (store.data.serveurs[guildId] ??= { compteur: 0, ouverts: {} });
export const ticketDuSalon = (salon) => serveur(salon.guildId).ouverts[salon.id] ?? null;
const ticketDeMembre = (guildId, userId) =>
  Object.entries(serveur(guildId).ouverts).find(([, t]) => t.auteur === userId)?.[0] ?? null;
const numeroTexte = (n) => String(n).padStart(4, '0');

// ─── Panneau public ───
export function creerPanneauTickets() {
  const texte = [
    '## 🎫 Besoin d\'aide ?',
    'Ouvre un ticket : un **salon privé** est créé entre toi et l\'équipe.',
    '',
    ...Object.values(TYPES_TICKET).map((t) => `${t.emoji} **${t.nom}**`),
    '',
    '-# Un seul ticket ouvert à la fois · pour un bug de l\'appli, les Testeurs ont leur salon dédié',
  ].join('\n');
  const boutons = new ActionRowBuilder().addComponents(
    Object.entries(TYPES_TICKET).map(([cle, t]) =>
      new ButtonBuilder().setCustomId(`${PREFIXE_TICKET}ouvrir:${cle}`).setLabel(t.nom).setEmoji(t.emoji).setStyle(t.style),
    ),
  );
  const conteneur = new ContainerBuilder()
    .setAccentColor(COULEUR_TICKET)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(texte))
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(boutons);
  return { components: [conteneur], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

const champTexte = (id, label, { long = false, max = 100, exemple = '', requis = true } = {}) =>
  new LabelBuilder()
    .setLabel(label)
    .setTextInputComponent(
      new TextInputBuilder()
        .setCustomId(id)
        .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setMaxLength(max)
        .setPlaceholder(exemple)
        .setRequired(requis),
    );

// ─── Clic sur un type de ticket ───
async function demanderOuverture(interaction, type) {
  if (!TYPES_TICKET[type]) return;
  const existant = ticketDeMembre(interaction.guildId, interaction.user.id);
  if (existant && interaction.guild.channels.cache.has(existant)) {
    return interaction.reply({ content: `🎫 Tu as déjà un ticket ouvert : <#${existant}>`, flags: MessageFlags.Ephemeral });
  }
  const t = TYPES_TICKET[type];
  return interaction.showModal(
    new ModalBuilder()
      .setCustomId(`${PREFIXE_TICKET}form:${type}`)
      .setTitle(`${t.emoji} ${t.nom}`)
      .addLabelComponents(
        champTexte('sujet', 'Sujet', { exemple: type === 'signalement' ? 'Pseudo du membre et ce qui s\'est passé' : 'En quelques mots' }),
        champTexte('details', 'Explique ta demande', {
          long: true,
          max: 1500,
          requis: false,
          exemple: 'Plus tu donnes de détails, plus on t\'aide vite. Les captures, c\'est dans le ticket.',
        }),
      ),
  );
}

// Rôles qui voient la catégorie des tickets (Modérateur, Co-Fondateur…) : on les mentionne à l'ouverture
function rolesSupport(categorie) {
  return categorie.permissionOverwrites.cache
    .filter((o) => o.type === OverwriteType.Role && o.id !== categorie.guild.id && o.allow.has(PermissionFlagsBits.ViewChannel))
    .map((o) => o.id);
}

export function messageTicket(ticket, { roles = [], ferme = false } = {}) {
  const t = TYPES_TICKET[ticket.type] ?? TYPES_TICKET.autre;
  const texte = [
    `## ${t.emoji} Ticket #${numeroTexte(ticket.numero)} · ${t.nom}`,
    `<@${ticket.auteur}>, l'équipe arrive ! Ajoute ici tout ce qui peut aider (captures, liens…).`,
    '',
    `**Sujet :** ${ticket.sujet}`,
    ...(ticket.details ? ['>>> ' + ticket.details] : []),
  ].join('\n');
  const pied = [
    `-# Ouvert ${horodatage(ticket.date, 'R')}`,
    ticket.prisPar ? `pris en charge par <@${ticket.prisPar}>` : null,
    roles.length ? roles.map((r) => `<@&${r}>`).join(' ') : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const boutons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIXE_TICKET}prendre`)
      .setLabel(ticket.prisPar ? 'Pris en charge' : 'Prendre en charge')
      .setEmoji('🙋')
      .setStyle(ButtonStyle.Success)
      .setDisabled(Boolean(ticket.prisPar) || ferme),
    new ButtonBuilder()
      .setCustomId(`${PREFIXE_TICKET}fermer`)
      .setLabel('Fermer')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(ferme),
  );
  return {
    components: [
      new ContainerBuilder()
        .setAccentColor(ticket.prisPar ? COULEURS.vert : COULEUR_TICKET)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(texte), new TextDisplayBuilder().setContent(pied))
        .addSeparatorComponents(new SeparatorBuilder())
        .addActionRowComponents(boutons),
    ],
    flags: MessageFlags.IsComponentsV2,
  };
}

// ─── Formulaire envoyé : création du salon privé ───
async function ouvrirTicket(interaction, type) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = interaction.guild;
  const existant = ticketDeMembre(guild.id, interaction.user.id);
  if (existant && guild.channels.cache.has(existant)) return interaction.editReply(`🎫 Tu as déjà un ticket ouvert : <#${existant}>`);

  const categorie = await salonConfig(guild, 'categorieTickets');
  if (categorie?.type !== ChannelType.GuildCategory) {
    return interaction.editReply('⚠️ Les tickets ne sont pas configurés. Préviens un Modérateur.');
  }

  const donnees = serveur(guild.id);
  const numero = ++donnees.compteur;
  const pseudo = interaction.user.username.replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'membre';
  const acces = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.AttachFiles,
    PermissionFlagsBits.EmbedLinks,
  ];
  const salon = await guild.channels.create({
    name: `「🎫」${numeroTexte(numero)}-${pseudo}`,
    type: ChannelType.GuildText,
    parent: categorie,
    topic: `Ticket de ${interaction.user.username} · ${TYPES_TICKET[type].nom}`,
    permissionOverwrites: [
      // Mêmes droits que la catégorie (équipe), plus le membre et le bot
      ...categorie.permissionOverwrites.cache.map((o) => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny })),
      { id: interaction.user.id, type: OverwriteType.Member, allow: acces },
      { id: interaction.client.user.id, type: OverwriteType.Member, allow: [...acces, PermissionFlagsBits.ManageChannels] },
    ],
    reason: `Ticket #${numeroTexte(numero)} ouvert par ${interaction.user.username}`,
  });

  const ticket = {
    numero,
    auteur: interaction.user.id,
    type,
    sujet: interaction.fields.getTextInputValue('sujet').trim(),
    details: interaction.fields.getTextInputValue('details')?.trim() || null,
    date: Date.now(),
    prisPar: null,
  };
  donnees.ouverts[salon.id] = ticket;
  store.sauver();

  const roles = rolesSupport(categorie);
  const message = await salon.send({ ...messageTicket(ticket, { roles }), allowedMentions: { users: [ticket.auteur], roles } });
  ticket.messageId = message.id;
  store.sauver();
  await message.pin().catch(() => {});

  await interaction.editReply(`✅ Ton ticket est ouvert : ${salon}`);
  const log = nouveauLog(`🎫 Ticket #${numeroTexte(numero)} ouvert`, COULEURS.bleu).addFields(
    { name: 'Membre', value: decrireUtilisateur(interaction.user), inline: true },
    { name: 'Type', value: `${TYPES_TICKET[type].emoji} ${TYPES_TICKET[type].nom}`, inline: true },
    { name: 'Salon', value: `${salon}`, inline: true },
    { name: 'Sujet', value: couper(ticket.sujet) },
  );
  await envoyerLog(guild, 'tickets', log);
}

// ─── L'équipe prend le ticket en charge ───
async function prendre(interaction) {
  const ticket = ticketDuSalon(interaction.channel);
  if (!ticket) return interaction.reply({ content: '❌ Ce ticket n\'existe plus.', flags: MessageFlags.Ephemeral });
  if (!estEquipe(interaction.member)) {
    return interaction.reply({ content: '❌ Seule l\'équipe peut prendre un ticket en charge.', flags: MessageFlags.Ephemeral });
  }
  if (ticket.prisPar) return interaction.reply({ content: `Déjà pris en charge par <@${ticket.prisPar}>.`, flags: MessageFlags.Ephemeral });
  ticket.prisPar = interaction.user.id;
  store.sauver();
  await interaction.update(messageTicket(ticket));
  await interaction.channel.send({
    content: `🙋 ${interaction.user} prend en charge ton ticket, <@${ticket.auteur}> !`,
    allowedMentions: { users: [ticket.auteur] },
  });
}

// ─── Fermeture (bouton → formulaire avec raison facultative) ───
function peutFermer(membre, ticket) {
  return membre.id === ticket.auteur || estEquipe(membre);
}

async function demanderFermeture(interaction) {
  const ticket = ticketDuSalon(interaction.channel);
  if (!ticket) return interaction.reply({ content: '❌ Ce ticket n\'existe plus.', flags: MessageFlags.Ephemeral });
  if (!peutFermer(interaction.member, ticket)) {
    return interaction.reply({ content: '❌ Seuls l\'auteur du ticket et l\'équipe peuvent le fermer.', flags: MessageFlags.Ephemeral });
  }
  return interaction.showModal(
    new ModalBuilder()
      .setCustomId(`${PREFIXE_TICKET}cloture`)
      .setTitle(`Fermer le ticket #${numeroTexte(ticket.numero)}`)
      .addLabelComponents(
        champTexte('raison', 'Raison (facultatif)', { long: true, max: 500, requis: false, exemple: 'Problème réglé 👍' }),
      ),
  );
}

// Texte d'un message, y compris celui des messages "V2" du bot (sans champ content)
function texteComposants(composants = []) {
  const morceaux = [];
  for (const c of composants) {
    if (c.content) morceaux.push(c.content);
    if (c.components) morceaux.push(...texteComposants(c.components));
  }
  return morceaux;
}

async function creerTranscription(salon, ticket) {
  const messages = [];
  let avant;
  while (messages.length < 2000) {
    const lot = await salon.messages.fetch({ limit: 100, before: avant });
    if (!lot.size) break;
    messages.push(...lot.values());
    avant = lot.last().id;
    if (lot.size < 100) break;
  }
  messages.reverse();

  const date = (ms) => new Date(ms).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
  const t = TYPES_TICKET[ticket.type] ?? TYPES_TICKET.autre;
  const lignes = [
    `Ticket #${numeroTexte(ticket.numero)} · ${t.nom}`,
    `Salon : ${salon.name}`,
    `Ouvert le ${date(ticket.date)}`,
    `Sujet : ${ticket.sujet}`,
    '─'.repeat(50),
  ];
  for (const m of messages) {
    const contenu = [
      m.content,
      ...texteComposants(m.components),
      ...m.embeds.map((e) => [e.title, e.description].filter(Boolean).join(' : ')),
      ...m.attachments.map((a) => `[fichier] ${a.name} ${a.url}`),
    ].filter(Boolean);
    lignes.push(`[${date(m.createdTimestamp)}] ${m.author.username}${m.author.bot ? ' (bot)' : ''} : ${contenu.join('\n    ') || '(message vide)'}`);
  }
  return {
    fichier: new AttachmentBuilder(Buffer.from(lignes.join('\n'), 'utf8'), { name: `ticket-${numeroTexte(ticket.numero)}.txt` }),
    nombre: messages.length,
  };
}

// Ferme le ticket : transcription dans les logs et en MP, puis suppression du salon
export async function fermerTicket(salon, par, raison) {
  const donnees = serveur(salon.guildId);
  const ticket = donnees.ouverts[salon.id];
  if (!ticket || ticket.fermeture) return false;
  ticket.fermeture = true; // évite deux fermetures en même temps

  // Plus personne ne peut écrire pendant les 10 s avant la suppression
  await salon.permissionOverwrites.edit(ticket.auteur, { SendMessages: false }).catch(() => {});
  if (ticket.messageId) {
    const message = await salon.messages.fetch(ticket.messageId).catch(() => null);
    await message?.edit(messageTicket(ticket, { ferme: true })).catch(() => {});
  }

  const t = TYPES_TICKET[ticket.type] ?? TYPES_TICKET.autre;
  const resume = (titre) =>
    nouveauLog(titre, COULEURS.rouge).addFields(
      { name: 'Membre', value: `<@${ticket.auteur}>`, inline: true },
      { name: 'Type', value: `${t.emoji} ${t.nom}`, inline: true },
      { name: 'Fermé par', value: decrireUtilisateur(par), inline: true },
      { name: 'Sujet', value: couper(ticket.sujet) },
      { name: 'Raison', value: couper(raison ?? '*(aucune)*') },
      {
        name: 'Durée',
        value: `${duree(Date.now() - ticket.date)}${ticket.prisPar ? ` · pris en charge par <@${ticket.prisPar}>` : ''}`,
      },
    );

  let transcription = null;
  try {
    transcription = await creerTranscription(salon, ticket);
  } catch (erreur) {
    console.error(`Transcription du ticket #${ticket.numero} :`, erreur.message);
  }
  const fichiers = () => (transcription ? [transcription.fichier] : []);
  const log = resume(`🔒 Ticket #${numeroTexte(ticket.numero)} fermé`);
  if (transcription) log.setFooter({ text: `${transcription.nombre} message(s) dans la transcription` });
  await envoyerLog(salon.guild, 'tickets', log, fichiers());

  const auteur = await salon.client.users.fetch(ticket.auteur).catch(() => null);
  await auteur
    ?.send({
      content:
        `🔒 Ton ticket **#${numeroTexte(ticket.numero)}** sur ${salon.guild.name} a été fermé par ${par.username}.` +
        `${raison ? `\n> ${raison}` : ''}\nVoici la copie de la conversation. Merci et à bientôt 💛`,
      files: fichiers(),
    })
    .catch(() => {});

  delete donnees.ouverts[salon.id];
  store.sauver();
  setTimeout(() => salon.delete(`Ticket #${numeroTexte(ticket.numero)} fermé par ${par.username}`).catch(() => {}), DELAI_SUPPRESSION);
  return true;
}

export const annonceFermeture = (par, raison) => ({
  content: `🔒 Ticket fermé par ${par}${raison ? ` : ${raison}` : ''}. Le salon sera supprimé ${horodatage(Date.now() + DELAI_SUPPRESSION, 'R')}.`,
  allowedMentions: { parse: [] },
});

async function cloturer(interaction) {
  const ticket = ticketDuSalon(interaction.channel);
  if (!ticket || ticket.fermeture || !peutFermer(interaction.member, ticket)) {
    return interaction.reply({ content: '❌ Impossible de fermer ce ticket.', flags: MessageFlags.Ephemeral });
  }
  const raison = interaction.fields.getTextInputValue('raison')?.trim() || null;
  await interaction.reply(annonceFermeture(interaction.user, raison));
  await fermerTicket(interaction.channel, interaction.user, raison);
}

// ─── Aiguillage de toutes les interactions "ticket:" ───
export async function gererTicket(interaction) {
  const [action, type] = interaction.customId.slice(PREFIXE_TICKET.length).split(':');
  if (interaction.isButton() && action === 'ouvrir') return demanderOuverture(interaction, type);
  if (interaction.isModalSubmit() && action === 'form') return ouvrirTicket(interaction, type);
  if (interaction.isButton() && action === 'prendre') return prendre(interaction);
  if (interaction.isButton() && action === 'fermer') return demanderFermeture(interaction);
  if (interaction.isModalSubmit() && action === 'cloture') return cloturer(interaction);
}

// Salon d'un ticket supprimé à la main : on l'oublie
export function brancherTickets(client) {
  client.on(Events.ChannelDelete, (salon) => {
    const donnees = store.data.serveurs[salon.guildId];
    if (donnees?.ouverts[salon.id]) {
      delete donnees.ouverts[salon.id];
      store.sauver();
    }
  });
}
