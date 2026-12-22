# Réactivité

GEF met à jour l'interface avec des signaux à grain fin, comme Angular : chaque binding
de template est un petit effet qui ne relit que les signaux qu'il utilise. Il n'y a pas de
détection de changement globale ni de rafraîchissement manuel.

## Signaux

```ts
import { batch, computed, effect, linkedSignal, signal, untracked } from 'gnome-extension-framework/runtime';

const count = signal(0);
const doubled = computed(() => count() * 2);   // paresseux et mémorisé

count.set(1);
count.update((value) => value + 1);
doubled();                                      // 4

const ref = effect((onCleanup) => {
  const id = setTimeout(() => console.log(doubled()), 100);
  onCleanup(() => clearTimeout(id));            // avant la prochaine exécution et à la destruction
});
ref.destroy();                                  // ou ref()
```

- Un signal se lit en l'appelant (`count()`), comme dans Angular. `count.get()` reste accepté.
- `signal(value, { equal })` et `computed(fn, { equal })` acceptent une fonction d'égalité.
  Une valeur égale ne déclenche rien.
- `computed` ne calcule que lorsqu'on le lit, et seulement si une dépendance a changé. Un
  `computed` que personne n'affiche ne garde aucun abonnement : il ne coûte rien et n'a pas
  besoin d'être libéré (`dispose()` reste disponible pour figer sa valeur).
- `effect` s'exécute tout de suite, puis une fois par lot de changements, quand tous les
  `computed` sont à jour : il ne voit jamais d'état intermédiaire (pas de « glitch »). Il ne
  se relance pas si un `computed` lu a été recalculé à une valeur égale.
- `batch(() => { a.set(1); b.set(2); })` applique plusieurs écritures en un seul passage.
  Les gestionnaires d'événements des templates (`(clicked)="…"`) sont déjà exécutés dans un
  `batch`, comme Angular lance la détection de changement après un événement.
- `afterNextRender(() => bouton.grab_key_focus())` attend que les widgets affichent les valeurs actuelles : tout de suite,
  ou à la fin du `batch` en cours.
- `untracked(() => other())` lit un signal sans créer de dépendance.
- `linkedSignal(() => options()[0])` est un signal modifiable, réinitialisé quand sa source change.
- `signal.asReadonly()` donne une vue en lecture seule ; `isSignal(value)` reconnaît un signal.

## Dans les composants

```ts
import { Component, computed, input, model, output } from 'gnome-extension-framework/runtime';

@Component({
  selector: 'app-counter',
  template: `
    <GefLabel [text]="label() + ' : ' + count()" />
    <GefButton label="+" (clicked)="increment()" />
  `,
})
export class CounterComponent {
  readonly label = input('Total');                       // [label]="…"
  readonly step = input(1, { alias: 'by' });             // [by]="…"
  readonly id = input.required<string>();                // erreur au montage s'il manque
  readonly count = model(0);                             // [(count)]="…" ; émet countChange
  readonly reset = output<void>();                       // (reset)="…"
  readonly isEmpty = computed(() => this.count() === 0);

  increment(): void { this.count.update((value) => value + this.step()); }
}
```

- `input()`, `input.required()`, `model()` et `output()` n'ont pas besoin de décorateur :
  `gef build` les trouve dans la classe et vérifie les templates parents, et le runtime les
  trouve sur l'instance au montage.
- Les champs `@Input()` classiques sont aussi réactifs : GEF les transforme en propriétés
  adossées à un signal. Un template ou un `computed` qui lit `this.label` se met à jour
  quand le parent change la valeur, ou quand le composant l'écrit lui-même. Un accesseur
  déclaré par la classe (`@Input() set label(v)`) est laissé tel quel.
- `[(value)]="name"` accepte un champ ordinaire ou un signal modifiable : avec un signal,
  GEF lit `name()` et écrit `name.set($event)`.
- Un membre de `@HostBinding` peut être un signal.

## Données asynchrones et requêtes de vue

```ts
import { resource, viewChild, viewChildren } from 'gnome-extension-framework/runtime';

export class UserComponent {
  readonly id = input.required<string>();
  readonly user = resource({
    params: () => this.id(),                       // relancé quand id change
    loader: ({ params, abortSignal }) => fetchUser(params, abortSignal),
  });
  readonly search = viewChild<Gtk.SearchEntry>('search');   // <GtkSearchEntry #search />
  readonly rows = viewChildren<Gtk.Label>('row');
}
```

