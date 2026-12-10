import path from 'node:path';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  FileUploadBuilder,
  LabelBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  ModalBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';

// Tous les identifiants des annonces commencent par "annonce:"
//   annonce:nouvelle:<salon>:<notifier>:<rôle>  → formulaire d'une nouvelle annonce
//   annonce:modifier:<brouillon>                → formulaire pré-rempli (bouton Modifier)
//   annonce:<action>:<brouillon>                → boutons de l'aperçu
export const PREFIXE_ANNONCE = 'annonce:';
const CHAMPS = { titre: 'titre', sousTitre: 'sous-titre', texte: 'texte', image: 'image' };

// Annonces en attente de publication (aperçu affiché), oubliées après 15 minutes sans action
const brouillons = new Map();
const DUREE_BROUILLON = 15 * 60 * 1000;

// ─── Formulaire (vide pour une nouvelle annonce, pré-rempli pour une modification) ───
function creerFormulaire(customId, valeurs = {}) {
  const champ = (id, label, description, style, { requis = true, max, exemple }) => {
    const saisie = new TextInputBuilder().setCustomId(id).setStyle(style).setRequired(requis).setMaxLength(max).setPlaceholder(exemple);
    if (valeurs[id]) saisie.setValue(valeurs[id]);
    return new LabelBuilder().setLabel(label).setDescription(description).setTextInputComponent(saisie);
  };

  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(valeurs.titre ? '✏️ Modifier l\'annonce' : '📢 Nouvelle annonce')
    .addLabelComponents(
      champ(CHAMPS.titre, 'Titre', 'Le grand titre, tu peux mettre un emoji devant', TextInputStyle.Short, {
        max: 150,
        exemple: '🎟️ RapDex arrive',
      }),
      champ(CHAMPS.sousTitre, 'Sous-titre', 'Optionnel : une phrase en gras sous le titre', TextInputStyle.Short, {
        requis: false,
        max: 200,
        exemple: 'Le Dex des artistes que tu as vus en vrai.',
      }),
      champ(CHAMPS.texte, 'Texte', 'Le contenu. **gras**, *italique* et les listes marchent', TextInputStyle.Paragraph, {
        max: 3500,
        exemple: 'Le principe est simple :\n**01** — Tu vas à un concert\n**02** — Tu ajoutes l\'artiste dans l\'app',
      }),
      new LabelBuilder()
        .setLabel('Image')
        .setDescription(valeurs.image ? 'Laisse vide pour garder l\'image actuelle' : 'Optionnel : l\'image affichée sous l\'annonce')
        .setFileUploadComponent(new FileUploadBuilder().setCustomId(CHAMPS.image).setRequired(false).setMaxValues(1)),
    );
}

// Appelé par /annonce : le salon et les notifications sont gardés dans l'identifiant du formulaire
export const creerFormulaireAnnonce = ({ salonId, notifier, roleId }) =>
  creerFormulaire(`${PREFIXE_ANNONCE}nouvelle:${salonId}:${notifier}:${roleId ?? ''}`);

// ─── Construction du message ───
function texteAnnonce(b) {
  const mentions = [b.notifier === 'everyone' && '@everyone', b.notifier === 'here' && '@here', b.roleId && `<@&${b.roleId}>`]
    .filter(Boolean)
    .join(' ');
  let texte = `# ${b.titre}`;
  if (b.sousTitre) texte += `\n**${b.sousTitre}**`;
  texte += `\n\n${b.texte}`;
  if (mentions) texte += `\n\n${mentions}`;
  return texte;
}

// apercu = true : l'image vient directement du formulaire et personne n'est notifié
function messageAnnonce(b, { apercu }) {
  const nomImage = b.image ? `annonce${path.extname(b.image.name).toLowerCase() || '.png'}` : null;
  const composants = [new TextDisplayBuilder().setContent(texteAnnonce(b))];
  if (b.image) {
    composants.push(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(apercu ? b.image.url : `attachment://${nomImage}`)),
    );
  }
  return {
    components: composants,
    files: b.image && !apercu ? [{ attachment: b.image.url, name: nomImage }] : [],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: apercu
      ? { parse: [] }
      : { parse: b.notifier === 'aucun' ? [] : ['everyone'], roles: b.roleId ? [b.roleId] : [] },
  };
}

// L'aperçu privé : l'annonce + qui sera notifié + les boutons
function messageApercu(id, b) {
  const message = messageAnnonce(b, { apercu: true });
  const notifies = [b.notifier !== 'aucun' && `@${b.notifier}`, b.roleId && `<@&${b.roleId}>`].filter(Boolean).join(' et ') || 'personne';
  const bouton = (action, label, style) => new ButtonBuilder().setCustomId(`${PREFIXE_ANNONCE}${action}:${id}`).setLabel(label).setStyle(style);

  const boutons = [bouton('publier', 'Publier', ButtonStyle.Success), bouton('modifier', 'Modifier', ButtonStyle.Primary)];
  if (b.image) boutons.push(bouton('retirer-image', 'Retirer l\'image', ButtonStyle.Secondary));
  boutons.push(bouton('annuler', 'Annuler', ButtonStyle.Danger));

  message.components.push(
    new TextDisplayBuilder().setContent(`-# Aperçu visible par toi seul · Salon : <#${b.salonId}> · Notifie : ${notifies}`),
    new ActionRowBuilder().addComponents(boutons),
  );
  return message;
}

