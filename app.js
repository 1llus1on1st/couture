import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';

const base = new URL('./vendor/pdfjs/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';

const $ = (id) => document.getElementById(id);
const NOM_SITE = document.title;
const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5, 2, 2.5];
const PIXELS_MAX = 16e6; // évite de dépasser les limites de mémoire des navigateurs

// disableAutoFetch + disableStream : seules les parties utiles du PDF sont lues.
const ouvrirPdf = (fichier) => pdfjs.getDocument({
  url: 'pdf/' + encodeURIComponent(fichier),
  cMapUrl: base + 'cmaps/', standardFontDataUrl: base + 'standard_fonts/',
  wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/',
  disableAutoFetch: true, disableStream: true,
});

function preparerCanvas(page, largeur) {
  const nature = page.getViewport({ scale: 1 });
  let echelle = (largeur / nature.width) * Math.min(window.devicePixelRatio || 1, 2);
  echelle = Math.min(echelle, Math.sqrt(PIXELS_MAX / (nature.width * nature.height)));
  const viewport = page.getViewport({ scale: echelle });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  return { canvas, tache: page.render({ canvas, viewport }) };
}

/* ---------- Catalogue ---------- */
let livrets = [];
const simplifier = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

async function chargerListe() {
  const reponse = await fetch('booklets.json');
  if (!reponse.ok) throw new Error('Le fichier booklets.json est introuvable.');
  let donnees;
  try { donnees = JSON.parse(await reponse.text()); }
  catch { throw new Error('Le fichier booklets.json contient une erreur : vérifiez les virgules et les guillemets.'); }
  if (!Array.isArray(donnees)) throw new Error('Le fichier booklets.json doit commencer par [ et finir par ].');
  donnees.forEach((l, i) => {
    for (const champ of ['fichier', 'titre', 'type']) {
      if (typeof l?.[champ] !== 'string' || !l[champ].trim())
        throw new Error(`booklets.json, livret n° ${i + 1} : « ${champ} » est manquant.`);
    }
  });
  return donnees;
}

// Deux couvertures à la fois, pour garder la page fluide.
const file = [];
let enCours = 0;
function suivante() {
  while (enCours < 2 && file.length) {
    enCours++;
    file.shift()().finally(() => { enCours--; suivante(); });
  }
}

async function dessinerCouverture(livret, cadre) {
  const chargement = ouvrirPdf(livret.fichier);
  try {
    const pdf = await chargement.promise;
    const { canvas, tache } = preparerCanvas(await pdf.getPage(1), 300);
    await tache.promise;
    canvas.setAttribute('aria-hidden', 'true');
    cadre.replaceChildren(canvas);
  } catch (e) {
    console.error(livret.fichier, e);
    cadre.firstChild.textContent = e?.status === 404
      ? `Fichier introuvable : ${livret.fichier}` : 'Couverture illisible';
  } finally {
    chargement.destroy();
  }
}

const guetteur = new IntersectionObserver((entrees) => {
  for (const e of entrees) {
    if (!e.isIntersecting) continue;
    guetteur.unobserve(e.target);
    file.push(() => dessinerCouverture(e.target.livret, e.target));
  }
  suivante();
}, { rootMargin: '300px' });

function afficherListe() {
  $('liste').replaceChildren(...livrets.map((livret) => {
    const li = document.createElement('li');
    const lien = document.createElement('a');
    lien.href = '#' + encodeURIComponent(livret.fichier);
    const cadre = document.createElement('div');
    cadre.className = 'couverture';
    cadre.livret = livret;
    cadre.append(document.createElement('span'));
    const titre = document.createElement('h3');
    titre.textContent = livret.titre;
    const type = document.createElement('p');
    type.className = 'type';
    type.textContent = livret.type;
    lien.append(cadre, titre, type);
    li.append(lien);
    li.cle = simplifier(livret.titre + ' ' + livret.type);
    guetteur.observe(cadre);
    return li;
  }));
}

function filtrer() {
  const mots = simplifier($('recherche').value).split(/\s+/).filter(Boolean);
  let visibles = 0;
  for (const li of $('liste').children) {
    li.hidden = !mots.every((m) => li.cle.includes(m));
    if (!li.hidden) visibles++;
  }
  $('message').textContent = !livrets.length
    ? 'Aucun patron pour le moment. Le fichier GUIDE.md explique comment en ajouter.'
    : visibles ? '' : 'Aucun patron ne correspond à cette recherche.';
}

/* ---------- Lecteur ---------- */
let lecture = null;
let zoom = ZOOMS.indexOf(1);
let defilementCatalogue = 0;

const largeurPage = () => {
  const style = getComputedStyle($('pages'));
  const dispo = $('pages').clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  return Math.floor(Math.min(dispo, 900) * ZOOMS[zoom]);
};

function dimensionner(bloc) {
  const l = largeurPage();
  bloc.style.width = l + 'px';
  bloc.style.height = Math.round(l * bloc.ratio) + 'px';
}

function liberer(bloc) {
  bloc.jeton = null;
  bloc.tache?.cancel();
  bloc.tache = null;
  bloc.largeurRendue = 0;
  bloc.replaceChildren();
}

