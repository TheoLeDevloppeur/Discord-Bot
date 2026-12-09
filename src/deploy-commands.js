import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { loadCommands } from './loadCommands.js';

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;

const commandes = await loadCommands();
const body = [...commandes.values()].map((c) => c.data.toJSON());
const rest = new REST().setToken(DISCORD_TOKEN);

// Avec GUILD_ID : commandes visibles instantanément sur ton serveur de test.
// Sans GUILD_ID : commandes globales (peuvent mettre un peu de temps à apparaître).
const route = GUILD_ID
  ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
  : Routes.applicationCommands(CLIENT_ID);

await rest.put(route, { body });
console.log(`✅ ${body.length} commande(s) enregistrée(s) ${GUILD_ID ? 'sur le serveur' : 'globalement'}.`);
