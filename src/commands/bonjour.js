import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('bonjour')
  .setDescription('Le bot te dit bonjour')
  .addUserOption((option) =>
    option.setName('membre').setDescription('Qui saluer ?').setRequired(false),
  );

export async function execute(interaction) {
  const cible = interaction.options.getUser('membre') ?? interaction.user;
  await interaction.reply(`👋 Bonjour ${cible} !`);
}
