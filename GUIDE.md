# Guide : Les patrons de Maman

## Installer le site sur le Mac (une seule fois)

1. Installez GitHub Desktop : https://desktop.github.com
2. Connectez-vous avec votre compte GitHub.
3. Menu **File**, puis **Clone Repository**, choisissez **couture**, puis **Clone**.
4. Menu **Repository**, puis **Show in Finder** : c'est le dossier du site.

## Ouvrir le site

1. Dans ce dossier, double-cliquez sur **Ouvrir les patrons.command**.
2. Le site s'ouvre dans le navigateur. Une fenêtre du Terminal s'ouvre aussi : laissez-la ouverte.
3. Pour arrêter, fermez la fenêtre du Terminal.

Si le Mac refuse d'ouvrir le fichier : **Réglages Système**, **Confidentialité et sécurité**, descendez, puis **Ouvrir quand même**.

Double-cliquer sur `index.html` ne fonctionne pas : il faut passer par le fichier ci-dessus.

## Ajouter un livret

1. Copiez le PDF dans le dossier **pdf**.
2. Ouvrez **booklets.json** avec TextEdit.
3. Ajoutez un bloc par livret, comme dans cet exemple :

```json
[
  {
    "fichier": "tanga-dentelle.pdf",
    "titre": "Tanga en dentelle",
    "type": "Tanga"
  },
  {
    "fichier": "sac-plage.pdf",
    "titre": "Sac de plage",
    "type": "Sac"
  }
]
```

4. Enregistrez, puis rechargez la page du site.

À respecter :

1. Le nom du fichier est écrit exactement comme dans le dossier, avec `.pdf` à la fin.
2. Une virgule entre deux blocs, mais pas après le dernier.
3. Des guillemets droits `"`, pas `« »` ni `“ ”`. Dans TextEdit : **Réglages**, décochez **Guillemets courbes**.
4. Types déjà utilisés : `Maillot de bain`, `Haut de maillot de bain`, `Haut`, `Tanga`, `Bas`, `Short`, `Sac`. Vous pouvez en écrire d'autres.
5. Un PDF de plus de 100 Mo est refusé par GitHub.

La couverture est la première page du PDF, créée automatiquement. Les livrets s'affichent dans l'ordre du fichier.

## Modifier un livret

Changez le titre ou le type dans **booklets.json**, enregistrez, rechargez la page.

## Retirer un livret

Supprimez son bloc dans **booklets.json**, puis son PDF dans le dossier **pdf**.

## Sauvegarder sur GitHub

Dans GitHub Desktop : écrivez un court résumé, cliquez sur **Commit to main**, puis sur **Push origin**.

**Important :** le dépôt doit rester privé. Le rendre public exposerait tous les PDF, même ceux qui ont été supprimés.
