# GEF UI — guide complet

Ce guide décrit la bibliothèque UI livrée avec GEF, ses composants natifs, leur utilisation depuis GTPL et les différences entre GNOME Shell (St) et GTK4.

> **État du projet :** GEF est en alpha. Les composants présentés ici sont ceux effectivement exportés par `gnome-extension-framework/ui`. Les exemples GTPL utilisent les conteneurs natifs exposés par le renderer. Les composants `Gef*` sont des composants réutilisables à enregistrer dans le `ComponentRegistry` de la plateforme.

## Démonstrations natives

Le [GEF Kitchen Sink](../packages/examples/kitchen-sink/README.md) est la galerie de référence : une application GTK4 qui monte dix écrans GTPL, avec les composants publics, les conteneurs Flex/Grid et cinq exemples d'applications : tâches, notes, calculatrice, éditeur de texte et recettes. Lancez-la avec `npm run kitchen-sink` dans le runtime desktop Node-GTK. Les extensions GNOME Shell utilisent le runtime GJS séparé.

Le [GTK UI Showcase](../packages/examples/ui-showcase/README.md) reste un exemple minimal. La galerie SVG ci-dessous est une planche illustrative, pas une capture d'écran d'exécution.

## Aperçu visuel

![Galerie illustrative des composants GEF](assets/ui-components-gallery.svg)

Cette galerie est une **planche illustrative** dessinée pour la documentation. Elle n'est pas une capture d'écran prise dans GNOME Shell ou GTK. Les composants sont rendus par des widgets natifs différents selon la plateforme ; les captures d'exécution réelles doivent être prises dans l'environnement cible.

## Sommaire

