# Runtimes et compatibilité

GEF partage ses métadonnées de composants, son compilateur GTPL et une partie de son runtime. Il ne fournit pas un environnement graphique universel : chaque application utilise les widgets natifs de sa plateforme.

## Matrice des environnements

| Cible | Exécution | Interface native | Entrée générée | Validation |
| --- | --- | --- | --- | --- |
| Extension GNOME Shell | GJS dans le processus Shell | St et Clutter | src/extension.ts | Harness GNOME Shell 51 |
| Préférences d'extension | GJS dans un processus séparé | GTK4 et libadwaita | Module de préférences | Smoke tests GTK |
| Application desktop | Node.js avec node-gtk 4 | GTK4 et libadwaita | src/main.ts | Smoke tests Node-GTK et packaging natif |

Le compilateur GTPL et les métadonnées de composants peuvent être partagés. Les widgets, chargeurs de modules, cycles de vie et API de plateforme ne le sont pas. Les imports gi:// et resource:/// appartiennent à GJS. Les imports gi:Gtk-4.0 et gi:Adw-1 sont propres au chargeur ESM de Node-GTK.

## Prérequis

### Compiler et CLI

- Node.js 22 ou plus récent
- npm
- Dépendances installées avec npm install

Ces outils suffisent pour compiler GTPL, vérifier les templates, générer les projets et exécuter les tests TypeScript.

### Extension GNOME Shell

- GNOME Shell 51 et GJS compatibles
- Bibliothèques GNOME fournies par l'environnement Shell
- gnome-extensions pour empaqueter l'extension
- zip et unzip pour vérifier l'archive
- Une session GNOME réelle pour valider le comportement utilisateur

Le harness CI GNOME nécessite également D-Bus et un serveur X virtuel. Les tests GTK ne remplacent pas un essai dans une session GNOME Shell 51.

### Préférences GTK4/libadwaita

- GJS
- GTK4 et libadwaita
- Introspections GObject correspondantes
- Xvfb pour les smoke tests sans écran physique

Les préférences s'exécutent dans un processus distinct de l'extension. Gardez leurs imports et leur cycle de vie séparés.

### Application Node-GTK

- Node.js 22 ou plus récent
- node-gtk 4
- GTK4, libadwaita et leurs bibliothèques natives
- Outils de compilation et d'introspection requis par node-gtk sur la plateforme

L'application générée démarre avec node --import node-gtk/register. Elle n'est pas une extension GNOME Shell et ne peut pas importer les API privées du Shell.

## Dessin Cairo, informations système et APIs GNOME

### Dessin Cairo

Le runtime exporte `connectGtkCairoDraw` et `connectStCairoDraw`. Créez vous-même le widget natif (`Gtk.DrawingArea` ou `St.DrawingArea`), puis reliez son callback à un `ResourceScope` :

```ts
import St from 'gi://St';
import {
  ResourceScope,
  connectStCairoDraw,
  type StCairoContext,
  type StCairoDrawingArea,
} from 'gnome-extension-framework/runtime';

const scope = new ResourceScope();
const area = new St.DrawingArea() as StCairoDrawingArea<StCairoContext>;
const drawing = connectStCairoDraw(area, (cr, width, height) => {
  cr.setSourceRGB(0.2, 0.5, 0.9);
  cr.arc(width / 2, height / 2, Math.min(width, height) / 3, 0, Math.PI * 2);
  cr.fill();
}, scope);

drawing.queueDraw();
```

Le handle libère le callback ou le signal à `dispose()` ou à la fermeture du scope. Le contexte St est disposé par GEF à la fin du callback; le contexte GTK reste géré par GTK. Gardez les callbacks de dessin synchrones et limitez-les au dessin, sans modifier des widgets. `CairoContext` décrit les opérations courantes; les callbacks restent génériques pour permettre d'utiliser des types Cairo plus complets.

Pour GTK4, utilisez le même callback avec `Gtk.DrawingArea` et `GtkCairoDrawingArea<CairoContext>` :

```ts
import Gtk from 'gi://Gtk';
import {
  connectGtkCairoDraw,
  type CairoContext,
  type GtkCairoDrawingArea,
} from 'gnome-extension-framework/runtime';

const area = new Gtk.DrawingArea() as GtkCairoDrawingArea<CairoContext>;
const drawing = connectGtkCairoDraw(area, (cr, width, height) => {
  cr.setSourceRGB(0.2, 0.5, 0.9);
  cr.rectangle(0, 0, width, height);
  cr.fill();
});
drawing.queueDraw();
```

### Informations système Linux

Ces helpers sont propres à Linux/GJS, pas à Windows, macOS ou Node-GTK. GEF ne lance pas de commandes shell pour collecter des métriques :

