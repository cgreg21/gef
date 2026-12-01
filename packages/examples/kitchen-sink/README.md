# GEF Kitchen Sink

Application GTK4 écrite en TypeScript. Elle présente les composants et les templates GTPL de GEF dans une vraie interface native.

## Démonstrations

- **Overview** — cartes de statistiques.
- **Actions** — boutons GEF, actions et contrôles natifs.
- **Forms** — champs texte, recherche, texte multiligne, mot de passe et boutons GEF.
- **Preferences** — libellés, interrupteurs et cases à cocher GEF, champ numérique GTK natif.
- **Layouts** — mises en page Flex, Sidebar et Grid.
- **Tasks** — ajout, édition, suppression, filtres et état terminé ; données de démonstration conservées en mémoire.
- **Notes** — liste, recherche, édition et sauvegarde locale ; protection des changements non enregistrés et messages d'erreur de stockage.
- **Calculator** — addition, soustraction, multiplication et division ; validation des nombres, erreurs et remise à zéro.
- **Text editor** — ouverture et enregistrement de fichiers UTF-8, création de documents, état modifié et restauration du dernier texte enregistré.
- **Recipes** — trois recettes complètes, recherche par titre ou ingrédient, catégories, portions, durée, ingrédients et étapes numérotées.

La navigation entre les dix écrans utilise le routeur GEF (`/overview`, `/actions`, `/forms`, `/preferences`, `/layouts`, `/tasks`, `/notes`, `/calculator`, `/editor`, `/recipes`) et propose des commandes **Back**/**Forward** qui reflètent les possibilités de l'historique. Les écrans restent montés : changer de route préserve leur état. Le bouton **View source** affiche le template GTPL et, pour les applications complètes, le code TypeScript dans des onglets.

## Notes locales

Les notes sont enregistrées explicitement avec **Save note**. **Discard changes** restaure la dernière version enregistrée. Un brouillon doit être sauvegardé ou abandonné avant de sélectionner une autre note ; fermer la fenêtre demande confirmation si des changements ne sont pas sauvegardés.

Le fichier JSON est stocké dans `gef-kitchen-sink/notes.json`, sous :

- Linux : `$XDG_DATA_HOME`, ou `~/.local/share` par défaut.
- Windows : `%LOCALAPPDATA%`, ou `~/AppData/Local` par défaut.
- macOS : `~/Library/Application Support`.

La première ouverture fournit deux notes de démonstration sans écrire sur disque. Un fichier vide de notes (`[]`) reste vide au redémarrage. Un échec de sauvegarde laisse le brouillon dans l'éditeur ; un fichier invalide ou illisible bloque les sauvegardes pour conserver son contenu. Réparez ce fichier puis redémarrez l'application pour réactiver l'enregistrement. Utilisez une seule instance pour éditer les mêmes notes : il n'y a pas de fusion entre processus.

## Fichiers texte

Dans **Text editor**, saisissez le chemin complet d'un fichier puis choisissez **Open file**. Modifiez le texte et utilisez **Save file** pour remplacer la version ouverte. Pour enregistrer une copie, saisissez un nouveau chemin vers un fichier qui n'existe pas encore ; son dossier doit déjà exister. **New document** crée un document vide. **Discard text changes** restaure le dernier texte ouvert ou enregistré en mémoire. L'ouverture d'un autre document et la création d'un document vide sont bloquées tant que des modifications restent en cours. La fermeture de l'application protège les brouillons de Notes et de Text editor.

Le stockage accepte les fichiers réguliers UTF-8 et conserve les fins de ligne et l'éventuel BOM. Les dossiers, liens symboliques, données avec octets nuls et encodages UTF-8 invalides sont refusés à l'ouverture. Une erreur laisse le document et son état modifié intacts. Une sauvegarde vers un nouveau chemin refuse tout fichier existant ; une sauvegarde de la version ouverte vérifie que son contenu sur disque n'a pas changé. En cas de conflit, sauvegardez vers un nouveau chemin ou abandonnez le brouillon avant de rouvrir le fichier.

L'écriture passe par un fichier temporaire voisin, puis un renommage pour remplacer un fichier ouvert ou un lien physique pour publier un nouveau fichier sans écrasement. Le système de fichiers doit permettre ces opérations ; les erreurs sont affichées et les fichiers temporaires sont nettoyés. Les contrôles de contenu détectent les modifications externes avant le remplacement, sans verrouillage entre processus : utilisez un seul éditeur pour écrire le même fichier. Il n'y a pas de sélection de fichier par boîte de dialogue, de conversion d'encodage ou de sauvegarde automatique.

## Recettes

**Recipes** fournit un catalogue de démonstration en mémoire, consultable sans stockage ni service externe. La recherche porte sur le titre, la catégorie et les ingrédients et se combine avec le filtre de catégorie. La recette sélectionnée reste affichée si elle correspond aux filtres ; sinon la première correspondance est affichée. Une recherche vide de résultats masque les détails. L'édition et la persistance de recettes ne font pas partie de cet exemple.

## Composants GEF

Le registre du Kitchen Sink part de `createGtkUiRegistry()` : les douze composants UI publics sont donc disponibles dans les templates. Actions utilise `GefButton` et `GefLabel`. Forms utilise les champs et boutons GEF. Preferences utilise `GefLabel`, `GefSwitch` et `GefCheckbox`, avec des bindings de propriétés booléennes typés et des libellés associés par composition. Le champ numérique reste un `GtkSpinButton`, car la bibliothèque UI ne propose pas encore de composant numérique dédié.

L'application déclare aussi deux composants de démonstration dans `components.ts` :

- `GefSectionHeader` — titre et description.
- `GefMetricCard` — titre, valeur et détail.

Ces composants utilisent les décorateurs et métadonnées GEF, puis sont ajoutés au registre UI GTK.

## Lancer l'application

Depuis la racine du dépôt :

```sh
npm install
npm run kitchen-sink
```

Pour compiler sans lancer l'application :

```sh
npm run build:kitchen-sink
```

Prérequis : Node.js 22+, GTK4 et la dépendance Node-GTK du projet.

## Fichiers

- `kitchen-sink.ts` — application, routeur GEF et navigation.
- `components.ts` — composants GEF de démonstration et registre UI GTK.
- `demos.ts` — catalogue partagé par l'application et son smoke test.
- `apps/` — modèles réactifs des applications, stockage local des notes et adaptateur de fichiers texte.
- `demos/` — écrans GTPL.
- `kitchen-sink.js` — point d'entrée GJS.

## Vérification

```sh
npx vitest run packages/examples/kitchen-sink/apps
npm run test:kitchen-sink
```

Le smoke test Node-GTK monte les dix écrans et vérifie l'édition des tâches, la saisie et la sauvegarde des notes, le calcul, l'ouverture/enregistrement de vrais fichiers texte temporaires, les conflits sur disque, les filtres de recettes et la navigation. Son stockage de notes reste en mémoire et ses fichiers texte sont supprimés à la fin. Sur Linux sans écran, utilisez `xvfb-run -a npm run test:kitchen-sink`. La commande de build découvre automatiquement tous les templates du dossier `demos/` (onze templates au total avec celui du shell).
