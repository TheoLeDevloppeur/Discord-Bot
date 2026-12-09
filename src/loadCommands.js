import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const dossier = path.join(path.dirname(fileURLToPath(import.meta.url)), 'commands');

// Charge automatiquement tous les fichiers .js du dossier src/commands
export async function loadCommands() {
  const commandes = new Map();
  for (const fichier of readdirSync(dossier).filter((f) => f.endsWith('.js'))) {
    const module = await import(pathToFileURL(path.join(dossier, fichier)).href);
    if (module.data && module.execute) {
      commandes.set(module.data.name, module);
    } else {
      console.warn(`⚠️ ${fichier} doit exporter "data" et "execute".`);
    }
  }
  return commandes;
}
