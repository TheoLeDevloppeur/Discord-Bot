import { AttachmentBuilder } from 'discord.js';
import { creerCarteBienvenue } from './welcomeCard.js';

// Construit le message de bienvenue (texte + carte) pour un membre
export async function creerMessageBienvenue(member) {
  const numero = member.guild.memberCount;
  const image = await creerCarteBienvenue({
    avatar: member.displayAvatarURL({ extension: 'png', size: 256 }),
    pseudo: member.displayName,
    numero,
  });

  return {
    content: `🎤 Bienvenue ${member} dans le Dex ! Tu es le **${numero}${numero === 1 ? 'er' : 'e'}** membre.\nPrésente-toi et raconte-nous ton meilleur concert 🔥`,
    files: [new AttachmentBuilder(image, { name: 'bienvenue.png' })],
    allowedMentions: { users: [member.id] },
  };
}

// Salon de bienvenue : WELCOME_CHANNEL_ID dans .env, sinon le salon système du serveur
export async function trouverSalonBienvenue(guild) {
  const id = process.env.WELCOME_CHANNEL_ID;
  const salon = id ? await guild.channels.fetch(id).catch(() => null) : guild.systemChannel;
  return salon?.isTextBased() ? salon : null;
}

export async function envoyerBienvenue(member) {
  const salon = await trouverSalonBienvenue(member.guild);
  if (!salon) {
    console.warn(`⚠️ Aucun salon de bienvenue trouvé sur ${member.guild.name}. Ajoute WELCOME_CHANNEL_ID dans .env.`);
    return;
  }
  await salon.send(await creerMessageBienvenue(member));
}
