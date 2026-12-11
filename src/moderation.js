import { EmbedBuilder } from 'discord.js';
import { COULEURS, couper, decrireUtilisateur, envoyerLog, nouveauLog } from './logs.js';
import { ajouterAvertissement } from './stockage.js';

// Les parties du règlement (choix de l'option "règle" de /warn)
export const REGLES = {
  respect: '🤝 1. Respect',
  messages: '💬 2. Messages',
  contenu: '🔞 3. Contenu',
  appli: '🧪 4. L\'appli et les tests',
  discord: '📎 6. Règles de Discord',
};

// Sanctions automatiques selon le nombre d'avertissements (exclusion temporaire Discord, 28 jours max)
// Modifie cette liste pour changer les paliers.
const HEURE = 60 * 60 * 1000;
export const PALIERS = [
  { avertissements: 3, duree: 1 * HEURE, texte: '1 h' },
  { avertissements: 4, duree: 24 * HEURE, texte: '24 h' },
  { avertissements: 5, duree: 7 * 24 * HEURE, texte: '7 jours' },
];

// Sanction pour un nombre d'avertissements (au-delà du dernier palier, on réapplique le dernier)
export const sanctionPour = (total) => [...PALIERS].reverse().find((p) => total >= p.avertissements) ?? null;
export const prochaineSanction = (total) => PALIERS.find((p) => p.avertissements > total) ?? PALIERS.at(-1);

// Un membre du staff ne peut pas sanctionner quelqu'un de même rang ou au-dessus de lui
export function peutModerer(auteur, cible) {
  if (cible.id === cible.guild.ownerId) return false;
  if (auteur.id === auteur.guild.ownerId) return true;
  return auteur.roles.highest.comparePositionTo(cible.roles.highest) > 0;
}

export const ordinal = (n) => `${n}${n === 1 ? 'er' : 'e'}`;

// Donne un avertissement : enregistrement, exclusion automatique selon les paliers, MP au membre, log.
// Utilisé par /warn (par = le modérateur) et par l'auto-modération (par = le bot, auto = true).
export async function avertir({ cible, raison, regle, par, auto = false }) {
  const { guild } = cible;
  const { avertissement, total } = ajouterAvertissement(guild.id, cible.id, { raison, regle, parId: par.id });

  // Sanction automatique (exclusion temporaire) si un palier est atteint
  const palier = sanctionPour(total);
  let sanction = null;
  if (palier) {
    try {
      await cible.timeout(palier.duree, `${ordinal(total)} avertissement : ${raison}`);
      sanction = `Exclu ${palier.texte}`;
    } catch (erreur) {
      sanction = `⚠️ Exclusion de ${palier.texte} impossible (${erreur.message})`;
    }
  }

  // MP au membre (sans dire qui l'a averti)
  const suite = prochaineSanction(total);
  const mp = new EmbedBuilder()
    .setTitle(`Avertissement sur ${guild.name}`)
    .setColor(COULEURS.orange)
    .setDescription(auto ? 'Tu as reçu un avertissement automatique.' : 'Tu as reçu un avertissement de l\'équipe de modération.')
    .addFields({ name: 'Raison', value: raison });
  if (regle) mp.addFields({ name: 'Règle concernée', value: REGLES[regle], inline: true });
  mp.addFields({ name: 'Avertissements', value: `${total}`, inline: true });
  if (sanction?.startsWith('Exclu')) mp.addFields({ name: 'Sanction', value: `Tu es exclu(e) temporairement pendant **${palier.texte}**.` });
  mp.addFields({ name: 'À savoir', value: `Au ${ordinal(suite.avertissements)} avertissement : exclusion de ${suite.texte}.` });
  mp.setFooter({ text: 'Relis le règlement du serveur pour éviter d\'autres sanctions.' });
  const mpEnvoye = await cible.send({ embeds: [mp] }).then(() => true).catch(() => false);

  // Log pour le staff
  const log = nouveauLog(auto ? '⚠️ Avertissement automatique' : '⚠️ Avertissement', COULEURS.orange).addFields(
    { name: 'Membre', value: decrireUtilisateur(cible.user), inline: true },
    { name: 'Par', value: auto ? 'Auto-modération' : decrireUtilisateur(par), inline: true },
    { name: 'Total', value: `${total}`, inline: true },
    { name: 'Raison', value: raison },
  );
  if (regle) log.addFields({ name: 'Règle', value: REGLES[regle], inline: true });
  if (sanction) log.addFields({ name: 'Sanction automatique', value: sanction, inline: true });
  log.setFooter({ text: `Avertissement #${avertissement.id} · Membre ${cible.id}` });
  await envoyerLog(guild, 'moderation', log);

  return { avertissement, total, sanction, mpEnvoye };
}

// Liste lisible pour /fiche et l'autocomplétion
export function ligneAvertissement(a) {
  return `**#${a.id}** · <t:${Math.floor(a.date / 1000)}:d> · par <@${a.parId}>${a.regle ? ` · ${REGLES[a.regle]}` : ''}\n> ${couper(a.raison, 200)}`;
}
export const ligneNote = (n) => `**#${n.id}** · <t:${Math.floor(n.date / 1000)}:d> · par <@${n.parId}>\n> ${couper(n.texte, 200)}`;

// Choix proposés par l'autocomplétion de /unwarn et /unnote (25 max, les plus récents d'abord)
export function choixAutocompletion(liste, saisie, texte) {
  const recherche = String(saisie ?? '').toLowerCase();
  return [...liste]
    .reverse()
    .map((e) => ({ name: couper(`#${e.id} · ${new Date(e.date).toLocaleDateString('fr-FR')} · ${texte(e)}`, 100), value: e.id }))
    .filter((c) => c.name.toLowerCase().includes(recherche))
    .slice(0, 25);
}
