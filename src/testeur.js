import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  EmbedBuilder,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { estEquipe, roleConfig, salonConfig } from './config.js';
import { ouvrirDonnees } from './donnees.js';
import { COULEURS, couper, decrireUtilisateur, duree, envoyerLog, horodatage, nouveauLog } from './logs.js';
import { lireDossier } from './stockage.js';
import { niveauDe } from './niveaux.js';

// Tous les identifiants commencent par "testeur:"
//   testeur:postuler            → bouton du panneau public
//   testeur:formulaire          → formulaire de candidature
//   testeur:accepter:<membre>   → bouton de l'équipe
//   testeur:refuser:<membre>    → bouton de l'équipe (ouvre le formulaire de refus)
//   testeur:refus:<membre>      → formulaire de refus (raison facultative)
export const PREFIXE_TESTEUR = 'testeur:';
const FICHIER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'testeur.md');
const COULEUR_TESTEUR = 0xdfff3a;
const DELAI_APRES_REFUS = 7 * 24 * 3600 * 1000; // on peut repostuler 7 jours après un refus

const CHAMPS = { appareil: 'appareil', motivation: 'motivation', concerts: 'concerts', experience: 'experience' };

// candidatures[serveur][membre] = { statut: 'attente' | 'acceptee' | 'refusee', date, messageId }
const store = ouvrirDonnees('candidatures', { serveurs: {} });
const candidature = (guildId, userId) => store.data.serveurs[guildId]?.[userId] ?? null;
function enregistrer(guildId, userId, valeurs) {
  (store.data.serveurs[guildId] ??= {})[userId] = { ...candidature(guildId, userId), ...valeurs };
  store.sauver();
}

