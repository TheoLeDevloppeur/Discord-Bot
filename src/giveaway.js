import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, Events, MessageFlags, TextDisplayBuilder } from 'discord.js';
import { ouvrirDonnees } from './donnees.js';
import { COULEURS, decrireUtilisateur, envoyerLog, horodatage, nouveauLog } from './logs.js';

export const PREFIXE_GIVEAWAY = 'gw:';
const COULEUR = 0xdfff3a;

// giveaways[id] = { id, guildId, salonId, messageId, prix, description, fin, nbGagnants, participants, gagnants,
//                   organisateurId, roleId (rôle notifié), termine, annule }
const store = ouvrirDonnees('giveaways', { prochainId: 1, giveaways: {} });

// "30m", "2h", "1j12h", "1sem" → millisecondes (null si invalide). Entre 1 minute et 60 jours.
export function lireDuree(texte) {
  const unites = { m: 60_000, min: 60_000, h: 3_600_000, j: 86_400_000, d: 86_400_000, sem: 604_800_000 };
  const morceaux = [...String(texte).toLowerCase().matchAll(/(\d+)\s*(sem|min|m|h|j|d)/g)];
  const reste = String(texte).toLowerCase().replace(/(\d+)\s*(sem|min|m|h|j|d)/g, '').trim();
  if (!morceaux.length || reste) return null;
  const ms = morceaux.reduce((total, [, n, u]) => total + Number(n) * unites[u], 0);
  return ms >= 60_000 && ms <= 60 * 86_400_000 ? ms : null;
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

export function messageGiveaway(g) {
  const lignes = [`# 🎉 GIVEAWAY`, `## ${g.prix}`];
  if (g.description) lignes.push(g.description);
  lignes.push('');
  if (g.annule) {
    lignes.push('❌ **Giveaway annulé.**');
  } else if (g.termine) {
    lignes.push(
      g.gagnants.length ? `🏆 **${g.gagnants.length > 1 ? 'Gagnants' : 'Gagnant'} :** ${g.gagnants.map((id) => `<@${id}>`).join(' ')}` : '😕 Personne n\'a participé.',
      `⏰ Terminé ${horodatage(g.fin, 'R')}`,
    );
  } else {
    lignes.push(`⏰ **Fin :** ${horodatage(g.fin, 'R')} (${horodatage(g.fin, 'f')})`, `🏆 ${pluriel(g.nbGagnants, 'gagnant')}`);
  }
  lignes.push(`-# Organisé par <@${g.organisateurId}> · Giveaway #${g.id}`);
  if (g.roleId && !g.termine) lignes.push(`<@&${g.roleId}>`);

  const fini = g.termine || g.annule;
  const bouton = new ButtonBuilder()
    .setCustomId(`${PREFIXE_GIVEAWAY}participer:${g.id}`)
    .setEmoji('🎉')
    .setLabel(fini ? `Terminé · ${pluriel(g.participants.length, 'participant')}` : `Participer (${g.participants.length})`)
    .setStyle(fini ? ButtonStyle.Secondary : ButtonStyle.Success)
    .setDisabled(fini);

  const conteneur = new ContainerBuilder()
    .setAccentColor(g.annule ? COULEURS.gris : g.termine ? COULEURS.vert : COULEUR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lignes.join('\n')))
    .addActionRowComponents(new ActionRowBuilder().addComponents(bouton));
  return { components: [conteneur], flags: MessageFlags.IsComponentsV2 };
}

// ─── Lancer ───
export async function lancerGiveaway({ salon, prix, description, dureeMs, nbGagnants, organisateur, roleId }) {
  const g = {
    id: store.data.prochainId++,
    guildId: salon.guildId,
    salonId: salon.id,
    messageId: null,
    prix,
    description: description ?? null,
    fin: Date.now() + dureeMs,
    nbGagnants,
    participants: [],
    gagnants: [],
    organisateurId: organisateur.id,
    roleId: roleId ?? null,
    termine: false,
    annule: false,
  };
  const message = await salon.send({ ...messageGiveaway(g), allowedMentions: { parse: [], roles: g.roleId ? [g.roleId] : [] } });
  g.messageId = message.id;
  store.data.giveaways[g.id] = g;
  store.sauver();

  const log = nouveauLog('🎉 Giveaway lancé', COULEUR).addFields(
    { name: 'Prix', value: prix, inline: true },
    { name: 'Par', value: decrireUtilisateur(organisateur), inline: true },
    { name: 'Fin', value: horodatage(g.fin), inline: true },
    { name: 'Message', value: message.url },
  );
  await envoyerLog(salon.guild, 'moderation', log);
  return { g, message };
}

async function retrouverMessage(client, g) {
  const salon = await client.channels.fetch(g.salonId).catch(() => null);
  const message = await salon?.messages.fetch(g.messageId).catch(() => null);
  return { salon, message };
}

