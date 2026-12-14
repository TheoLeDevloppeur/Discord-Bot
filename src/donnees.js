import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Petits fichiers JSON dans data/ (niveaux, suggestions, giveaways, configuration…).
// Les écritures fréquentes (XP à chaque message) sont regroupées : au plus une écriture toutes les 5 s,
// et tout est écrit à l'arrêt du bot (Ctrl+C).
const DOSSIER = process.env.DATA_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const ouverts = new Set();

export function ouvrirDonnees(nom, defaut) {
  const fichier = path.join(DOSSIER, `${nom}.json`);
  let data = structuredClone(defaut);
  if (existsSync(fichier)) {
    try {
      data = { ...data, ...JSON.parse(readFileSync(fichier, 'utf8')) };
    } catch (erreur) {
      const copie = `${fichier}.abime-${Date.now()}`;
      renameSync(fichier, copie);
      console.error(`⚠️ data/${nom}.json illisible (${erreur.message}). Mis de côté dans ${path.basename(copie)}.`);
    }
  }

  let minuteur = null;
  const store = {
    get data() {
      return data;
    },
    // Écrit tout de suite (fichier temporaire puis renommé : jamais de fichier à moitié écrit)
    sauver() {
      clearTimeout(minuteur);
      minuteur = null;
      mkdirSync(DOSSIER, { recursive: true });
      writeFileSync(`${fichier}.tmp`, JSON.stringify(data, null, 2));
      renameSync(`${fichier}.tmp`, fichier);
    },
    // Écrit dans les 5 secondes (pour les changements très fréquents)
    sauverBientot() {
      minuteur ??= setTimeout(() => store.sauver(), 5000);
    },
    get enAttente() {
      return minuteur !== null;
    },
  };
  ouverts.add(store);
  return store;
}

// À l'arrêt du bot, on écrit ce qui n'a pas encore été sauvegardé
function toutSauver() {
  for (const store of ouverts) if (store.enAttente) store.sauver();
}
process.once('SIGINT', () => {
  toutSauver();
  process.exit(0);
});
process.once('SIGTERM', () => {
  toutSauver();
  process.exit(0);
});
process.once('beforeExit', toutSauver);