// ─── Panneau public ───
export function creerPanneauTesteur() {
  const bouton = new ButtonBuilder()
    .setCustomId(`${PREFIXE_TESTEUR}postuler`)
    .setLabel('Postuler')
    .setEmoji('🧪')
    .setStyle(ButtonStyle.Success);
  const conteneur = new ContainerBuilder()
    .setAccentColor(COULEUR_TESTEUR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(readFileSync(FICHIER, 'utf8').trim()))
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(new ActionRowBuilder().addComponents(bouton));
  return { components: [conteneur], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

const champTexte = (id, label, description, { long = false, max = 100, exemple = '', requis = true } = {}) =>
  new LabelBuilder()
    .setLabel(label)
    .setDescription(description)
    .setTextInputComponent(
      new TextInputBuilder()
        .setCustomId(id)
        .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setMaxLength(max)
        .setPlaceholder(exemple)
        .setRequired(requis),
    );

function creerFormulaireCandidature() {
  return new ModalBuilder()
    .setCustomId(`${PREFIXE_TESTEUR}formulaire`)
    .setTitle('🧪 Candidature Testeur')
    .addLabelComponents(
      champTexte(CHAMPS.appareil, 'Ton téléphone', 'Modèle et système', { exemple: 'iPhone 13, iOS 18 / Pixel 8, Android 15' }),
      champTexte(CHAMPS.motivation, 'Pourquoi veux-tu être Testeur ?', 'Quelques phrases suffisent', {
        long: true,
        max: 800,
        exemple: 'Je vais souvent en concert et j\'aime trouver ce qui peut être amélioré…',
      }),
      champTexte(CHAMPS.concerts, 'Combien de concerts par an ?', 'À peu près', { max: 50, exemple: '5 à 10' }),
      champTexte(CHAMPS.experience, 'As-tu déjà testé une appli ?', 'Optionnel : laquelle, comment ça s\'est passé', {
        long: true,
        max: 500,
        requis: false,
        exemple: 'Oui, la bêta de…',
      }),
    );
}

// ─── Clic sur "Postuler" ───
async function postuler(interaction) {
  const repondre = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  const role = roleConfig(interaction.guild, 'roleTesteur');
  if (role && interaction.member.roles.cache.has(role.id)) return repondre('🧪 Tu es déjà Testeur !');

  const c = candidature(interaction.guildId, interaction.user.id);
  if (c?.statut === 'attente') return repondre('⏳ Ta candidature est déjà en cours de lecture par l\'équipe. Tu recevras la réponse en MP.');
  if (c?.statut === 'refusee' && Date.now() - c.date < DELAI_APRES_REFUS) {
    return repondre(`⏳ Tu pourras repostuler ${horodatage(c.date + DELAI_APRES_REFUS, 'R')}.`);
  }
  return interaction.showModal(creerFormulaireCandidature());
}

// ─── Formulaire envoyé : la candidature part dans le salon de l'équipe ───
async function recevoirCandidature(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const salon = await salonConfig(interaction.guild, 'salonCandidatures');
  if (!salon) return interaction.editReply('⚠️ Les candidatures ne sont pas configurées. Préviens un Modérateur.');

  const champ = (cle) => interaction.fields.getTextInputValue(cle)?.trim() || '*(non renseigné)*';
  const membre = interaction.member;
  const dossier = lireDossier(interaction.guildId, membre.id);
  const fiche = new EmbedBuilder()
    .setTitle(`🧪 Candidature de ${membre.displayName}`)
    .setColor(COULEUR_TESTEUR)
    .setThumbnail(membre.displayAvatarURL())
    .setDescription(decrireUtilisateur(membre.user))
    .addFields(
      { name: 'Statut', value: '**En attente**', inline: true },
      { name: 'Téléphone', value: champ(CHAMPS.appareil), inline: true },
      { name: 'Concerts / an', value: champ(CHAMPS.concerts), inline: true },
      { name: 'Motivation', value: couper(champ(CHAMPS.motivation)) },
      { name: 'Expérience de test', value: couper(champ(CHAMPS.experience)) },
      {
        name: 'Infos',
        value: [
          `Compte créé il y a ${duree(Date.now() - membre.user.createdTimestamp)}`,
          `Sur le serveur depuis ${membre.joinedTimestamp ? duree(Date.now() - membre.joinedTimestamp) : '?'}`,
          `Niveau ${niveauDe(interaction.guildId, membre.id)}`,
          `${dossier.avertissements.length} avertissement(s) · ${dossier.bugs} bug(s) signalé(s)`,
        ].join('\n'),
      },
    )
    .setFooter({ text: `Membre ${membre.id}` })
    .setTimestamp();

  const message = await salon.send({ embeds: [fiche], components: [boutonsEquipe(membre.id)], allowedMentions: { parse: [] } });
  enregistrer(interaction.guildId, membre.id, { statut: 'attente', date: Date.now(), messageId: message.id });
  return interaction.editReply('✅ Candidature envoyée ! L\'équipe va la lire, tu recevras la réponse en MP 📩');
}

function boutonsEquipe(membreId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIXE_TESTEUR}accepter:${membreId}`).setLabel('Accepter').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIXE_TESTEUR}refuser:${membreId}`).setLabel('Refuser').setEmoji('✖️').setStyle(ButtonStyle.Danger),
  );
}

// Met à jour la fiche de candidature (statut, couleur, boutons retirés)
async function cloturer(interaction, { statut, couleur, raison }) {
  const fiche = EmbedBuilder.from(interaction.message.embeds[0]);
  const champs = fiche.data.fields ?? [];
  const i = champs.findIndex((c) => c.name === 'Statut');
  const valeur = `**${statut}**\npar ${interaction.user}`;
  if (i >= 0) champs[i] = { ...champs[i], value: valeur };
  if (raison) champs.push({ name: 'Raison du refus', value: couper(raison) });
  fiche.setFields(champs).setColor(couleur);
  // (marche aussi pour le formulaire de refus : il a été ouvert depuis ce message)
  return interaction.update({ embeds: [fiche], components: [] });
}

