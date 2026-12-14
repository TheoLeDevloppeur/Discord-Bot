import { createCanvas, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');

// Repère de la carte inclinée à droite des images (mesuré sur les modèles 1600x800,
// identique pour assets/bienvenue.png et assets/boost.png)
const CARTE = { x: 1310, y: 377.5, angle: (5.5 * Math.PI) / 180 };
const COULEURS = { fondCarte: '#1e1a10', jaune: '#ffc23d', texte: '#f4f1ea' };

const fonds = new Map();

async function chargerFond(nom) {
  if (!fonds.has(nom)) fonds.set(nom, await loadImage(path.join(ASSETS, nom)));
  return fonds.get(nom);
}

async function chargerAvatar(avatar) {
  if (typeof avatar !== 'string') return loadImage(avatar);
  const reponse = await fetch(avatar);
  return loadImage(Buffer.from(await reponse.arrayBuffer()));
}

// Réduit la police jusqu'à ce que le texte tienne dans la largeur voulue
function ajusterTexte(ctx, texte, largeurMax, tailleMax, police) {
  let taille = tailleMax;
  do {
    ctx.font = `${taille}px ${police}`;
    taille -= 2;
  } while (ctx.measureText(texte).width > largeurMax && taille > 14);
}

/**
 * Génère une carte personnalisée à partir d'un modèle.
 * @param {{ fond: string, avatar: string | Buffer, pseudo: string, numero?: number, numeroTexte?: string,
 *           badge?: string, gauche?: (ctx) => void | Promise<void> }} options
 *   fond : nom du fichier dans assets/ ; numero : remplace "#0001" (ou numeroTexte : texte libre, ex. "NIV.12") ;
 *   badge : remplace le badge jaune ; gauche : redessine la partie gauche de l'image
 *   (numero et badge laissés tels quels sur l'image si absents)
 * @returns {Promise<Buffer>} image PNG
 */
export async function creerCarte({ fond, avatar, pseudo, numero, numeroTexte, badge, gauche }) {
  const modele = await chargerFond(fond);
  const canvas = createCanvas(modele.width, modele.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(modele, 0, 0);

  // Partie gauche redessinée (cartes de niveau) : gauche(ctx) dessine par-dessus le modèle
  if (gauche) {
    ctx.save();
    await gauche(ctx);
    ctx.restore();
  }
  if (numero !== undefined) numeroTexte ??= `#${String(numero).padStart(4, '0')}`;

  // On se place dans le repère de la carte (centre + rotation)
  ctx.save();
  ctx.translate(CARTE.x, CARTE.y);
  ctx.rotate(CARTE.angle);

  // 1. Numéro en haut à gauche de la carte
  if (numeroTexte) {
    ctx.fillStyle = COULEURS.fondCarte;
    ctx.fillRect(-132, -198, 110, 28);
    ctx.fillStyle = COULEURS.texte;
    ctx.font = '17px Consolas, "Courier New", monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(numeroTexte, -128, -184);
  }

  // 1 bis. Badge jaune en haut à droite (ex. "FONDATEUR" → "MEMBRE")
  if (badge) {
    ctx.fillStyle = COULEURS.fondCarte;
    ctx.fillRect(34, -200, 102, 34);
    ctx.font = 'bold 12px Consolas, "Courier New", monospace';
    ctx.letterSpacing = '1px';
    const largeur = ctx.measureText(badge).width + 22;
    const droite = 132;
    ctx.fillStyle = COULEURS.jaune;
    ctx.beginPath();
    ctx.roundRect(droite - largeur, -196, largeur, 24, 12);
    ctx.fill();
    ctx.fillStyle = COULEURS.fondCarte;
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, droite - largeur + 11, -183.5);
    ctx.letterSpacing = '0px';
  }

  // 2. Avatar rond à la place de "TOI"
  const image = await chargerAvatar(avatar);
  const rayon = 92;
  const cy = -35;
  ctx.save();
  ctx.beginPath();
  ctx.arc(1, cy, rayon, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(image, 1 - rayon, cy - rayon, rayon * 2, rayon * 2);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(1, cy, rayon, 0, Math.PI * 2);
  ctx.lineWidth = 7;
  ctx.strokeStyle = COULEURS.jaune;
  ctx.stroke();

  // 3. Pseudo à la place du titre de la carte ("NOUVEAU MEMBRE", "MERCI À TOI")
  ctx.fillStyle = COULEURS.fondCarte;
  ctx.fillRect(-138, 112, 278, 52);
  ctx.fillStyle = COULEURS.texte;
  ctx.textBaseline = 'middle';
  const texte = pseudo.toUpperCase();
  ajusterTexte(ctx, texte, 262, 42, 'Impact, "Arial Black", sans-serif');
  ctx.fillText(texte, -132, 138);

  ctx.restore();
  return canvas.encode('png');
}

export const creerCarteBienvenue = (options) => creerCarte({ fond: 'bienvenue.png', badge: 'MEMBRE', ...options });
export const creerCarteBoost = (options) => creerCarte({ fond: 'boost.png', ...options });
