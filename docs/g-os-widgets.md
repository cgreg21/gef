# Widgets g-os

GEF peut produire des widgets JavaScript pour le gestionnaire de widgets de g-os (bureau et Dock, GNOME Shell 51). Le widget est un composant GEF avec son template GTPL. GEF le transforme en `create(context)`, la fonction que g-os appelle pour chaque instance, et l'empaquette dans un dossier que g-os importe tel quel.

Seul le format JavaScript de g-os est concerné (`entry: "widget.js"`). Le Widget Simple garde son format g-os.

## Créer un widget

```sh
gef new my-clock --type g-os-widget
cd my-clock
npm install
npm run check   # gef widget-check : valide widget.json
gef package     # construit dist-widget/my-clock/
```

Importez ensuite `dist-widget/my-clock/` depuis le gestionnaire de widgets de g-os (clic droit sur le bureau, **Configuration des widgets du bureau**). g-os met en cache les modules JavaScript importés : donnez un nouvel `id` à une nouvelle version, ou relancez la session après avoir remplacé une copie installée.

| Fichier | Rôle |
| --- | --- |
| `widget.json` | Manifeste g-os : `id`, `name`, `targets`, `size`, `minimum`, `configuration`… |
| `src/widget.ts` | Exporte `create = defineGosWidget({...})`. |
| `src/app/widget.component.ts` et `.gtpl` | La vue du widget. |
| `widget.css` | CSS St chargé dans le thème du Shell : gardez tous les sélecteurs sous la classe du widget. |
| `preview.svg` | Aperçu affiché par le catalogue g-os. |
| `assets/` | Ressources facultatives, copiées dans le paquet (accessibles avec `context.api.asset('assets/…')`). |

## `defineGosWidget`

```ts
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import { bootstrapGosWidget } from 'gnome-extension-framework/platform-gnome-shell';
import { WidgetComponent } from './app/widget.component';

// The template is compiled into WidgetComponent by `gef build`; the GEF UI components
// are registered automatically. `defineGosWidget` (runtime) remains the lower-level API.
export const create = bootstrapGosWidget(WidgetComponent, { St, clutter: Clutter });
```

Pour chaque instance, la fonction retournée monte le composant sur le moteur St et renvoie à g-os `{ actor, dragHandle, update, destroy }` :

- `actor` est l'acteur racine du template.
- `dragHandle` est l'acteur racine, ou celui renvoyé par l'option `dragHandle(root, instance)`.
- `update()` incrémente `context.tick`, que g-os déclenche lors d'un rafraîchissement du bureau.
- `destroy()` libère le composant, ses liaisons et son état. g-os détruit l'acteur lui-même puis appelle `destroy` : le moteur St ignore l'acteur déjà détruit, il n'y a pas de double destruction.

Options :

| Option | Usage |
| --- | --- |
| `component`, `render` | Composant décoré et fonction compilée par `gef compile`. |
| `St` | `gi://St`, importé par le point d'entrée. |
| `clutter` | `gi://Clutter`, nécessaire aux `Flex` en retour à la ligne ou pondérés et aux zones de texte. |
| `popupMenu` | `popupMenu.js` du Shell, nécessaire à `GefSelect`. |
| `components` | Registre de composants, ou fabrique (`createStUiRegistry`) appelée pour chaque instance. |
| `providers` | Services partagés par les composants du widget, voir [l'injection de dépendances](components.md#dependency-injection). |
| `dragHandle` | Choisit l'acteur qui sert à déplacer le widget sur la grille du bureau. |
| `dock` | Remplace la vue dans le Dock, par exemple `(raw) => raw.api.createDockBuiltin('clock', raw)`. Si elle renvoie `undefined`, le composant est utilisé. |

## Le contexte du widget

Le composant reçoit en entrée `@Input() context`, de type `GosWidgetContext<Config, State>`. S'il les déclare, il reçoit aussi les entrées `config`, `target`, `square` et `iconSize`. Partout dans le widget (constructeur ou initialiseur de champ d'un composant, service), `inject(GOS_WIDGET_CONTEXT)` donne le même contexte. L'option `providers` de `defineGosWidget` déclare des services communs aux composants du widget.