- [Installation et imports](#installation-et-imports)
- [Enregistrer les composants](#enregistrer-les-composants)
- [Catalogue](#catalogue)
- [Exemples GTPL](#exemples-gtpl)
- [Conteneurs et mise en page](#conteneurs-et-mise-en-page)
- [Réactivité et événements](#réactivité-et-événements)
- [Compatibilité des plateformes](#compatibilité-des-plateformes)
- [Bonnes pratiques](#bonnes-pratiques)
- [Limites connues](#limites-connues)

## Installation et imports

Dans une extension GEF, importer les composants depuis l'entrée UI :

```ts
import {
  GefButton,
  GefAvatar,
  GefCard,
  GefBadge,
  GefAlert,
  GefSpinner,
  GefListItem,
  GefTabs,
  GefDialog,
  GefHeading,
  GefSeparator,
  GefLabel,
  GefIcon,
  GefInput,
  GefCheckbox,
  GefSwitch,
  GefProgressBar,
  GefPasswordInput,
  GefSearchInput,
  GefSelect,
  GefSlider,
  GefTextArea,
  createStUiRegistry,
  createGtkUiRegistry,
} from 'gnome-extension-framework/ui';
```

Les classes `Gef*` décrivent l'API publique des composants. Elles ne créent pas seules un widget : le registre de plateforme fournit le rendu natif et relie les propriétés et événements.

## Enregistrer les composants

Pour GNOME Shell, créer un registre St :

```ts
import { createStUiRegistry } from 'gnome-extension-framework/ui';

const components = createStUiRegistry();
// Fournir ce registre au runtime GTPL de l'extension.
```

`GefSelect` requiert aussi que le host St reçoive le namespace `PopupMenu` de
GNOME Shell dans `createStRenderHost(St, { popupMenu })`. Le squelette généré par
`gef new` fournit cette dépendance automatiquement.

Pour une application GTK4 / libadwaita :

```ts
import { createGtkUiRegistry } from 'gnome-extension-framework/ui';

const components = createGtkUiRegistry();
// Fournir ce registre au runtime GTPL de l'application.
```

N'enregistrez que le registre correspondant à la plateforme courante. Le framework conserve ainsi une API de composants commune sans prétendre que les widgets GTK et St sont identiques.

## Catalogue

### GefButton

Bouton d'action natif.

| Propriété | Type | Défaut | Description |
| --- | --- | --- | --- |
| `label` | `string` | `''` | Texte affiché |
| `disabled` | `boolean` | `false` | Désactive l'action |

| Événement | Valeur émise |
| --- | --- |
| `clicked` | `void` |

```html
<GefButton label="Enregistrer" (clicked)="save()" />
<GefButton label="Supprimer" disabled="true" />
```

Rendu : `Gtk.Button` sous GTK4 ; `St.Button` sous GNOME Shell.

### GefLabel

Texte non éditable.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `text` | `string` | `''` |

```html
<GefLabel text="Préférences" />
```

Rendu : `Gtk.Label` ou `St.Label`.

### GefIcon

Icône du thème courant.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `iconName` | `string` | `''` |

```html
<GefIcon iconName="document-save-symbolic" />
```

Rendu : `Gtk.Image` ou `St.Icon`. Utilisez de préférence les noms d'icônes symboliques disponibles dans le thème GNOME actif.

### GefAvatar

Icône d'avatar compacte, avec une icône de compte par défaut.

| Propriété | Type | Défaut | Description |
| --- | --- | --- | --- |
| `iconName` | `string` | `'avatar-default-symbolic'` | Nom d'icône symbolique |
| `size` | `number` | `32` | Taille en pixels, entier positif |

```html
<GefAvatar iconName="user-home-symbolic" size="48" />
```

Rendu : `Gtk.Image` avec `pixel-size` ou `St.Icon` avec `icon-size`.

### GefHeading

Titre avec niveau typographique.

| Propriété | Type | Défaut | Description |
| --- | --- | --- | --- |
| `text` | `string` | `''` | Texte du titre |
| `level` | `number` | `2` | Niveau entier de 1 à 6 |

```html
<GefHeading text="Préférences" level="1" />
```

Rendu : `Gtk.Label` avec les classes typographiques GTK ou `St.Label` avec les classes de titre GNOME Shell.

### GefSeparator

Séparateur horizontal natif.

```html
<GefSeparator />
```

Rendu : `Gtk.Separator` ou un `St.Widget` utilisant le style de séparateur du Shell.

### GefCard

Panneau structuré avec titre et sous-titre.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `title` | `string` | `''` |
| `subtitle` | `string` | `''` |

```html
<GefCard title="Stockage" subtitle="3 disques montés" />
```

### GefBadge

Etiquette courte avec une tonalité visuelle.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `text` | `string` | `''` |
| `tone` | `'neutral' \| 'success' \| 'warning' \| 'error' \| 'info'` | `'neutral'` |

```html
<GefBadge text="Connecté" tone="success" />
```

### GefAlert

Alerte avec titre et message.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `title` | `string` | `''` |
| `message` | `string` | `''` |
| `tone` | `'success' \| 'warning' \| 'error' \| 'info'` | `'info'` |

```html
<GefAlert title="Erreur" message="La sauvegarde a échoué" tone="error" />
```

### GefSpinner

Indicateur d'activité.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `active` | `boolean` | `true` |
| `size` | `number` | `32` |

```html
<GefSpinner active="true" size="24" />
```

### GefListItem

Entrée de liste avec titre, sous-titre et état sélectionné.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `title` | `string` | `''` |
| `subtitle` | `string` | `''` |
| `iconName` | `string` | `''` |
| `selected` | `boolean` | `false` |

| Événement | Valeur émise |
| --- | --- |
| `clicked` | `void` |
| `selectedChange` | `boolean` |

### GefTabs

Navigation par onglets identifiée par des libellés.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `labels` | `string[]` | `[]` |
| `selectedIndex` | `number` | `0` |

| Événement | Valeur émise |
| --- | --- |
| `selectedIndexChange` | `number` |

### GefDialog

Panneau de dialogue intégré à la vue (non modal), affiché quand `open` vaut `true`, avec un titre, un message et les boutons « Cancel » et « OK ».

| Propriété | Type | Défaut |
| --- | --- | --- |
| `title` | `string` | `''` |
| `message` | `string` | `''` |
| `open` | `boolean` | `false` |

| Événement | Valeur émise |
| --- | --- |
| `openChange` | `boolean` |
| `confirmed` | `void` |
| `cancelled` | `void` |

### GefInput

Champ de saisie texte.

| Propriété | Type | Défaut | Description |
| --- | --- | --- | --- |
| `value` | `string` | `''` | Valeur courante |
| `placeholder` | `string` | `''` | Indication affichée lorsque le champ est vide |
| `disabled` | `boolean` | `false` | Désactive la saisie et le focus |

| Événement | Valeur émise |
| --- | --- |
| `valueChange` | `string` |

```html
<GefInput placeholder="Nom de l'extension" value="Mon extension" (valueChange)="onNameChange($event)" />
<GefInput placeholder="Lecture seule" disabled="true" />
```

Rendu : `Gtk.Entry` ou `St.Entry`. La valeur, l'indication et l'état désactivé sont synchronisés avec le widget natif. L'événement `valueChange` transmet la nouvelle chaîne.

### GefCheckbox

Case à cocher.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `checked` | `boolean` | `false` |

| Événement | Valeur émise |
| --- | --- |
| `checkedChange` | `boolean` |

```html
<GefCheckbox checked="true" (checkedChange)="onEnabledChange($event)" />
```

Rendu : `Gtk.CheckButton` ou `St.CheckBox`.

### GefSwitch

Interrupteur marche/arrêt.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `active` | `boolean` | `false` |

| Événement | Valeur émise |
| --- | --- |
| `activeChange` | `boolean` |

```html
<GefSwitch active="true" (activeChange)="onNotificationsChange($event)" />
```

Rendu : `Gtk.Switch` ou `St.Switch`. La propriété publique reste `active` ; le renderer GNOME Shell la relie à l'état natif `state`.

### GefProgressBar

Indicateur de progression déterminé.

| Propriété | Type | Défaut | Description |
| --- | --- | --- | --- |
| `fraction` | `number` | `0` | Progression entre 0 et 1 |

```html
<GefProgressBar fraction="0.65" />
```

Rendu : `Gtk.ProgressBar` ou un indicateur textuel via `St.Label` sous GNOME
Shell 51, où `St.ProgressBar` n'est pas disponible. La fraction représente
65 % dans cet exemple.

### GefPasswordInput

Champ de saisie de mot de passe.

| Propriété | Type | Défaut | Description |
| --- | --- | --- | --- |
| `value` | `string` | `''` | Valeur courante |
| `showPeekIcon` | `boolean` | `true` | Affiche l'icône permettant de révéler temporairement le mot de passe |

| Événement | Valeur émise |
| --- | --- |
| `valueChange` | `string` |

```html
<GefPasswordInput showPeekIcon="true" (valueChange)="onPasswordChange($event)" />
```

Rendu : `Gtk.PasswordEntry` ou `St.PasswordEntry`.

### GefSearchInput

Champ de recherche avec indication facultative.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `value` | `string` | `''` |
| `placeholder` | `string` | `''` |

| Événement | Valeur émise |
| --- | --- |
| `valueChange` | `string` |

```html
<GefSearchInput placeholder="Rechercher…" (valueChange)="filterItems($event)" />
```

Rendu : `Gtk.SearchEntry` ou `St.Entry` avec `hint-text`. Le renderer GNOME Shell utilise une entrée St standard, pas un widget de recherche distinct.

### GefSelect

Sélection d'une valeur parmi une liste de chaînes.

| Propriété | Type | Défaut | Description |
| --- | --- | --- | --- |
| `options` | `string[]` | `[]` | Libellés proposés |
| `value` | `string` | `''` | Valeur sélectionnée |

| Événement | Valeur émise |
| --- | --- |
| `selectedChange` | `string` |

```html
<GefSelect options="['Clair', 'Sombre']" value="Sombre" (selectedChange)="setTheme($event)" />
```

Rendu : `Gtk.DropDown` ou un bouton St qui ouvre un `PopupMenu`. L'API actuelle
manipule des chaînes ; les objets d'options avec libellé et identifiant ne sont
pas encore pris en charge. Pour un host St créé manuellement, injecter le
namespace `PopupMenu` de GNOME Shell dans `createStRenderHost`.

### GefSlider

Curseur numérique normalisé.

| Propriété | Type | Défaut | Description |
| --- | --- | --- | --- |
| `value` | `number` | `0` | Valeur bornée entre 0 et 1 |

| Événement | Valeur émise |
| --- | --- |
| `valueChange` | `number` |

```html
<GefSlider value="0.5" (valueChange)="setLevel($event)" />
```

Rendu : `Gtk.Scale` ou `St.Slider`. Les valeurs inférieures à 0 ou supérieures à 1 sont bornées ; les valeurs non finies sont refusées.

### GefTextArea

Champ de saisie multiligne.

| Propriété | Type | Défaut |
| --- | --- | --- |
| `value` | `string` | `''` |

| Événement | Valeur émise |
| --- | --- |
| `valueChange` | `string` |

```html
<GefTextArea (valueChange)="onDescriptionChange($event)" />
```

Rendu : `Gtk.TextView` dans un `Gtk.ScrolledWindow` ou `St.TextArea`.

## Exemples GTPL

### Formulaire de préférences

```html
<Flex direction="column" gap="12">
  <GefLabel text="Préférences" />
  <GefInput value="Mon extension" (valueChange)="onNameChange($event)" />
  <GefCheckbox checked="true" (checkedChange)="onTelemetryChange($event)" />
  <Flex direction="row" gap="8">
    <GefButton label="Annuler" (clicked)="cancel()" />
    <GefButton label="Enregistrer" (clicked)="save()" />
  </Flex>
</Flex>
```

### Paramètres avec interrupteur et progression

```html
<Flex direction="column" gap="8">
  <GefLabel text="Notifications" />
  <GefSwitch active="true" (activeChange)="setNotifications($event)" />
  <GefLabel text="Téléchargement" />
  <GefProgressBar fraction="0.4" />
</Flex>
```

### Barre d'en-tête et navigation latérale

```html
<Flex direction="column" gap="0">
  <HeaderBar>
    <GefLabel text="Mon extension" />
    <GefButton label="Paramètres" (clicked)="openSettings()" />
  </HeaderBar>
  <Flex direction="row" gap="12">
    <Sidebar>
      <GefButton label="Accueil" (clicked)="showHome()" />
      <GefButton label="Préférences" (clicked)="showPreferences()" />
    </Sidebar>
    <Flex direction="column" gap="8">
      <GefLabel text="Bienvenue" />
      <GefLabel text="Contenu de la page" />
    </Flex>
  </Flex>
</Flex>
```

Les attributs d'événement GTPL suivent la syntaxe `(event)="method($event)"`. Les noms de méthodes et variables de ces exemples sont à définir dans le contexte de votre composant ou de votre vue.

## Conteneurs et mise en page

Les conteneurs sont des éléments GTPL natifs ; ils ne font pas partie des classes `Gef*` :

| Élément | Usage | GTK4 | GNOME Shell |
| --- | --- | --- | --- |
| `Flex` | Empiler des enfants en ligne ou colonne | `Gtk.Box` | `St.BoxLayout` |
| `Grid` | Disposer des enfants en colonnes | `Gtk.Grid` | Lignes imbriquées de `St.BoxLayout` |
| `HeaderBar` | Barre d'en-tête | `Adw.HeaderBar`, `Gtk.HeaderBar` ou fallback | `St.BoxLayout` horizontal |
| `Sidebar` | Navigation verticale | `Gtk.Box` vertical | `St.BoxLayout` vertical |

### Flex

```html
<Flex direction="column" gap="12">
  <GefLabel text="Compte" />
  <GefInput value="utilisateur" />
  <Flex direction="row" gap="8" homogeneous="true">
    <GefButton label="Retour" />
    <GefButton label="Continuer" />
  </Flex>
</Flex>
```

Attributs GTPL disponibles :

- `direction="row|column"` : orientation.
- `gap="8"` : espacement en pixels, valeur numérique non négative.
- `homogeneous="true|false"` : partage homogène de l'espace entre les enfants.
- `align="fill|start|center|end"` : alignement du conteneur dans son parent.
- `expand="true|false"` sur un enfant : demande d'expansion sur les deux axes.

### Grid

```html
<Grid columns="2" gap="12">
  <GefButton label="Général" />
  <GefButton label="Apparence" />
  <GefButton label="Réseau" />
  <GefButton label="À propos" />
</Grid>
```

`columns` doit être un entier positif. `gap` applique l'espacement horizontal et vertical. Le renderer GNOME Shell construit des lignes de boîtes car St 51 ne fournit pas de widget Grid natif.

Pour les calculs responsive indépendants du renderer, consulter le [guide Flex, Grid et responsive](ui-layout.md). Les breakpoints et moteurs de calcul TypeScript ne signifient pas que les widgets GTPL se réorganisent automatiquement au redimensionnement.

## Réactivité et événements

Les registres relient les propriétés publiques aux propriétés natives via des bindings. Les modifications venant du widget remontent via les événements `*Change` correspondants. Les abonnements sont détenus par le cycle de vie du composant et doivent être détruits avec la vue.

Exemple de liaison d'événement :

```html
<GefInput (valueChange)="updateSearch($event)" />
<GefSwitch (activeChange)="toggleFeature($event)" />
<GefButton (clicked)="apply()" />
```

Pour les syntaxes de binding, expressions, conditions et boucles, consulter le [guide GTPL](gtpl-language.md).

## Compatibilité des plateformes

| Composant | GTK4 | GNOME Shell 51 |
| --- | --- | --- |
| Bouton | Gtk.Button | St.Button |
| Label | Gtk.Label | St.Label |
| Icône | Gtk.Image | St.Icon |
| Saisie | Gtk.Entry | St.Entry |
| Mot de passe | Gtk.PasswordEntry | St.PasswordEntry |
| Recherche | Gtk.SearchEntry | St.Entry |
| Sélection | Gtk.DropDown | St.Select |
| Curseur | Gtk.Scale | St.Slider |
| Texte multiligne | Gtk.TextView dans Gtk.ScrolledWindow | St.TextArea |
| Case à cocher | Gtk.CheckButton | St.CheckBox |
| Interrupteur | Gtk.Switch | St.Switch |
| Progression | Gtk.ProgressBar | St.Label avec indicateur textuel |

Les apparences, tailles, animations, thèmes et détails d'accessibilité restent ceux du toolkit natif. Le framework uniformise les propriétés et événements documentés, pas le pixel-perfect entre GTK et St.

## Bonnes pratiques

1. Utiliser les noms d'icônes symboliques du thème GNOME.
2. Préférer `GefSwitch` pour une préférence binaire activable et `GefCheckbox` pour une option indépendante.
3. Garder les labels explicites et les actions nommées par leur intention.
4. Utiliser `fraction` entre 0 et 1 pour la progression.
5. Laisser les widgets natifs gérer les états clavier, focus et thème lorsque possible.
6. Détruire les vues et registres au bon moment du cycle de vie.
7. Vérifier les vues dans les deux environnements : GTK4/libadwaita et GNOME Shell 51.

## Limites connues

- La bibliothèque UI comprend actuellement douze composants `Gef*` : Button, Label, Icon, Input, PasswordInput, SearchInput, TextArea, Select, Slider, Checkbox, Switch et ProgressBar.
- Les conteneurs Flex/Grid sont des éléments GTPL natifs, pas des composants de la bibliothèque `Gef*`.
- `Flex` accepte `justify` sur une ligne et `wrap="true"` pour passer automatiquement sur plusieurs lignes ou colonnes. En mode `wrap`, seul `justify="start"` est disponible. Sur une seule ligne ou colonne, les enfants peuvent partager le surplus via un [poids `grow`](ui-layout.md#weighted-flex). Voir le [guide des layouts](ui-layout.md#wrapping-flex).
- Les breakpoints et calculs responsive sont disponibles dans l'API de layout, mais la reconfiguration native automatique à chaque changement de taille n'est pas fournie par ces exemples.
- Les visuels de cette page sont des illustrations de documentation et non des captures prises sur un bureau GNOME réel.