// Tire au sort parmi les participants encore sur le serveur (en excluant "exclus")
async function tirer(guild, participants, nombre, exclus = []) {
  const candidats = participants.filter((id) => !exclus.includes(id));
  for (let i = candidats.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidats[i], candidats[j]] = [candidats[j], candidats[i]];
  }
  const gagnants = [];
  for (const id of candidats) {
    if (gagnants.length >= nombre) break;
    if (await guild?.members.fetch(id).catch(() => null)) gagnants.push(id);
  }
  return gagnants;
}

// ─── Terminer (fin normale ou /giveaway terminer) ───
export async function terminerGiveaway(client, g) {
  if (g.termine) return g;
  const guild = client.guilds.cache.get(g.guildId);
  g.gagnants = await tirer(guild, g.participants, g.nbGagnants);
  g.termine = true;
  g.fin = Math.min(g.fin, Date.now());
  store.sauver();

  const { salon, message } = await retrouverMessage(client, g);
  await message?.edit(messageGiveaway(g)).catch(() => {});
  const texte = g.gagnants.length
    ? `🎉 Félicitations ${g.gagnants.map((id) => `<@${id}>`).join(', ')} ! Tu remportes **${g.prix}** 🏆\n-# Contacte <@${g.organisateurId}> pour recevoir ton lot.`
    : `😕 Personne n'a participé au giveaway **${g.prix}**.`;
  await (message ? message.reply({ content: texte, allowedMentions: { users: g.gagnants } }) : salon?.send(texte))?.catch(() => {});

  if (guild) {
    const log = nouveauLog('🏆 Giveaway terminé', COULEURS.vert).addFields(
      { name: 'Prix', value: g.prix, inline: true },
      { name: 'Participants', value: `${g.participants.length}`, inline: true },
      { name: 'Gagnants', value: g.gagnants.map((id) => `<@${id}>`).join(' ') || 'Aucun', inline: true },
    );
    await envoyerLog(guild, 'moderation', log);
  }
  return g;
}

// ─── Nouveau tirage (un gagnant ne répond pas, etc.) ───
export async function relancerGiveaway(client, g, nombre = 1) {
  const guild = client.guilds.cache.get(g.guildId);
  const nouveaux = await tirer(guild, g.participants, nombre, g.gagnants);
  if (!nouveaux.length) return nouveaux;
  g.gagnants.push(...nouveaux);
  store.sauver();
  const { salon, message } = await retrouverMessage(client, g);
  await message?.edit(messageGiveaway(g)).catch(() => {});
  const texte = `🔁 Nouveau tirage : félicitations ${nouveaux.map((id) => `<@${id}>`).join(', ')} ! Tu remportes **${g.prix}** 🏆`;
  await (message ? message.reply({ content: texte, allowedMentions: { users: nouveaux } }) : salon?.send(texte))?.catch(() => {});
  return nouveaux;
}

export async function annulerGiveaway(client, g) {
  g.termine = true;
  g.annule = true;
  store.sauver();
  const { message } = await retrouverMessage(client, g);
  await message?.edit(messageGiveaway(g)).catch(() => {});
}

export const lireGiveaway = (guildId, id) => {
  const g = store.data.giveaways[id];
  return g?.guildId === guildId ? g : null;
};
export const giveawaysDuServeur = (guildId) => Object.values(store.data.giveaways).filter((g) => g.guildId === guildId);

// ─── Bouton "Participer" (recliquer = ne plus participer) ───
export async function gererBoutonGiveaway(interaction) {
  const [, id] = interaction.customId.slice(PREFIXE_GIVEAWAY.length).split(':');
  const g = lireGiveaway(interaction.guildId, Number(id));
  if (!g || g.termine) return interaction.reply({ content: '⌛ Ce giveaway est terminé.', flags: MessageFlags.Ephemeral });

  const dedans = g.participants.includes(interaction.user.id);
  g.participants = dedans ? g.participants.filter((x) => x !== interaction.user.id) : [...g.participants, interaction.user.id];
  store.sauverBientot();
  await interaction.update(messageGiveaway(g));
  await interaction.followUp({
    content: dedans ? '👋 Tu ne participes plus à ce giveaway.' : `🎉 Tu participes ! Tirage ${horodatage(g.fin, 'R')}. Reclique pour te retirer.`,
    flags: MessageFlags.Ephemeral,
  });
}

// Vérifie toutes les 15 s les giveaways arrivés à leur fin (marche aussi après un redémarrage)
export function brancherGiveaways(client) {
  client.once(Events.ClientReady, () => {
    setInterval(async () => {
      for (const g of Object.values(store.data.giveaways)) {
        if (!g.termine && g.fin <= Date.now()) await terminerGiveaway(client, g).catch((e) => console.error('Fin de giveaway :', e));
      }
    }, 15_000).unref();
  });
}
