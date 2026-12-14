import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  Events,
  MessageFlags,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { estEquipe, lireConfig } from './config.js';
import { ouvrirDonnees } from './donnees.js';

// Suggestions dans le forum 「💡」Boite-a-idees : à chaque nouveau post, le bot ajoute
// les votes 👍/👎 et l'étiquette "En attente". L'équipe change le statut avec le menu,
// ce qui change l'étiquette du post et prévient l'auteur en MP.
export const PREFIXE_SUGG = 'sugg:';
const COULEUR = 0xdfff3a;

// Étiquettes du forum (créées par /installer). "moderated" : seule l'équipe peut les poser à la main.
export const STATUTS_SUGG = {
  attente: { nom: 'En attente', emoji: '🕐', couleur: 0x8b8d98 },
  acceptee: { nom: 'Acceptée', emoji: '✅', couleur: 0x3dd68c },
  prevue: { nom: 'Prévue', emoji: '📅', couleur: 0x5b8def },
  refusee: { nom: 'Refusée', emoji: '❌', couleur: 0xe5484d },
};

// suggestions[id du post] = { auteurId, pour: [ids], contre: [ids], statut }
const store = ouvrirDonnees('suggestions', { posts: {} });
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

export function messageVotes(s) {
  const statut = STATUTS_SUGG[s.statut];
  const texte = [
    '### 🗳️ Votes',
    `👍 **${s.pour.length}** · 👎 **${s.contre.length}**`,
    `Statut : ${statut.emoji} **${statut.nom}**`,
    '-# Vote avec les boutons (reclique pour retirer ton vote). Seule l\'équipe peut changer le statut.',
  ].join('\n');

  const votes = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIXE_SUGG}pour`).setLabel(`${s.pour.length}`).setEmoji('👍').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIXE_SUGG}contre`).setLabel(`${s.contre.length}`).setEmoji('👎').setStyle(ButtonStyle.Danger),
  );
  const menu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${PREFIXE_SUGG}statut`)
      .setPlaceholder('Changer le statut (équipe)')
      .addOptions(
        Object.entries(STATUTS_SUGG).map(([cle, st]) => ({ label: st.nom, value: cle, emoji: st.emoji, default: cle === s.statut })),
      ),
  );
  const conteneur = new ContainerBuilder()
    .setAccentColor(statut.couleur ?? COULEUR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(texte))
    .addActionRowComponents(votes, menu);
  return { components: [conteneur], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

// Garde les étiquettes choisies par l'auteur et remplace l'étiquette de statut (5 étiquettes max par post)
async function appliquerEtiquette(post, statut) {
  const forum = post.parent;
  const idsStatuts = new Map(
    Object.entries(STATUTS_SUGG)
      .map(([cle, st]) => [cle, forum?.availableTags.find((t) => t.name === st.nom)?.id])
      .filter(([, id]) => id),
  );
  const autres = post.appliedTags.filter((id) => ![...idsStatuts.values()].includes(id));
  const nouvelle = idsStatuts.get(statut);
  const etiquettes = nouvelle ? [nouvelle, ...autres].slice(0, 5) : autres;
  await post.setAppliedTags(etiquettes, `Suggestion : ${STATUTS_SUGG[statut].nom}`).catch((e) => console.error('Étiquette de suggestion :', e.message));
}

// ─── Nouveau post dans le forum ───
async function nouveauPost(post, nouveau) {
  if (!nouveau || post.parentId !== lireConfig('forumIdees') || post.ownerId === post.client.user.id) return;
  await attendre(1500); // laisse le temps au premier message du post d'arriver
  const s = { auteurId: post.ownerId, pour: [], contre: [], statut: 'attente', guildId: post.guildId };
  const message = await post.send(messageVotes(s));
  store.data.posts[post.id] = { ...s, messageId: message.id };
  store.sauver();
  await appliquerEtiquette(post, 'attente');
}

// ─── Vote 👍 / 👎 ───
async function voter(interaction, sens) {
  const s = store.data.posts[interaction.channelId];
  if (!s) return interaction.reply({ content: '❌ Les votes ne sont pas disponibles pour ce post.', flags: MessageFlags.Ephemeral });

  const id = interaction.user.id;
  const avant = s.pour.includes(id) ? 'pour' : s.contre.includes(id) ? 'contre' : null;
  s.pour = s.pour.filter((x) => x !== id);
  s.contre = s.contre.filter((x) => x !== id);
  if (avant !== sens) s[sens].push(id); // recliquer sur le même bouton retire le vote
  store.sauverBientot();
  return interaction.update(messageVotes(s));
}

// ─── Changement de statut par l'équipe ───
async function changerStatut(interaction) {
  const s = store.data.posts[interaction.channelId];
  if (!s) return interaction.reply({ content: '❌ Suggestion introuvable.', flags: MessageFlags.Ephemeral });
  if (!estEquipe(interaction.member)) {
    // On remet le menu comme avant (sinon il garde le choix du membre à l'écran)
    await interaction.update(messageVotes(s));
    return interaction.followUp({ content: '❌ Seule l\'équipe peut changer le statut d\'une suggestion.', flags: MessageFlags.Ephemeral });
  }

  const statut = interaction.values[0];
  if (statut === s.statut) return interaction.update(messageVotes(s));
  s.statut = statut;
  store.sauver();
  await interaction.update(messageVotes(s));

  const st = STATUTS_SUGG[statut];
  const post = interaction.channel;
  await appliquerEtiquette(post, statut);
  await post.send({ content: `📌 Statut : ${st.emoji} **${st.nom}** · par ${interaction.user}`, allowedMentions: { parse: [] } }).catch(() => {});

  // MP à l'auteur (sauf si c'est lui qui change le statut)
  if (s.auteurId !== interaction.user.id) {
    const auteur = await interaction.client.users.fetch(s.auteurId).catch(() => null);
    await auteur?.send(`💡 Ta suggestion **${post.name}** est maintenant : ${st.emoji} **${st.nom}**\n${post.url}`).catch(() => {});
  }
}

export async function gererSuggestion(interaction) {
  const action = interaction.customId.slice(PREFIXE_SUGG.length);
  if (interaction.isButton() && (action === 'pour' || action === 'contre')) return voter(interaction, action);
  if (interaction.isStringSelectMenu() && action === 'statut') return changerStatut(interaction);
}

export function brancherSuggestions(client) {
  client.on(Events.ThreadCreate, (post, nouveau) => nouveauPost(post, nouveau).catch((e) => console.error('Suggestion :', e)));
  client.on(Events.ThreadDelete, (post) => {
    if (!store.data.posts[post.id]) return;
    delete store.data.posts[post.id];
    store.sauver();
  });
}
