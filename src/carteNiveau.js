import { creerCarte } from './welcomeCard.js';

// Cartes de niveau dans le style RapDex : on part de l'image de bienvenue (même fond, même carte)
// et on remplace le grand titre de gauche. Positions mesurées sur assets/bienvenue.png (1600x800).
const C = { fond: '#0b0b0f', blanc: '#f4f1ea', lime: '#dfff3a', gris: '#c9c5bc', trait: '#2a2a33', separateur: '#4a4a55', barre: '#1e1a10' };
const POLICE_TITRE = 'Impact, "Arial Black", sans-serif';
const POLICE_TEXTE = '"Segoe UI", Arial, sans-serif';
const POLICE_MONO = 'Consolas, "Courier New", monospace';

// 12 340 (espace normale : certaines polices n'ont pas l'espace fine utilisée par toLocaleString)
export const nombre = (n) => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, ' ');

function taillePourLargeur(ctx, texte, police, tailleMax, largeurMax, poids = 400) {
  let taille = tailleMax;
  do {
    ctx.font = `${poids} ${taille}px ${police}`;
    taille -= 4;
  } while (ctx.measureText(texte).width > largeurMax && taille > 40);
}

// Grand titre sur deux lignes (blanc puis lime), deux lignes de texte, trait pointillé, ligne "01 … · 02 …"
function dessinerGauche(ctx, { ligne1, ligne2, sousTitres = [], etapes = [], apresTitre }) {
  ctx.fillStyle = C.fond;
  ctx.fillRect(70, 165, 840, 510);
  ctx.textBaseline = 'alphabetic';

  // Titre : même taille pour les deux lignes, réduite si l'une est trop longue
  // (150 px : au-delà, les deux lignes se touchent)
  ctx.font = `150px ${POLICE_TITRE}`;
  const plusLongue = ctx.measureText(ligne1).width > ctx.measureText(ligne2).width ? ligne1 : ligne2;
  taillePourLargeur(ctx, plusLongue, POLICE_TITRE, 150, 800);
  ctx.fillStyle = C.blanc;
  ctx.fillText(ligne1, 88, 310);
  ctx.fillStyle = C.lime;
  ctx.fillText(ligne2, 88, 438);

  apresTitre?.(ctx);

  ctx.fillStyle = C.gris;
  sousTitres.forEach((texte, i) => {
    taillePourLargeur(ctx, texte, POLICE_TEXTE, 31, 800, 600);
    ctx.fillText(texte, 90, 507 + i * 41);
  });

  ctx.strokeStyle = C.trait;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(90, 592);
  ctx.lineTo(860, 592);
  ctx.stroke();
  ctx.setLineDash([]);

  // "01 TEXTE · 02 TEXTE · 03 TEXTE"
  ctx.font = `21px ${POLICE_MONO}`;
  ctx.letterSpacing = '3px';
  let x = 90;
  etapes.forEach((texte, i) => {
    if (i > 0) {
      ctx.fillStyle = C.separateur;
      ctx.fillText('·', x + 6, 638);
      x += 30;
    }
    const num = String(i + 1).padStart(2, '0');
    ctx.fillStyle = C.lime;
    ctx.fillText(num, x, 638);
    x += ctx.measureText(num).width + 14;
    ctx.fillStyle = C.blanc;
    ctx.fillText(texte, x, 638);
    x += ctx.measureText(texte).width + 10;
  });
  ctx.letterSpacing = '0px';
}

// Nom d'une récompense sans les crochets : "「🎧」Fan" → "FAN"
const nomCourt = (nom) => nom.replace(/「[^」]*」/g, '').trim().toUpperCase();

/** Carte envoyée quand un membre passe un niveau */
export function carteLevelUp({ avatar, pseudo, niveau, xp, rang, xpRestant, recompense }) {
  return creerCarte({
    fond: 'bienvenue.png',
    avatar,
    pseudo,
    numeroTexte: `NIV.${niveau}`,
    badge: recompense ? nomCourt(recompense) : 'LEVEL UP',
    gauche: (ctx) =>
      dessinerGauche(ctx, {
        ligne1: 'LEVEL UP',
        ligne2: `NIVEAU ${niveau}.`,
        sousTitres: recompense
          ? [`Bien joué ${pseudo} ! Nouveau rôle débloqué :`, `${nomCourt(recompense)}, continue comme ça.`]
          : [`Bien joué ${pseudo} !`, 'Continue à faire vivre le Dex.'],
        etapes: [`XP ${nombre(xp)}`, `RANG #${rang}`, `PROCHAIN ${nombre(xpRestant)} XP`],
      }),
  });
}

/** Carte de /niveau : niveau, rang, barre de progression */
export function carteRang({ avatar, pseudo, niveau, rang, xp, xpDansNiveau, xpRequis, messages, vocalMinutes, recompense }) {
  const progression = Math.min(1, xpDansNiveau / xpRequis);
  return creerCarte({
    fond: 'bienvenue.png',
    avatar,
    pseudo,
    numeroTexte: `NIV.${niveau}`,
    badge: recompense ? nomCourt(recompense) : 'MEMBRE',
    gauche: (ctx) =>
      dessinerGauche(ctx, {
        ligne1: `NIVEAU ${niveau}`,
        ligne2: `RANG #${rang}.`,
        sousTitres: [`Encore ${nombre(xpRequis - xpDansNiveau)} XP avant le niveau ${niveau + 1}.`],
        etapes: [`XP ${nombre(xp)}`, `MESSAGES ${nombre(messages)}`, `VOCAL ${Math.floor(vocalMinutes / 60)} H`],
        // Barre de progression à la place de la 2e ligne de texte
        apresTitre: (c) => {
          const [x, y, l, h] = [90, 530, 770, 24];
          c.fillStyle = C.barre;
          c.beginPath();
          c.roundRect(x, y, l, h, h / 2);
          c.fill();
          if (progression > 0) {
            c.fillStyle = C.lime;
            c.beginPath();
            c.roundRect(x, y, Math.max(h, l * progression), h, h / 2);
            c.fill();
          }
          c.font = `20px ${POLICE_MONO}`;
          c.fillStyle = C.blanc;
          c.textAlign = 'right';
          // sur la même ligne que "Encore … XP", calé à droite
          c.fillText(`${nombre(xpDansNiveau)} / ${nombre(xpRequis)} XP`, x + l, 507);
          c.textAlign = 'left';
        },
      }),
  });
}
