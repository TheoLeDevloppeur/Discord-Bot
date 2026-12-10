import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} from 'discord.js';

// Identifiant du bouton : le bot le reconnaît même après un redémarrage
export const ID_BOUTON_REGLEMENT = 'reglement:accepter';

// Le texte est dans assets/reglement.md : modifie-le là, puis relance /reglement
const FICHIER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'reglement.md');
const COULEUR_RAPDEX = 0xdfff3a;

// Construit le message du règlement (texte + bouton) avec les composants Discord "V2",
// qui acceptent les titres Markdown et jusqu'à 4000 caractères.
export function creerMessageReglement() {
  const texte = readFileSync(FICHIER, 'utf8').trim();

  const bouton = new ButtonBuilder()
    .setCustomId(ID_BOUTON_REGLEMENT)
    .setLabel("J'accepte le règlement")
    .setEmoji('✅')
    .setStyle(ButtonStyle.Success);

  const conteneur = new ContainerBuilder()
    .setAccentColor(COULEUR_RAPDEX)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(texte))
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(new ActionRowBuilder().addComponents(bouton));

  return {
    components: [conteneur],
    flags: MessageFlags.IsComponentsV2,
    // Le texte contient "@everyone" et "@here" : on bloque toutes les mentions
    allowedMentions: { parse: [] },
  };
}

// Clic sur le bouton : donne le rôle Membres (REGLEMENT_ROLE_ID dans .env)
export async function gererBoutonReglement(interaction) {
  const roleId = process.env.REGLEMENT_ROLE_ID;
  const repondre = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  if (!roleId) {
    console.warn('⚠️ REGLEMENT_ROLE_ID manquant dans .env : impossible de donner le rôle.');
    return repondre('⚠️ Le rôle n\'est pas configuré. Préviens un Modérateur.');
  }

  const membre = interaction.member;
  if (membre.roles.cache.has(roleId)) {
    return repondre('✅ Tu as déjà accepté le règlement, tu as accès au serveur.');
  }

  try {
    await membre.roles.add(roleId, 'Règlement accepté');
  } catch (erreur) {
    console.error(`Impossible de donner le rôle du règlement à ${membre.user.tag} :`, erreur.message);
    return repondre('❌ Je n\'ai pas pu te donner le rôle. Préviens un Modérateur.');
  }

  return repondre('🎉 Merci ! Tu as maintenant accès à tout le serveur. Bienvenue dans le Dex !');
}