- `resource()` expose `value()` (modifiable avec `set()`), `status()` (`idle`, `loading`,
  `reloading`, `resolved`, `error`, `local`), `error()`, `isLoading()`, `hasValue()` et
  `reload()`. Une réponse périmée est ignorée, et la requête précédente est annulée quand
  `AbortController` existe. Une ressource déclarée dans un champ est détruite avec le composant.
- `viewChild('name')` donne le widget (ou l'instance pour un composant) marqué `#name` dans
  le template du composant, et `viewChildren('name')` tous ceux de ce nom. Ce sont des
  signaux : ils suivent les blocs `@if` et `@for`. `viewChild.required('name')` lève une
  erreur s'il ne trouve rien.

## Ne rien calculer pour ce qui est caché

`gtkWidgetMapped(widget, scope)` et `clutterActorMapped(actor, scope)` donnent un signal vrai
tant que le widget est affiché (fenêtre visible, page de pile active, menu GNOME Shell ouvert).
`watchLinuxSystemInfo` accepte `active` et ne lit `/proc` que pendant ce temps :

```ts
const visible = clutterActorMapped(this.menu.actor, scope);
watchLinuxSystemInfo(reader, scheduler, { intervalMilliseconds: 2000, onInfo, onError, active: visible }, scope);
```

Le même signal peut conditionner un `effect` coûteux ou une animation.

`@defer` crée une partie du template plus tard (au premier tour de boucle libre, après un
délai ou quand une condition devient vraie) et `@for (...; virtual)` ne crée que les lignes
visibles d'une longue liste (voir le [langage GTPL](gtpl-language.md)). Avec 5000 lignes via
Node-GTK, le montage passe de 1,2 s à 0,19 s et le tas JavaScript de 27 Mo à 3,2 Mo.

Un effet qui n'a lu aucun signal (binding sur une constante ou un champ jamais modifié) ne
peut plus se relancer : GEF libère alors sa fonction et ce qu'elle capture.

## Coût mémoire et CPU

`node --expose-gc scripts/benchmark-reactivity.mjs` (ou `npm run benchmark:reactivity`)
mesure le cœur réactif. Mesures sur Node 22, avant (0.1.0-alpha.7) et après cette version :

| Mesure | Avant | Après |
| --- | --- | --- |
| Mémoire par signal | 362 o | 235 o |
| Mémoire par `computed` (hors source) | 907 o | 384 o |
| Mémoire signal + effet (un binding) | 833 o | 748 o |
| Mémoire d'un binding constant (avec le petit objet qu'il capture) | 801 o | 249 o |
| 100 `computed` lus par un binding : exécutions du binding par écriture | 100 | 1 |
| Même graphe : 200 écritures | 168 ms | 2,3 ms |
| 1000 `computed` jamais lus : 200 écritures | 27,9 ms | 0,02 ms |
| Gestionnaire qui écrit 3 signaux : exécutions du binding | 3 | 1 |
| 1000 bindings, 20 mises à jour chacun | 3,1 ms | 2,3 ms |
| `@if (count > 0)` + `@switch` sur un compteur : branches reconstruites pour 1000 écritures | 2000 | 0 |

Avec de vrais widgets GTK (`scripts/benchmark-gtk-list.mjs`, liste `@for` de 1000 lignes
contenant chacune un `@if`, via Node-GTK) :

| Mesure | Avant | Après |
| --- | --- | --- |
| Ajouter une ligne | 23,8 ms | 3,1 ms |
| Basculer une ligne | 0,83 ms | 0,84 ms |
| Montage | 116 ms | 119 ms |
| Tas JavaScript après montage | 7,4 Mo | 8,1 Mo |

Le gain sur l'ajout vient des `@if` qui ne se reconstruisent plus ; il coûte environ
0,7 Ko de mémoire par bloc `@if` (le calcul mémorisé de la condition).

Un bloc `@if` ou `@switch` ne reconstruit ses widgets que lorsque la branche choisie change
(avec `@if (x; as alias)`, aussi quand la valeur change). Avant, chaque changement d'une
valeur lue par la condition détruisait et recréait la branche. Les labels ne rappellent pas
GTK ou St quand le texte est identique.

Chaque exécution de binding évitée est aussi une mise à jour de widget GTK ou St évitée,
donc moins de relayout et de redessin côté GPU.
