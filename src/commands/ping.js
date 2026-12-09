import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('ping')
  .setDescription('Répond avec la latence du bot');

export async function execute(interaction) {
  const latence = interaction.client.ws.ping;
  await interaction.reply(`🏓 Pong ! Latence : ${latence} ms`);
}