```ts
import Gio from 'gi://Gio';
import {
  createGioTextFileReader,
  createLinuxSystemInfoReader,
  createUPowerDisplayDeviceProxy,
  readLinuxGpuPciId,
  readUPowerBatteryInfo,
} from 'gnome-extension-framework/runtime';

const readTextFile = createGioTextFileReader(Gio);
const systemInfo = createLinuxSystemInfoReader(readTextFile);
const firstSample = await systemInfo.read(); // CPU: usagePercent vaut null au premier échantillon
const nextSample = await systemInfo.read();  // CPU, mémoire et swap
const gpu0 = await readLinuxGpuPciId(readTextFile, 0); // IDs PCI, pas le nom commercial
const upower = await createUPowerDisplayDeviceProxy(Gio);
const battery = readUPowerBatteryInfo(upower); // null si aucune batterie n'est présente
```

Les compteurs CPU/RAM viennent de `/proc`; la charge CPU est calculée entre deux lectures. Le GPU est identifié par ses IDs PCI sous `/sys/class/drm/cardN/device`, à partir d'un index de carte explicite. La batterie utilise les propriétés mises en cache par UPower sur le bus système; `connectGObjectSignal(upower, 'g-properties-changed', ...)` permet de réagir aux changements. Les accès manquants ou malformés lèvent une erreur, et l'absence de batterie est représentée explicitement par `null`.

Pour obtenir la capacité du système de fichiers contenant un chemin :

```ts
import Gio from 'gi://Gio';
import { readGioDiskInfo } from 'gnome-extension-framework/runtime';

const disk = await readGioDiskInfo(Gio, '/home');
log(JSON.stringify(disk)); // type, taille totale, espace libre/utilisé et pourcentage utilisé
```

Cette API asynchrone GIO décrit un seul système de fichiers choisi par le chemin fourni; elle n'énumère pas les disques ou les points de montage. Le type peut être `null` si le backend ne le fournit pas. Les erreurs GIO, attributs de capacité manquants ou valeurs incohérentes sont signalés par rejet de la promesse.

Pour lire les interfaces réseau et leurs compteurs cumulés :

```ts
import Gio from 'gi://Gio';
import {
  createGioTextFileReader,
  createLinuxNetworkInfoReader,
} from 'gnome-extension-framework/runtime';

const readTextFile = createGioTextFileReader(Gio);
const network = await createLinuxNetworkInfoReader(readTextFile).read();
for (const nic of network.interfaces) {
  log(`${nic.name} (${nic.state}): RX ${nic.receivedBytes} B, TX ${nic.transmittedBytes} B`);
}
```

Le helper Linux/GJS lit `/proc/net/dev` et `/sys/class/net`; il fournit l'état opérationnel, l'adresse matérielle et les octets/paquets reçus et transmis, avec erreurs et pertes. Les compteurs sont cumulatifs depuis le démarrage ou la réinitialisation de l'interface, pas des débits instantanés. Cette API ne fournit pas les adresses IP, DNS ou la connectivité Internet.

Pour surveiller CPU/RAM sans faire se chevaucher les lectures, le helper GJS prend en charge les mises à jour périodiques et le nettoyage :

```ts
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {
  ResourceScope,
  createGjsScheduler,
  createGioTextFileReader,
  createLinuxSystemInfoReader,
  watchLinuxSystemInfo,
} from 'gnome-extension-framework/runtime';

const scope = new ResourceScope();
const readTextFile = createGioTextFileReader(Gio);
const reader = createLinuxSystemInfoReader(readTextFile);
watchLinuxSystemInfo(reader, createGjsScheduler(GLib), {
  intervalMilliseconds: 1000,
  onInfo: info => log(JSON.stringify(info)),
  onError: error => logError(error, 'GEF system information polling failed'),
}, scope);
```

Le polling commence immédiatement et s'arrête avec `scope.dispose()`. `onError` reçoit les erreurs de lecture (et les exceptions de `onInfo`); il est appelé pour chaque échec d'échantillonnage, puis le polling continue.

### Autres bibliothèques GNOME

Les extensions s'exécutent dans GJS et peuvent importer les modules de leur environnement (`gi://Gio`, `gi://GLib`, `gi://Clutter`, `gi://St`, `gi://Meta`, `gi://Shell`) ainsi que les modules Shell `resource:///...`. Le scaffold ajoute des déclarations TypeScript permissives pour ces imports; elles ne constituent pas une vérification des signatures GI. Les fonctions GEF exportées fournissent des contrats typés pour ses helpers courants (ordonnanceur GLib, signaux GObject/D-Bus, transitions Clutter, dessin et lecture système). Vérifiez la documentation de la version cible avant d'utiliser une API interne de Meta ou Shell.