const texteSeul = (contenu) => ({ components: [new TextDisplayBuilder().setContent(contenu)] });

// Lit les champs du formulaire ; renvoie un message d'erreur si le fichier n'est pas une image
function lireFormulaire(interaction) {
  const image = interaction.fields.getUploadedFiles(CHAMPS.image)?.first();
  if (image && !/^(image|video)\//.test(image.contentType ?? '')) return { erreur: '❌ Le fichier doit être une image (ou une vidéo).' };
  return {
    titre: interaction.fields.getTextInputValue(CHAMPS.titre).trim(),
    sousTitre: interaction.fields.getTextInputValue(CHAMPS.sousTitre).trim(),
    texte: interaction.fields.getTextInputValue(CHAMPS.texte).trim(),
    image: image ? { url: image.url, name: image.name } : undefined, // undefined = pas de nouvelle image
  };
}

// ─── Formulaire envoyé (nouvelle annonce ou modification) ───
export async function gererFormulaireAnnonce(interaction) {
  const [type, ...infos] = interaction.customId.slice(PREFIXE_ANNONCE.length).split(':');
  const saisie = lireFormulaire(interaction);
  if (saisie.erreur) return interaction.reply({ content: saisie.erreur, flags: MessageFlags.Ephemeral });

  // Ménage des vieux brouillons
  for (const [id, b] of brouillons) if (b.expire < Date.now()) brouillons.delete(id);

  if (type === 'modifier') {
    const [id] = infos;
    const brouillon = brouillons.get(id);
    if (!brouillon) return interaction.update(texteSeul('⌛ Cet aperçu a expiré. Relance `/annonce`.'));
    Object.assign(brouillon, {
      titre: saisie.titre,
      sousTitre: saisie.sousTitre,
      texte: saisie.texte,
      image: saisie.image ?? brouillon.image,
      expire: Date.now() + DUREE_BROUILLON,
    });
    return interaction.update(messageApercu(id, brouillon));
  }

  const [salonId, notifier, roleId] = infos;
  const brouillon = { ...saisie, image: saisie.image ?? null, salonId, notifier, roleId: roleId || null, expire: Date.now() + DUREE_BROUILLON };
  brouillons.set(interaction.id, brouillon);
  const apercu = messageApercu(interaction.id, brouillon);
  apercu.flags |= MessageFlags.Ephemeral;
  return interaction.reply(apercu);
}

// ─── Boutons de l'aperçu : Publier, Modifier, Retirer l'image, Annuler ───
export async function gererBoutonAnnonce(interaction) {
  const [action, id] = interaction.customId.slice(PREFIXE_ANNONCE.length).split(':');
  const brouillon = brouillons.get(id);

  if (!brouillon || brouillon.expire < Date.now()) {
    brouillons.delete(id);
    return interaction.update(texteSeul('⌛ Cet aperçu a expiré. Relance `/annonce`.'));
  }

  if (action === 'modifier') {
    return interaction.showModal(
      creerFormulaire(`${PREFIXE_ANNONCE}modifier:${id}`, {
        [CHAMPS.titre]: brouillon.titre,
        [CHAMPS.sousTitre]: brouillon.sousTitre,
        [CHAMPS.texte]: brouillon.texte,
        image: brouillon.image,
      }),
    );
  }

  if (action === 'retirer-image') {
    brouillon.image = null;
    brouillon.expire = Date.now() + DUREE_BROUILLON;
    return interaction.update(messageApercu(id, brouillon));
  }

  brouillons.delete(id); // évite une double publication si on clique deux fois
  if (action === 'annuler') return interaction.update(texteSeul('Annonce annulée.'));

  // Publier
  await interaction.deferUpdate();
  const salon = await interaction.guild.channels.fetch(brouillon.salonId).catch(() => null);
  try {
    if (!salon?.isTextBased()) throw new Error('salon introuvable');
    const message = await salon.send(messageAnnonce(brouillon, { apercu: false }));
    return interaction.editReply(texteSeul(`✅ Annonce publiée : ${message.url}`));
  } catch (erreur) {
    brouillons.set(id, brouillon); // on garde le brouillon pour pouvoir réessayer
    console.error('Annonce non publiée :', erreur.message);
    return interaction.followUp({
      content: `❌ Impossible de publier dans <#${brouillon.salonId}> (${erreur.message}). Vérifie les permissions du bot.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

export const estFormulaireAnnonce = (customId) => customId.startsWith(PREFIXE_ANNONCE);
