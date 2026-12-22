# Alignement de GEF sur Angular : analyse et plan

Ce document compare la structure interne d'une application GEF et son compilateur
avec ceux d'Angular (v20+, composants standalone, builder `@angular/build:application`).
Il décrit ce qui a été aligné et ce qui reste à faire.

## 1. Comparaison

| Sujet | Angular | GEF avant cette PR | GEF après cette PR |
| --- | --- | --- | --- |
| Commande de build | `ng build` lit `angular.json` et lance un builder intégré (TS + templates + styles + assets → `dist/`) | `gef build` déléguait à `npm run build`, qui enchaînait `gef compile x.gtpl x.view.js && gef compile-ts` | `gef build` est un builder intégré qui lit `gef.json` : compilation AOT des composants, TS, styles, assets → `outputPath` |
| Compilation des templates | AOT par `ngtsc` pendant la compilation TS : `templateUrl` est lu, le template est compilé et inscrit dans la classe (`static ɵcmp`) | Étape séparée par fichier `.gtpl`, qui produit un module `*.view.js` à importer à la main | Transformer TypeScript AOT : chaque `@Component` reçoit sa fonction de rendu (`ɵrender`) dans le JS émis |
| Imports applicatifs | Uniquement des fichiers `.ts`, sans extension (`import { App } from './app/app'`) | Le code importait aussi un module généré (`./app/app.component.view.js`) et écrivait `.js` dans chaque import local | Uniquement des fichiers `.ts`, sans extension (`./app/app.component`) ; `gef build` ajoute `.js` à l'émission pour GJS et Node.js |
| Bootstrap | `bootstrapApplication(App, appConfig)`, aucun enregistrement ni montage manuel | `mountDecoratedComponent(App, renderApp, injector, host, …)` puis routeur et outlet assemblés à la main | `createShellApplication`, `bootstrapGtkApplication` et `bootstrapGosWidget` enregistrent les composants UI et montent l'application (indicateur de panneau, fenêtre, widget) automatiquement ; `bootstrapApplication(App, { host, … })` reste l'API de bas niveau |
| Portée des composants enfants | `imports: [Child, Pipe, Directive]` du composant standalone | Registre global par sélecteur (`createStUiRegistry()`), fonctions de rendu des enfants écrites à la main | `imports: [...]` sur `@Component` ; le runtime construit la portée à partir des imports (le registre global reste accepté) |
| Validation des templates | Erreurs de template = erreurs de build (sélecteurs, inputs/outputs) | Vérifiées seulement par `gef compile` sur un fichier isolé | Vérifiées pendant `gef build` avec le contrat de tous les composants du projet ; une erreur bloque l'émission |
| Cycle de vie | `ngOnInit`, `ngAfterViewInit`, `ngOnDestroy` | `onInit`, `onViewInit`, `onDestroy` | Les deux formes sont appelées |
| Réactivité | Signaux appelables, `computed` paresseux, `effect`, `input()`/`model()`/`output()`, `linkedSignal` | Signaux `get()`/`set()`, `computed` recalculé à chaque écriture, `@Input` non réactifs dans le template enfant | Alignée sur Angular, voir [réactivité](reactivity.md) |
| DI | `inject()` ou types du constructeur | `inject()` ou `deps: [...]` explicite (pas de métadonnées de réflexion) | Inchangé (voir phase 3) |
| Structure du projet | `angular.json`, `tsconfig.app.json`, `src/main.ts`, `src/app/app.ts|html|css`, `app.config.ts`, `app.routes.ts` | `gef.json`, `src/extension.ts` ou `src/main.ts`, `src/app/app.component.ts|gtpl` ; pas de `app.config.ts` ni de script de packaging pour une extension | Idem, sans fichiers `*.view.js` ; `gef.json` accepte `tsConfig`, `styles`, `assets` comme les options du builder Angular ; `gef package` empaquète l'extension sans script npm |

### Différences qui restent par nature

- Angular cible le DOM et le navigateur ; GEF cible GJS (GNOME Shell) et Node-GTK. Il n'y a donc pas
  d'`index.html`, de polyfills ni de bundle navigateur. La sortie reste des modules ESM par fichier,
  car GNOME Shell charge les extensions module par module et extensions.gnome.org refuse le code minifié.
- L'entrée de plateforme (`src/extension.ts` avec `enable()`/`disable()`, ou `src/main.ts` avec
  `Adw.Application`) reste spécifique à la cible, comme `main.ts` + `platformBrowser` dans Angular.
- La syntaxe GTPL est proche d'Angular (`{{ }}`, `[prop]`, `(event)`, `@if`, `@for`, `@switch`, `@let`)
  mais les éléments sont des widgets natifs (`StLabel`, `GtkBox`), pas des balises HTML.

## 2. Plan

### Phase 1 (cette PR) : build AOT et structure Angular

1. Transformer AOT dans `compileTypeScriptProject` : lit `template` / `templateUrl`, valide le template
   contre tous les composants du projet, émet la fonction de rendu dans la classe.
2. `imports` sur `@Component` et portée des enfants construite par le runtime.
3. `bootstrapApplication()` dans le runtime.
4. `gef build` devient un builder intégré piloté par `gef.json`.
5. `gef new` / `gef generate component` produisent des projets sans module généré importé.
6. `ngOnInit` / `ngOnDestroy` acceptés.

### Phase 2 : finitions du builder

- `styleUrl` / `styles` compilés et appliqués par composant (encapsulation), comme Angular.
- `gef build --watch` intégré (remplace `dev:watch`), configurations `development` / `production`.
- Type-check des expressions de template pendant le build (équivalent `strictTemplates`).
- Composants UI fournis (`gnome-extension-framework/ui`) compilés par AOT au lieu de rendus écrits à la main.

### Phase 3 : DI et routeur

- Routes avec `component` / `loadComponent` et `provideRouter(routes)`.
- Option d'émission des métadonnées de constructeur pour l'injection par type, sans `deps`.