// ─── L'équipe accepte ───
async function accepter(interaction, membreId) {
  const repondre = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (!estEquipe(interaction.member)) return repondre('❌ Seule l\'équipe peut répondre aux candidatures.');
  const role = roleConfig(interaction.guild, 'roleTesteur');
  if (!role) return repondre('⚠️ Rôle Testeur introuvable. Relance `/installer`.');

  const membre = await interaction.guild.members.fetch(membreId).catch(() => null);
  if (!membre) {
    enregistrer(interaction.guildId, membreId, { statut: 'refusee', date: Date.now() });
    return cloturer(interaction, { statut: 'Annulée (membre parti)', couleur: COULEURS.gris });
  }
  try {
    await membre.roles.add(role, `Candidature Testeur acceptée par ${interaction.user.username}`);
  } catch (erreur) {
    return repondre(`❌ Je n'ai pas pu donner le rôle ${role} (${erreur.message}).`);
  }
  enregistrer(interaction.guildId, membreId, { statut: 'acceptee', date: Date.now() });
  await cloturer(interaction, { statut: 'Acceptée', couleur: COULEURS.vert });

  const salonInstall = interaction.guild.channels.cache.find((c) => c.name.includes('Comment') && c.parent?.name.includes('TESTS'));
  await membre
    .send(
      `🎉 Bonne nouvelle : ta candidature **Testeur** sur ${interaction.guild.name} est acceptée !\n` +
        `Tu as maintenant accès aux salons de test${salonInstall ? `. Commence par ${salonInstall} pour installer l'appli` : ''}. Merci pour ton aide 🧪`,
    )
    .catch(() => {});
  await journal(interaction, membre.user, 'Acceptée', COULEURS.vert);
}

// ─── L'équipe refuse : formulaire pour une raison facultative ───
async function demanderRefus(interaction, membreId) {
  if (!estEquipe(interaction.member)) {
    return interaction.reply({ content: '❌ Seule l\'équipe peut répondre aux candidatures.', flags: MessageFlags.Ephemeral });
  }
  return interaction.showModal(
    new ModalBuilder()
      .setCustomId(`${PREFIXE_TESTEUR}refus:${membreId}`)
      .setTitle('Refuser la candidature')
      .addLabelComponents(
        champTexte('raison', 'Raison (envoyée au membre)', 'Optionnel : laisse vide pour un refus sans explication', {
          long: true,
          max: 500,
          requis: false,
          exemple: 'On a assez de testeurs sur iPhone pour le moment…',
        }),
      ),
  );
}

async function refuser(interaction, membreId) {
  const raison = interaction.fields.getTextInputValue('raison')?.trim() || null;
  enregistrer(interaction.guildId, membreId, { statut: 'refusee', date: Date.now() });
  await cloturer(interaction, { statut: 'Refusée', couleur: COULEURS.rouge, raison });

  const user = await interaction.client.users.fetch(membreId).catch(() => null);
  await user
    ?.send(
      `Merci d'avoir postulé pour être **Testeur** sur ${interaction.guild.name}. Ta candidature n'a pas été retenue cette fois-ci.` +
        `${raison ? `\n> ${raison}` : ''}\nTu pourras repostuler dans 7 jours 💛`,
    )
    .catch(() => {});
  if (user) await journal(interaction, user, 'Refusée', COULEURS.rouge, raison);
}

async function journal(interaction, user, decision, couleur, raison) {
  const log = nouveauLog(`🧪 Candidature Testeur ${decision.toLowerCase()}`, couleur).addFields(
    { name: 'Membre', value: decrireUtilisateur(user), inline: true },
    { name: 'Par', value: decrireUtilisateur(interaction.user), inline: true },
  );
  if (raison) log.addFields({ name: 'Raison', value: couper(raison) });
  await envoyerLog(interaction.guild, 'moderation', log);
}

// ─── Aiguillage de toutes les interactions "testeur:" ───
export async function gererTesteur(interaction) {
  const [action, membreId] = interaction.customId.slice(PREFIXE_TESTEUR.length).split(':');
  if (interaction.isButton() && action === 'postuler') return postuler(interaction);
  if (interaction.isModalSubmit() && action === 'formulaire') return recevoirCandidature(interaction);
  if (interaction.isButton() && action === 'accepter') return accepter(interaction, membreId);
  if (interaction.isButton() && action === 'refuser') return demanderRefus(interaction, membreId);
  if (interaction.isModalSubmit() && action === 'refus') return refuser(interaction, membreId);
}
