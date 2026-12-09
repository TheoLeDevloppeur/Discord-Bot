import { AttachmentBuilder } from 'discord.js';
import { creerCarteBoost } from './welcomeCard.js';

// Construit le message de remerciement (texte + carte) pour un booster
export async function creerMessageBoost(member) {
  const image = await creerCarteBoost({
    avatar: member.displayAvatarURL({ extension: 'png', size: 256 }),
    pseudo: member.displayName,
  });
  const boosts = member.guild.premiumSubscriptionCount ?? 0;

  return {
    content: `🚀 Merci ${member} pour le boost ! Tu fais grandir le Dex 💛\nLe serveur compte maintenant **${boosts} boost${boosts > 1 ? 's' : ''}**.`,
    files: [new AttachmentBuilder(image, { name: 'boost.png' })],
    allowedMentions: { users: [member.id] },
  };
}

// Salon des boosts : BOOST_CHANNEL_ID dans .env, sinon le salon système du serveur
export async function trouverSalonBoost(guild) {
  const id = process.env.BOOST_CHANNEL_ID;
  const salon = id ? await guild.channels.fetch(id).catch(() => null) : guild.systemChannel;
  return salon?.isTextBased() ? salon : null;
}

export async function envoyerBoost(member) {
  const salon = await trouverSalonBoost(member.guild);
  if (!salon) {
    console.warn(`⚠️ Aucun salon de boost trouvé sur ${member.guild.name}. Ajoute BOOST_CHANNEL_ID dans .env.`);
    return;
  }
  await salon.send(await creerMessageBoost(member));
}
