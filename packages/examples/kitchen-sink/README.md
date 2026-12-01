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

La navigation entre les huit écrans utilise le routeur GEF (`/overview`, `/actions`, `/forms`, `/preferences`, `/layouts`, `/tasks`, `/notes`, `/calculator`) et propose des commandes **Back**/**Forward** qui reflètent les possibilités de l'historique. Les écrans restent montés : changer de route préserve leur état. Le bouton **View source** affiche le template GTPL et, pour les applications complètes, le code TypeScript dans des onglets.

## Notes locales

Les notes sont enregistrées explicitement avec **Save note**. **Discard changes** restaure la dernière version enregistrée. Un brouillon doit être sauvegardé ou abandonné avant de sélectionner une autre note ; fermer la fenêtre demande confirmation si des changements ne sont pas sauvegardés.

Le fichier JSON est stocké dans `gef-kitchen-sink/notes.json`, sous :

- Linux : `$XDG_DATA_HOME`, ou `~/.local/share` par défaut.
- Windows : `%LOCALAPPDATA%`, ou `~/AppData/Local` par défaut.
- macOS : `~/Library/Application Support`.

La première ouverture fournit deux notes de démonstration sans écrire sur disque. Un fichier vide de notes (`[]`) reste vide au redémarrage. Un échec de sauvegarde laisse le brouillon dans l'éditeur ; un fichier invalide ou illisible bloque les sauvegardes pour conserver son contenu. Réparez ce fichier puis redémarrez l'application pour réactiver l'enregistrement. Utilisez une seule instance pour éditer les mêmes notes : il n'y a pas de fusion entre processus.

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
- `apps/` — modèles réactifs des applications et stockage local des notes.
- `demos/` — écrans GTPL.
- `kitchen-sink.js` — point d'entrée GJS.

## Vérification

```sh
npx vitest run packages/examples/kitchen-sink/apps/apps.spec.ts
npm run test:kitchen-sink
```

Le smoke test Node-GTK monte les huit écrans et vérifie l'édition des tâches, la saisie et la sauvegarde des notes, le calcul et la navigation. Son stockage de notes reste en mémoire. Sur Linux sans écran, utilisez `xvfb-run -a npm run test:kitchen-sink`. La commande de build découvre automatiquement tous les templates du dossier `demos/`.
