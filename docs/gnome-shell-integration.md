# Intégration GNOME Shell 51

Ces helpers couvrent les besoins d'une extension qui remplace ou complète l'interface du Shell : menus des indicateurs, barre et Dock posés dans le « chrome » de Mutter, reconstruction par écran, glisser-déposer et animations. Ils ciblent **GNOME Shell 51 uniquement**.

Tous suivent la même règle que le reste du runtime : l'extension leur passe les modules du Shell (`Main.layoutManager`, `PopupMenu`, `DND`…), le runtime n'importe jamais `resource:///org/gnome/shell/...` lui-même, et chaque ressource est libérée par un `ResourceScope` facultatif.

```ts
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
```

## Menus déclaratifs : `bindShellMenu`

`bindShellMenu(menu, entries, PopupMenu, scope?)` remplit un `PopupMenu`, une `PopupMenuSection` ou le `menu` d'un sous-menu à partir d'une liste d'entrées. `entries` s'exécute dans un effet réactif : si un signal lu change, le contenu est reconstruit (`removeAll()` puis ajout). Les connexions des anciens éléments sont libérées à chaque reconstruction.

| `kind` | Élément natif | Champs |
| --- | --- | --- |
| `item` | `PopupMenuItem`, ou `PopupImageMenuItem` si `icon` est donné | `label`, `icon?`, `ornament?` (`none`, `dot`, `check`), `sensitive?`, `styleClass?`, `onActivate?` |
| `switch` | `PopupSwitchMenuItem` | `label`, `active`, `sensitive?`, `styleClass?`, `onToggle?(active)` |
| `separator` | `PopupSeparatorMenuItem` | `label?` |
| `submenu` | `PopupSubMenuMenuItem` | `label`, `icon?`, `items`, `sensitive?`, `styleClass?` |

```ts
const devices = signal<readonly Mount[]>([]);
const button = new PanelMenu.Button(0.5, 'removable-devices');
bindShellMenu(button.menu, () => [
  ...devices.get().map((mount) => ({ kind: 'item' as const, label: mount.name, icon: 'media-eject', onActivate: () => eject(mount) })),
  { kind: 'separator' },
  { kind: 'switch', label: 'Afficher dans la barre', active: visible.get(), onToggle: (value) => visible.set(value) },
], PopupMenu, scope);
```

GNOME Shell n'accepte pas de sous-menu dans un sous-menu : la liste est alors refusée et le menu reste vide. `binding.refresh()` reconstruit le menu pour des entrées qui dépendent d'un état non réactif.

## Chrome et écrans

`addShellChrome(Main.layoutManager, actor, options, scope?)` ajoute un acteur au chrome et le retire à la libération. Options : `affectsStruts` (réserve l'espace, comme un Dock fixe), `affectsInputRegion`, `trackFullscreen` (masqué en plein écran) et `layer: 'top'` pour `addTopChrome` (au-dessus des dialogues modaux, comme la barre). L'acteur reste à l'appelant, qui le détruit après le retrait.

`forEachShellMonitor(Main.layoutManager, create, scope?)` appelle `create(monitor, monitorScope, isPrimary)` pour chaque écran. Au signal `monitors-changed`, tous les scopes par écran sont libérés puis recréés pour la nouvelle disposition :

```ts
forEachShellMonitor(Main.layoutManager, (monitor, monitorScope) => {
  const dock = mountDecoratedComponent(DockComponent, renderDock, injector, host, { monitor });
  monitorScope.add(() => dock.destroy());
  addShellChrome(Main.layoutManager, dock.view.node, { affectsStruts: true, trackFullscreen: true }, monitorScope);
}, scope);
```

## Glisser-déposer

Le glisser-déposer natif du Shell (`dnd.js`) lit les sources et les cibles via `actor._delegate`. Les helpers fusionnent leurs méthodes dans ce délégué et restaurent les valeurs précédentes à la libération, si bien qu'une icône peut être à la fois source et cible.

- `makeShellDraggable(DND, actor, { params, getDragActor, getDragActorSource, onBegin, onCancel, onEnd }, scope?)` appelle `DND.makeDraggable` et retourne `{ draggable, dispose }`. Le Shell garde l'objet natif jusqu'à la destruction de l'acteur : la libération déconnecte les callbacks et retire les méthodes du délégué. Créez l'acteur dans le même scope pour arrêter complètement le glisser.
- `registerShellDropTarget(DND, actor, { handleDragOver?, acceptDrop }, scope?)` : `handleDragOver` retourne `'none'`, `'copy'`, `'move'` ou `'continue'` (par défaut `'move'`) ; `acceptDrop` retourne `true` si le dépôt est traité.
- `addShellDragMonitor(DND, { dragMotion?, dragDrop? }, scope?)` ajoute un moniteur global, utile pour faire apparaître un Dock masqué pendant un glisser.
- `attachShellDelegate(actor, members, scope?)` expose la fusion de délégué pour d'autres API du Shell qui le lisent.

## Animations

`easeClutterActor(actor, { properties, duration, delay?, mode?, onStopped? }, scope?)` anime plusieurs propriétés avec `actor.ease()`, par exemple `{ scale_x: 1.4, scale_y: 1.4, translation_y: -8 }` pour une magnification. L'annulation retire chaque transition sous son nom Clutter (`scale_x` devient `scale-x`). `onStopped(finished)` est appelé une fois ; `finished` vaut `false` si la transition a été interrompue. `animateClutterActor` reste disponible pour une seule propriété et utilise maintenant le même nom de transition.

## Préférences et réglages

- `presentAdwAlertDialog(Adw, parent, { heading, body?, responses, defaultResponse?, closeResponse?, extraChild? }, scope?)` affiche un `Adw.AlertDialog` et résout avec l'identifiant de la réponse choisie. Chaque réponse peut avoir l'apparence `suggested` ou `destructive` ou être désactivée. La libération du scope ferme le dialogue et résout avec la réponse de fermeture.
- `bindGSettingsVariant<T>(settings, key, signature, GLib, scope?)` relie n'importe quel type GVariant à un signal (lecture par `recursiveUnpack()`, écriture par `new GLib.Variant(signature, value)`, égalité structurelle). `bindGSettingsIntMap` (`a{si}`) et `bindGSettingsStringMap` (`a{ss}`) couvrent les dictionnaires courants ; un type imbriqué comme `a{sa{si}}` passe par `bindGSettingsVariant`. Remplacez la valeur au lieu de la modifier en place.

## Migrer une extension existante

- **TypeScript 7** : les décorateurs GEF sont des décorateurs historiques. `tsc` 7.0 les compile avec `experimentalDecorators: true` et `useDefineForClassFields: false` ; il exige aussi `rootDir` quand `outDir` est défini. La commande `gef compile-ts` embarque TypeScript 5.9 : une extension qui compile déjà avec `tsc` 7 peut le garder et n'utiliser que `gef compile` pour les templates GTPL.
- **Bundler** : les modules du runtime et de l'UI sont de l'ESM sans dépendance à TypeScript. Ils se bundlent avec esbuild (`--format=esm --platform=neutral --external:gi://* --external:resource://*`) à côté des dépendances npm de l'extension.
- **Migration progressive** : `mountDecoratedComponent` retourne un composant dont `view.node` est un acteur St ordinaire. On peut l'insérer dans un conteneur existant, ou passer des constructeurs St propres à l'extension par l'option `components` de `createStRenderHost`. Une extension peut donc migrer vue par vue.