async function rendre(bloc, session) {
  const largeur = largeurPage();
  if (bloc.largeurRendue === largeur) return;
  bloc.tache?.cancel();
  const jeton = bloc.jeton = {};
  bloc.largeurRendue = largeur;
  try {
    const page = await session.pdf.getPage(bloc.numero);
    if (bloc.jeton !== jeton) return;
    const v = page.getViewport({ scale: 1 });
    if (Math.abs(bloc.ratio - v.height / v.width) > 0.001) {
      bloc.ratio = v.height / v.width;
      dimensionner(bloc);
    }
    const { canvas, tache } = preparerCanvas(page, largeur);
    bloc.tache = tache;
    await tache.promise;
    if (bloc.jeton === jeton) bloc.replaceChildren(canvas);
  } catch (e) {
    if (bloc.jeton !== jeton || e?.name === 'RenderingCancelledException') return;
    console.error(e);
    bloc.largeurRendue = 0;
    bloc.textContent = `La page ${bloc.numero} ne peut pas être affichée.`;
  }
}

function fermer() {
  if (!lecture) return;
  lecture.observateur?.disconnect();
  for (const bloc of $('pages').children) liberer(bloc);
  lecture.chargement.destroy();
  lecture = null;
  $('pages').replaceChildren();
}

async function ouvrir(livret) {
  const session = lecture = { chargement: ouvrirPdf(livret.fichier) };
  zoom = ZOOMS.indexOf(1);
  majZoom();
  document.title = `${livret.titre} · ${NOM_SITE}`;
  $('titre-livret').textContent = livret.titre;
  $('position').textContent = '';
  $('message-lecteur').textContent = 'Ouverture du livret…';
  $('catalogue').hidden = true;
  $('lecteur').hidden = false;
  window.scrollTo(0, 0);
  $('titre-livret').focus({ preventScroll: true });
  try {
    session.pdf = await session.chargement.promise;
    const v = (await session.pdf.getPage(1)).getViewport({ scale: 1 });
    if (lecture !== session) return;
    $('message-lecteur').textContent = '';
    const total = session.pdf.numPages;
    const blocs = Array.from({ length: total }, (_, i) => {
      const bloc = document.createElement('div');
      bloc.className = 'page';
      bloc.numero = i + 1;
      bloc.ratio = v.height / v.width;
      bloc.setAttribute('role', 'img');
      bloc.setAttribute('aria-label', `Page ${i + 1} sur ${total}`);
      dimensionner(bloc);
      return bloc;
    });
    $('pages').replaceChildren(...blocs);
    session.observateur = new IntersectionObserver((entrees) => {
      for (const e of entrees) {
        e.target.proche = e.isIntersecting;
        if (e.isIntersecting) rendre(e.target, session); else liberer(e.target);
      }
    }, { rootMargin: '100% 0px' });
    blocs.forEach((b) => session.observateur.observe(b));
    majPosition();
  } catch (e) {
    if (lecture !== session) return;
    console.error(e);
    $('message-lecteur').textContent = e?.status === 404
      ? `Le fichier « ${livret.fichier} » est introuvable dans le dossier pdf.`
      : 'Ce livret ne peut pas être ouvert. Le fichier est peut-être abîmé.';
  }
}

function pageCourante() {
  const milieu = window.innerHeight / 2;
  const blocs = [...$('pages').children];
  return blocs.find((b) => b.getBoundingClientRect().bottom >= milieu) || blocs.at(-1);
}

function majPosition() {
  const bloc = lecture?.pdf && pageCourante();
  if (bloc) $('position').textContent = `${bloc.numero} / ${lecture.pdf.numPages}`;
}

function majZoom() {
  $('moins').disabled = zoom === 0;
  $('plus').disabled = zoom === ZOOMS.length - 1;
}

// Redimensionne les pages en gardant le même endroit au milieu de l'écran.
function redisposer() {
  const repere = lecture?.pdf && pageCourante();
  if (!repere) return;
  const milieu = window.innerHeight / 2;
  const avant = repere.getBoundingClientRect();
  const part = (milieu - avant.top) / avant.height;
  for (const bloc of $('pages').children) dimensionner(bloc);
  const apres = repere.getBoundingClientRect();
  window.scrollBy(0, apres.top + part * apres.height - milieu);
  const zone = $('pages');
  zone.scrollLeft = (zone.scrollWidth - zone.clientWidth) / 2;
  for (const bloc of zone.children) if (bloc.proche) rendre(bloc, lecture);
}

function changerZoom(pas) {
  zoom = Math.max(0, Math.min(ZOOMS.length - 1, zoom + pas));
  majZoom();
  redisposer();
}

/* ---------- Navigation ---------- */
function naviguer() {
  let fichier = '';
  try { fichier = decodeURIComponent(location.hash.slice(1)); } catch { /* adresse invalide */ }
  const livret = livrets.find((l) => l.fichier === fichier);
  if (!$('catalogue').hidden) defilementCatalogue = window.scrollY;
  const revenait = !$('lecteur').hidden;
  fermer();
  if (livret) { ouvrir(livret); return; }
  document.title = NOM_SITE;
  $('lecteur').hidden = true;
  $('catalogue').hidden = false;
  if (revenait) window.scrollTo(0, defilementCatalogue);
}

$('recherche').addEventListener('input', filtrer);
$('moins').addEventListener('click', () => changerZoom(-1));
$('plus').addEventListener('click', () => changerZoom(1));
window.addEventListener('scroll', majPosition, { passive: true });
let derniereLargeur = window.innerWidth;
let attente;
window.addEventListener('resize', () => {
  if (window.innerWidth === derniereLargeur) return;
  derniereLargeur = window.innerWidth;
  clearTimeout(attente);
  attente = setTimeout(redisposer, 150);
});

history.scrollRestoration = 'manual';
try {
  livrets = await chargerListe();
  afficherListe();
  filtrer();
  naviguer();
  window.addEventListener('hashchange', naviguer);
} catch (e) {
  $('message').textContent = e.message;
}
