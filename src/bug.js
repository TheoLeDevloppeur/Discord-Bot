import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  EmbedBuilder,
  FileUploadBuilder,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { boutonsSuivi, champStatutInitial } from './suiviBug.js';
import { compterBug } from './stockage.js';

// Identifiants reconnus par le bot, même après un redémarrage
export const ID_BOUTON_BUG = 'bug:signaler';
export const ID_FORMULAIRE_BUG = 'bug:formulaire';

// Le texte du panneau est dans assets/bugs.md : modifie-le là, puis relance /panneau-bug
const FICHIER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'bugs.md');
const COULEUR_BUG = 0xe5484d;

const CHAMPS = { titre: 'titre', appareil: 'appareil', etapes: 'etapes', resultat: 'resultat', captures: 'captures' };
const DELAI_ENTRE_DEUX_BUGS = 2 * 60 * 1000; // 2 minutes, pour éviter le spam
const derniersEnvois = new Map(); // id du membre → date du dernier bug envoyé

// Temps restant (en secondes) avant que le membre puisse renvoyer un bug, 0 s'il peut
export function attenteAvantBug(membreId) {
  const restant = (derniersEnvois.get(membreId) ?? 0) + DELAI_ENTRE_DEUX_BUGS - Date.now();
  return restant > 0 ? Math.ceil(restant / 1000) : 0;
}

// Message public : l'explication + le bouton "Signaler un bug"
export function creerPanneauBug() {
  const bouton = new ButtonBuilder()
    .setCustomId(ID_BOUTON_BUG)
    .setLabel('Signaler un bug')
    .setEmoji('🐛')
    .setStyle(ButtonStyle.Danger);

  const conteneur = new ContainerBuilder()
    .setAccentColor(COULEUR_BUG)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(readFileSync(FICHIER, 'utf8').trim()))
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(new ActionRowBuilder().addComponents(bouton));

  return { components: [conteneur], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

function champTexte(id, label, description, { long = false, max = 100, exemple = '' } = {}) {
  return new LabelBuilder()
    .setLabel(label)
    .setDescription(description)
    .setTextInputComponent(
      new TextInputBuilder()
        .setCustomId(id)
        .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setMaxLength(max)
        .setPlaceholder(exemple)
        .setRequired(true),
    );
}

// Le formulaire qui s'ouvre quand on clique sur le bouton
export function creerFormulaireBug() {
  return new ModalBuilder()
    .setCustomId(ID_FORMULAIRE_BUG)
    .setTitle('🐛 Signaler un bug')
    .addLabelComponents(
      champTexte(CHAMPS.titre, 'Titre', 'Le bug en une phrase', { exemple: 'L\'appli plante quand j\'ajoute un concert' }),
      champTexte(CHAMPS.appareil, 'Appareil', 'Téléphone, système et version de l\'appli', { exemple: 'iPhone 13, iOS 18, appli v1.2' }),
      champTexte(CHAMPS.etapes, 'Ce que tu as fait', 'Étape par étape, pour qu\'on puisse le refaire', {
        long: true,
        max: 1000,
        exemple: '1. J\'ouvre l\'appli\n2. Je vais dans Ma collection\n3. J\'appuie sur +',
      }),
      champTexte(CHAMPS.resultat, 'Ce qui s\'est passé', 'Et ce qui aurait dû se passer', {
        long: true,
        max: 1000,
        exemple: 'L\'appli se ferme. Elle devrait ouvrir la recherche d\'artiste.',
      }),
      new LabelBuilder()
        .setLabel('Captures d\'écran')
        .setDescription('Optionnel : jusqu\'à 3 images ou vidéos')
        .setFileUploadComponent(
          new FileUploadBuilder().setCustomId(CHAMPS.captures).setMinValues(0).setMaxValues(3).setRequired(false),
        ),
    );
}

// Clic sur "Signaler un bug" : ouvre le formulaire (sauf si le membre vient d'en envoyer un)
export async function gererBoutonBug(interaction) {
  const attente = attenteAvantBug(interaction.user.id);
  if (attente > 0) {
    return interaction.reply({
      content: `⏳ Tu viens d'envoyer un bug. Réessaie dans ${attente} seconde${attente > 1 ? 's' : ''}.`,
      flags: MessageFlags.Ephemeral,
    });
  }
  return interaction.showModal(creerFormulaireBug());
}

// Formulaire envoyé : le bug part dans le salon de l'équipe (BUG_EQUIPE_CHANNEL_ID dans .env)
export async function gererFormulaireBug(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const id = process.env.BUG_EQUIPE_CHANNEL_ID;
  const salon = id ? await interaction.guild.channels.fetch(id).catch(() => null) : null;
  if (!salon?.isTextBased()) {
    console.warn('⚠️ BUG_EQUIPE_CHANNEL_ID manquant ou salon introuvable : le bug n\'a pas pu être transmis.');
    return interaction.editReply('⚠️ Le salon de l\'équipe n\'est pas configuré. Préviens un Modérateur.');
  }

  const champ = (cle) => interaction.fields.getTextInputValue(cle).trim();
  const captures = [...(interaction.fields.getUploadedFiles(CHAMPS.captures)?.values() ?? [])];

  const fiche = new EmbedBuilder()
    .setColor(COULEUR_BUG)
    .setTitle(champ(CHAMPS.titre).slice(0, 256))
    .addFields(
      // Statut, auteur et appareil sur une seule ligne
      champStatutInitial(),
      { name: 'Signalé par', value: `${interaction.user}`, inline: true },
      { name: 'Appareil', value: champ(CHAMPS.appareil), inline: true },
      { name: 'Ce que j\'ai fait', value: champ(CHAMPS.etapes) },
      { name: 'Ce qui s\'est passé', value: champ(CHAMPS.resultat) },
    )
    .setTimestamp();

  const envoyer = (fichiers) =>
    salon.send({
      embeds: [fiche],
      files: fichiers,
      components: boutonsSuivi('nouveau', interaction.user.id),
      allowedMentions: { parse: [] },
    });

  try {
    await envoyer(captures.map((c) => ({ attachment: c.url, name: c.name })));
  } catch (erreur) {
    // Fichier trop lourd ou illisible : on envoie quand même, avec les liens des captures
    if (captures.length === 0) throw erreur;
    console.warn('Captures non jointes au bug, envoi avec des liens :', erreur.message);
    fiche.addFields({ name: 'Captures', value: captures.map((c) => `[${c.name}](${c.url})`).join('\n') });
    await envoyer([]);
  }

  derniersEnvois.set(interaction.user.id, Date.now());
  compterBug(interaction.guildId, interaction.user.id); // affiché dans /fiche
  return interaction.editReply('✅ Merci ! Ton bug a été envoyé à l\'équipe. On s\'en occupe 🛠️');
}
