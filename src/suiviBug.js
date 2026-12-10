import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } from 'discord.js';

// Suivi des bugs dans le salon de l'équipe : Nouveau → En cours → Résolu.
// Tout est stocké dans le message lui-même (champ "Statut" + boutons),
// donc le suivi continue de marcher après un redémarrage du bot.

export const PREFIXE_SUIVI = 'bug-suivi:';
export const NOM_CHAMP_STATUT = 'Statut';

export const STATUTS = {
  nouveau: { titre: 'Nouveau', couleur: 0xe5484d },
  encours: { titre: 'En cours', couleur: 0xf5a524 },
  resolu: { titre: 'Résolu', couleur: 0x3dd68c },
};

const ACTIONS = {
  accepter: { statut: 'encours', mp: (titre) => `L'équipe RapDex a pris en charge ton bug **${titre}**. Merci pour ton aide !` },
  resolu: { statut: 'resolu', mp: (titre) => `Ton bug **${titre}** a été corrigé. Merci pour ton aide !` },
};

// Champ "Statut" d'un nouveau bug (affiché sur la même ligne que l'auteur et l'appareil)
export function champStatutInitial() {
  return { name: NOM_CHAMP_STATUT, value: `**${STATUTS.nouveau.titre}**`, inline: true };
}

// Le bouton sous le bug : "Accepter" quand il est nouveau, puis "Résolu", puis plus rien.
// (l'id de l'auteur est gardé dans le bouton pour pouvoir le prévenir)
export function boutonsSuivi(statut, auteurId) {
  const bouton = {
    nouveau: { action: 'accepter', label: 'Accepter', style: ButtonStyle.Primary },
    encours: { action: 'resolu', label: 'Résolu', style: ButtonStyle.Success },
  }[statut];
  if (!bouton) return [];

  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${PREFIXE_SUIVI}${bouton.action}:${auteurId}`)
        .setLabel(bouton.label)
        .setStyle(bouton.style),
    ),
  ];
}

// Retrouve le statut actuel à partir de la première ligne du champ "Statut"
function lireStatut(champ) {
  const ligne = champ?.value.split('\n')[0] ?? '';
  return Object.keys(STATUTS).find((cle) => ligne.includes(STATUTS[cle].titre)) ?? 'nouveau';
}

// Clic sur "Accepter" ou "Résolu" par un membre de l'équipe
export async function gererSuiviBug(interaction) {
  const [action, auteurId] = interaction.customId.slice(PREFIXE_SUIVI.length).split(':');
  const etape = ACTIONS[action];
  const ancienneFiche = interaction.message.embeds[0];
  if (!etape || !ancienneFiche) return;

  const fiche = EmbedBuilder.from(ancienneFiche);
  const champs = fiche.data.fields ?? [];
  const index = champs.findIndex((c) => c.name.includes(NOM_CHAMP_STATUT));
  const actuel = lireStatut(champs[index]);

  // Deux personnes ont cliqué en même temps, ou le bug est déjà plus avancé
  if (actuel === etape.statut || actuel === 'resolu') {
    return interaction.reply({ content: `Ce bug est déjà **${STATUTS[actuel].titre}**.`, flags: MessageFlags.Ephemeral });
  }

  // Statut actuel + la personne de l'équipe qui s'en occupe
  const champStatut = { name: NOM_CHAMP_STATUT, value: `**${STATUTS[etape.statut].titre}**\npar ${interaction.user}`, inline: true };
  if (index >= 0) champs[index] = champStatut;
  else champs.unshift(champStatut);

  fiche.setFields(champs).setColor(STATUTS[etape.statut].couleur);
  await interaction.update({ embeds: [fiche], components: boutonsSuivi(etape.statut, auteurId) });

  // Prévient l'auteur du bug en message privé (ignoré s'il a fermé ses MP)
  const titre = (fiche.data.title ?? '').replace(/^🐛\s*/, '');
  try {
    const auteur = await interaction.client.users.fetch(auteurId);
    await auteur.send(etape.mp(titre));
  } catch {
    console.log(`MP de suivi non envoyé à ${auteurId} (MP fermés ou membre parti).`);
  }
}
