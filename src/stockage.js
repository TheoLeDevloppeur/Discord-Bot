import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Données de modération gardées entre deux redémarrages, dans data/moderation.json.
// Ce fichier contient des infos sur les membres : il n'est pas envoyé sur GitHub (.gitignore).
const DOSSIER = process.env.DATA_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const FICHIER = path.join(DOSSIER, 'moderation.json');

const vide = () => ({ prochainId: 1, serveurs: {} });
let donnees = charger();

function charger() {
  if (!existsSync(FICHIER)) return vide();
  try {
    return JSON.parse(readFileSync(FICHIER, 'utf8'));
  } catch (erreur) {
    // Fichier abîmé : on le met de côté au lieu de l'écraser
    const copie = `${FICHIER}.abime-${Date.now()}`;
    renameSync(FICHIER, copie);
    console.error(`⚠️ data/moderation.json illisible (${erreur.message}). Mis de côté dans ${path.basename(copie)}.`);
    return vide();
  }
}

// Écrit d'abord un fichier temporaire puis le renomme : jamais de fichier à moitié écrit
function sauvegarder() {
  mkdirSync(DOSSIER, { recursive: true });
  writeFileSync(`${FICHIER}.tmp`, JSON.stringify(donnees, null, 2));
  renameSync(`${FICHIER}.tmp`, FICHIER);
}

function dossier(guildId, userId) {
  const serveur = (donnees.serveurs[guildId] ??= {});
  return (serveur[userId] ??= { avertissements: [], notes: [], bugs: 0, invitation: null });
}

// Lecture seule : renvoie un dossier vide si le membre n'a rien
export function lireDossier(guildId, userId) {
  return donnees.serveurs[guildId]?.[userId] ?? { avertissements: [], notes: [], bugs: 0, invitation: null };
}

export function ajouterAvertissement(guildId, userId, { raison, regle, parId }) {
  const d = dossier(guildId, userId);
  const avertissement = { id: donnees.prochainId++, raison, regle: regle ?? null, parId, date: Date.now() };
  d.avertissements.push(avertissement);
  sauvegarder();
  return { avertissement, total: d.avertissements.length };
}

export function ajouterNote(guildId, userId, { texte, parId }) {
  const d = dossier(guildId, userId);
  const note = { id: donnees.prochainId++, texte, parId, date: Date.now() };
  d.notes.push(note);
  sauvegarder();
  return { note, total: d.notes.length };
}

// type = "avertissements" ou "notes" ; renvoie l'élément retiré (ou null)
export function retirer(guildId, userId, type, id) {
  const liste = donnees.serveurs[guildId]?.[userId]?.[type];
  const index = liste?.findIndex((e) => e.id === id) ?? -1;
  if (index < 0) return null;
  const [retire] = liste.splice(index, 1);
  sauvegarder();
  return retire;
}

export function compterBug(guildId, userId) {
  dossier(guildId, userId).bugs += 1;
  sauvegarder();
}

export function definirInvitation(guildId, userId, invitation) {
  dossier(guildId, userId).invitation = invitation;
  sauvegarder();
}

// ─── Salons verrouillés (/lock) : permissions d'avant, pour tout remettre comme avant au /unlock ───
export const lireVerrou = (salonId) => donnees.verrous?.[salonId] ?? null;
export const tousLesVerrous = () => Object.entries(donnees.verrous ?? {});

export function enregistrerVerrou(salonId, verrou) {
  (donnees.verrous ??= {})[salonId] = verrou;
  sauvegarder();
}

export function retirerVerrou(salonId) {
  if (!donnees.verrous?.[salonId]) return;
  delete donnees.verrous[salonId];
  sauvegarder();
}