| Champ | Contenu |
| --- | --- |
| `target` | `'desktop'` ou `'dock'`. |
| `square` | `true` pour le format 1x1 du Dock. |
| `iconSize`, `iconPadding`, `orientation` | Dimensions et orientation du Dock. |
| `monitor`, `screen`, `instance` | Géométrie de l'écran, contexte du Dock et instance g-os (identifiant, placement…). |
| `config` | Configuration validée par g-os, figée. g-os recrée le widget quand elle change. |
| `state` | Signal de l'état persistant de l'instance. Il suit `api.watchState`, et `state.set(valeur)` l'enregistre avec `api.saveState` (16 Kio au plus une fois sérialisé). Remplacez l'objet au lieu de le modifier. |
| `tick` | Signal incrémenté à chaque `update()` de g-os. |
| `api` | L'API g-os complète et typée (`GosWidgetApi`) : horloge, notifications, médias, météo, calculatrice, statistiques… |
| `scope` | `ResourceScope` libéré à la destruction du widget. |
| `raw` | Le contexte g-os d'origine. |

```ts
@Component({ selector: 'my-clock-widget', templateUrl: './widget.component.gtpl' })
export default class WidgetComponent {
  @Input() context!: GosWidgetContext<WidgetConfig, WidgetState>;
  readonly time = signal('');

  ngOnInit(): void {
    const update = () => this.time.set(this.context.api.clockTimeText());
    this.context.api.watchClock(update); // déconnecté par g-os à la destruction
    update();
  }

  count(): number { return this.context.state.get().count ?? 0; }
  increment(): void { this.context.state.set({ ...this.context.state.get(), count: this.count() + 1 }); }
}
```

```html
<Flex direction="column" gap="6" class="my-clock">
  <StLabel [text]="context.config.title" />
  @if (context.config['show-clock'] && !context.square) {
    <StLabel class="my-clock-time" [text]="time.get()" />
  }
  <GefButton [label]="'+1 (' + count() + ')'" (clicked)="increment()" />
</Flex>
```

## Validation et empaquetage

`validateGosWidgetManifest(json)`, exporté par le runtime et utilisé par `gef widget-check`, applique les règles du gestionnaire g-os : `apiVersion: 1`, identifiant de 64 caractères au plus, `entry: "widget.js"`, chemins relatifs sans `..`, surfaces `desktop`/`dock`, tailles, et champs `switch`, `number`, `text`, `font` (nom d'une famille de polices, vide pour celle du thème), `select`, `color` (128 au plus). Les clés `background-style`, `background-color`, `shadow`, `text-shadow` et `icon-shadow` sont réservées par g-os pour l'apparence des cartes. GEF vérifie en plus que les valeurs par défaut respectent leur champ.

`gef package` exécute `scripts/package.mjs`, qui appelle `packageGosWidget()` de `gnome-extension-framework/scripts/package-gos-widget.mjs`. Le dossier produit contient le manifeste, `widget.js` et ses modules, la CSS, l'aperçu, `assets/` et le runtime GEF embarqué (environ 60 fichiers). Les imports `gnome-extension-framework/*` y sont réécrits en chemins relatifs. Le dossier est ensuite vérifié selon les limites de l'import g-os : 512 entrées, 32 Mio, pas de lien symbolique.

## Limites

- Les tests de GEF simulent g-os et St. Un widget doit encore être essayé dans une vraie session g-os sur GNOME Shell 51.
- Comme tout widget JavaScript g-os, le code s'exécute dans le processus GNOME Shell avec les droits de l'utilisateur : n'importez que des paquets de confiance.
