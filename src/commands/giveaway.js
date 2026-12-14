import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { roleConfig, salonConfig } from '../config.js';
import { horodatage } from '../logs.js';
import {
  annulerGiveaway,
  giveawaysDuServeur,
  lancerGiveaway,
  lireDuree,
  lireGiveaway,
  relancerGiveaway,
  terminerGiveaway,
} from '../giveaway.js';

const optionGiveaway = (o) => o.setName('giveaway').setDescription('Le giveaway').setRequired(true).setAutocomplete(true);

export const data = new SlashCommandBuilder()
  .setName('giveaway')
  .setDescription('Organiser un giveaway')
  .addSubcommand((s) =>
    s
      .setName('lancer')
      .setDescription('Lancer un giveaway')
      .addStringOption((o) => o.setName('prix').setDescription('Ce qu\'on gagne').setRequired(true).setMaxLength(200))
      .addStringOption((o) => o.setName('duree').setDescription('Durée : 30m, 2h, 3j, 1sem, 1j12h…').setRequired(true).setMaxLength(20))
      .addIntegerOption((o) => o.setName('gagnants').setDescription('Nombre de gagnants (1 par défaut)').setMinValue(1).setMaxValue(20))
      .addStringOption((o) => o.setName('description').setDescription('Infos en plus (conditions, détails du lot…)').setMaxLength(1000))
      .addChannelOption((o) =>
        o
          .setName('salon')
          .setDescription('Où le publier (par défaut : le salon des events)')
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
      )
      .addBooleanOption((o) => o.setName('notifier').setDescription('Notifier le rôle Notifs-Events (oui par défaut)')),
  )
  .addSubcommand((s) => s.setName('terminer').setDescription('Terminer un giveaway maintenant et tirer les gagnants').addIntegerOption(optionGiveaway))
  .addSubcommand((s) =>
    s
      .setName('relancer')
      .setDescription('Tirer un nouveau gagnant (si un gagnant ne répond pas)')
      .addIntegerOption(optionGiveaway)
      .addIntegerOption((o) => o.setName('nombre').setDescription('Combien de nouveaux gagnants (1 par défaut)').setMinValue(1).setMaxValue(20)),
  )
  .addSubcommand((s) => s.setName('annuler').setDescription('Annuler un giveaway en cours (sans gagnant)').addIntegerOption(optionGiveaway))
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages);

// terminer / annuler : giveaways en cours ; relancer : giveaways terminés
export async function autocomplete(interaction) {
  const sous = interaction.options.getSubcommand();
  const saisie = String(interaction.options.getFocused() ?? '').toLowerCase();
  const choix = giveawaysDuServeur(interaction.guildId)
    .filter((g) => (sous === 'relancer' ? g.termine && !g.annule : !g.termine))
    .reverse()
    .map((g) => ({ name: `#${g.id} · ${g.prix}`.slice(0, 100), value: g.id }))
    .filter((c) => c.name.toLowerCase().includes(saisie))
    .slice(0, 25);
  await interaction.respond(choix);
}

export async function execute(interaction) {
  const sous = interaction.options.getSubcommand();
  const repondre = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  if (sous === 'lancer') {
    const dureeMs = lireDuree(interaction.options.getString('duree'));
    if (!dureeMs) return repondre('❌ Durée invalide. Exemples : `30m`, `2h`, `3j`, `1sem`, `1j12h` (entre 1 minute et 60 jours).');
    const salon = interaction.options.getChannel('salon') ?? (await salonConfig(interaction.guild, 'salonEvents')) ?? interaction.channel;
    const notifier = interaction.options.getBoolean('notifier') ?? true;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { g, message } = await lancerGiveaway({
      salon,
      prix: interaction.options.getString('prix'),
      description: interaction.options.getString('description'),
      dureeMs,
      nbGagnants: interaction.options.getInteger('gagnants') ?? 1,
      organisateur: interaction.user,
      roleId: notifier ? roleConfig(interaction.guild, 'roleNotifEvents')?.id : null,
    });
    return interaction.editReply(`🎉 Giveaway **#${g.id}** lancé : ${message.url}\nTirage ${horodatage(g.fin, 'R')}.`);
  }

  const g = lireGiveaway(interaction.guildId, interaction.options.getInteger('giveaway'));
  if (!g) return repondre('❌ Giveaway introuvable.');

  if (sous === 'terminer') {
    if (g.termine) return repondre('Ce giveaway est déjà terminé. Utilise `/giveaway relancer` pour un nouveau tirage.');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await terminerGiveaway(interaction.client, g);
    return interaction.editReply(`🏆 Giveaway **#${g.id}** terminé. ${g.gagnants.length ? `Gagnant(s) : ${g.gagnants.map((id) => `<@${id}>`).join(' ')}` : 'Aucun participant.'}`);
  }

  if (sous === 'relancer') {
    if (!g.termine || g.annule) return repondre('❌ On ne peut relancer qu\'un giveaway terminé.');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const nouveaux = await relancerGiveaway(interaction.client, g, interaction.options.getInteger('nombre') ?? 1);
    return interaction.editReply(
      nouveaux.length ? `🔁 Nouveau(x) gagnant(s) : ${nouveaux.map((id) => `<@${id}>`).join(' ')}` : '😕 Plus personne à tirer au sort.',
    );
  }

  if (sous === 'annuler') {
    if (g.termine) return repondre('❌ Ce giveaway est déjà terminé.');
    await annulerGiveaway(interaction.client, g);
    return repondre(`❌ Giveaway **#${g.id}** annulé.`);
  }
}