### 3D et Vulkan

Une extension GNOME Shell ne possède pas son propre contexte GPU : le rendu est piloté par Mutter/Clutter. GEF n'expose donc pas Vulkan dans le processus Shell. Les acteurs Clutter restent l'API 3D/animation native disponible pour une extension. Un moteur Vulkan pourrait être étudié séparément pour une application desktop, avec son propre processus et son intégration de surface; ce n'est pas inclus ici.

## Commandes de validation

Depuis un projet généré :

```sh
npm install
gef build
gef test
gef doctor
```

Pour une extension, empaquetez puis testez dans une session GNOME Shell 51 :

```sh
gef package
gef ego-check dist/extension
```

Pour une application Node-GTK :

```sh
npm start
gef package
```

Dans le dépôt GEF :

```sh
npm run check
npm run build
npm run test:gtk
npm run test:node-gtk:availability
npm run test:kitchen-sink
```

Les jobs Linux, GTK4 et GNOME Shell 51 sont actifs. Les jobs Windows et macOS sont actuellement suspendus dans la CI ; leurs anciens résultats ne constituent pas une validation des changements récents. Un test de packaging sur une plateforme ne valide pas les dépendances ou le comportement natif d'une autre plateforme. Les [critères de release](release-criteria.md) précisent les preuves attendues avant publication.

## Mesurer les listes `@for`

Depuis le dépôt, `npm run benchmark` affiche `repeatOperations` : pour chaque modification d’une liste de 100 lignes, on y lit le nombre d’insertions (`insert`), de déplacements (`move`) et de retraits (`remove`) demandés par GTK et St à des conteneurs instrumentés. Ces compteurs excluent le montage initial et la destruction finale.

Par exemple, supprimer la première ligne doit produire un seul retrait ; envoyer cette ligne à la fin doit produire un seul déplacement. Les deux opérations conservent les widgets des autres lignes. Les compteurs portent sur les conteneurs qui savent déplacer un enfant. Quand le conteneur ne sait qu’ajouter un enfant en fin de liste ou le retirer, le renderer conserve le début de la liste jusqu’à la première différence et reconstruit la suite. Le [scénario commun](../tests/native-repeat.js) parcourt les enfants natifs après une rotation, une modification mixte, une suppression, le passage par `@empty` et le repeuplement. Le [smoke test Node-GTK](../tests/node-gtk/smoke.mjs) le joue sur les widgets GTK ; sous GNOME Shell 51, une [extension de test](../tests/gnome-shell-51/repeat-probe/extension.js) le joue sur les acteurs St avec le runtime du paquet installé.

## Limites actuelles

- GEF cible GNOME Shell 51 pour ses extensions. La compatibilité avec d'autres versions n'est pas garantie.
- Les runtimes GJS et Node-GTK ne sont pas interchangeables.
- Les composants disponibles dépendent des widgets exposés par le renderer natif. Une API commune ne garantit pas que chaque propriété ou widget existe sur chaque plateforme.
- GTPL génère des fonctions de rendu ; il ne fournit ni DOM, ni navigateur, ni moteur HTML.
- Sur une seule ligne, `Flex` distribue l’espace libre avec `justify="start|center|end|space-between"` ou un binding `[justify]`. Avec `wrap="true"`, GTK utilise `Gtk.FlowBox` et St utilise `Clutter.FlowLayout` ; pour un hôte St personnalisé, passer `{ clutter: Clutter }`. Les enfants visibles se redisposent quand l’espace disponible change. Voir les [options et limites](ui-layout.md#wrapping-flex). Sur une ligne ou une colonne, `grow` attribue à chaque enfant une part du surplus, selon son poids entier de 0 à 64. Voir le [mode pondéré](ui-layout.md#weighted-flex).
- Le packaging doit être exécuté sur le système cible. Le bundle macOS n'est pas signé ni notarié.
- Les smoke tests automatisés vérifient des chemins représentatifs, pas toutes les configurations de bureau, tous les thèmes ou toutes les extensions tierces.

## Avant distribution

1. Vérifiez les versions de GNOME Shell et les bibliothèques natives ciblées.
2. Lisez et comprenez le JavaScript généré et les scripts de packaging.
3. Testez activation, désactivation et réactivation dans une session Shell réelle.
4. Vérifiez que chaque signal, timer, acteur, abonnement et effet réactif possède un nettoyage.
5. Testez l'application Node-GTK et son bundle sur chaque système visé.
6. Ne présentez pas les résultats CI comme une certification générale ou une approbation EGO.
