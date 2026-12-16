import { ComponentRegistry } from '../../../runtime/src/components/component-registry.js';
import type { GtplRenderRuntime } from '../../../runtime/src/rendering/gtpl-runtime.js';
import type { GtkActor } from '../../../runtime/src/renderers/gtk/gtk-render-host.js';
import { GefCheckbox } from '../components/checkbox/checkbox.component.js';
import { GefSwitch } from '../components/switch/switch.component.js';
import { GefAvatar } from '../components/avatar/avatar.component.js';
import { GefButton } from '../components/button/button.component.js';
import { GefHeading } from '../components/heading/heading.component.js';
import { GefIcon } from '../components/icon/icon.component.js';
import { GefInput } from '../components/input/input.component.js';
import { GefLabel } from '../components/label/label.component.js';
import { GefProgressBar } from '../components/progress-bar/progress-bar.component.js';
import { GefSelect } from '../components/select/select.component.js';
import { GefSeparator } from '../components/separator/separator.component.js';
import { GefTextArea } from '../components/textarea/textarea.component.js';
import { GefPasswordInput } from '../components/password-input/password-input.component.js';
import { GefSearchInput } from '../components/search-input/search-input.component.js';
import { GefSlider } from '../components/slider/slider.component.js';
import { GefCard } from '../components/card/card.component.js';
import { GefBadge } from '../components/badge/badge.component.js';
import { GefAlert } from '../components/alert/alert.component.js';
import { GefSpinner } from '../components/spinner/spinner.component.js';
import { GefListItem } from '../components/list-item/list-item.component.js';
import { GefTabs } from '../components/tabs/tabs.component.js';
import { GefDialog } from '../components/dialog/dialog.component.js';

export function createGtkUiRegistry(): ComponentRegistry<GtkActor> {
  const registry = new ComponentRegistry<GtkActor>();
  registry.registerType(GefCard,
    (card: GefCard, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkFrame',
      {
        class: 'gef-card',
        label: runtime.bind(() => [card.title, card.subtitle].filter(Boolean).join(' - ')),
      },
      undefined,
    ),
  );
  registry.registerType(GefBadge,
    (badge: GefBadge, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkLabel',
      {
        label: runtime.bind(() => badge.text),
        class: runtime.bind(() => `gef-badge gef-badge-${badge.tone}`),
      },
      undefined,
    ),
  );
  registry.registerType(GefAlert,
    (alert: GefAlert, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkBox',
      {
        orientation: 'vertical',
        spacing: 4,
        class: runtime.bind(() => `gef-alert gef-alert-${alert.tone}`),
        label: runtime.bind(() => [alert.title, alert.message].filter(Boolean).join(': ')),
      },
      undefined,
    ),
  );
  registry.registerType(GefSpinner,
    (spinner: GefSpinner, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkSpinner',
      {
        spinning: runtime.bind(() => spinner.active),
        visible: runtime.bind(() => spinner.active),
        'width-request': runtime.bind(() => spinner.size),
        'height-request': runtime.bind(() => spinner.size),
      },
      undefined,
    ),
  );
  registry.registerType(GefListItem,
    (item: GefListItem, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkListBoxRow',
      {
        selected: runtime.bind(() => item.selected),
        label: runtime.bind(() => [item.title, item.subtitle].filter(Boolean).join(' - ')),
        selectedChange: (value: boolean) => {
          item.selected = value;
          item.selectedChange.emit(value);
        },
        activated: () => item.clicked.emit(undefined),
      },
      undefined,
    ),
  );
  // GTK has no single widget for a label-only tab strip, so GefTabs is a linked
  // row of buttons and GefDialog an inline panel; both use widgets the host maps.
  registry.registerType(GefTabs,
    (tabs: GefTabs, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkBox',
      { class: 'linked gef-tabs' },
      runtime.for(
        runtime.bind(() => tabs.labels),
        (label: string, index: number) => runtime.element(
          'GtkButton',
          {
            class: runtime.bind(() => tabs.selectedIndex === index ? 'gef-tab suggested-action' : 'gef-tab'),
            clicked: () => {
              if (tabs.selectedIndex === index) return;
              tabs.selectedIndex = index;
              tabs.selectedIndexChange.emit(index);
            },
          },
          runtime.text(label),
        ),
        (label: string, index: number) => `${index}:${label}`,
        () => runtime.fragment([]),
      ),
    ),
  );
  registry.registerType(GefDialog,
    (dialog: GefDialog, runtime: GtplRenderRuntime<GtkActor>) => {
      const close = (result: 'confirmed' | 'cancelled') => {
        dialog.open = false;
        dialog.openChange.emit(false);
        dialog[result].emit(undefined);
      };
      return runtime.element(
        'GtkBox',
        { class: 'gef-dialog', orientation: 'vertical', spacing: 12, visible: runtime.bind(() => dialog.open) },
        runtime.fragment([
          runtime.element('GtkLabel', { class: 'heading', label: runtime.bind(() => dialog.title) }, undefined),
          runtime.element('GtkLabel', { wrap: true, label: runtime.bind(() => dialog.message) }, undefined),
          runtime.element(
            'GtkBox',
            { spacing: 6 },
            runtime.fragment([
              runtime.element('GtkButton', { clicked: () => close('cancelled') }, runtime.text('Cancel')),
              runtime.element('GtkButton', { class: 'suggested-action', clicked: () => close('confirmed') }, runtime.text('OK')),
            ]),
          ),
        ]),
      );
    },
  );
  registry.registerType(GefAvatar,
    (avatar: GefAvatar, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkImage',
      {
        'icon-name': runtime.bind(() => avatar.iconName),
        'pixel-size': runtime.bind(() => avatar.size),
      },
      undefined,
    ),
  );
  registry.registerType(GefButton,
    (button: GefButton, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkButton',
      {
        sensitive: runtime.bind(() => !button.disabled),
        clicked: () => button.clicked.emit(undefined),
      },
      runtime.text(runtime.bind(() => button.label)),
    ),
  );
  registry.registerType(GefLabel,
    (label: GefLabel, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkLabel',
      { label: runtime.bind(() => label.text) },
      undefined,
    ),
  );
  registry.registerType(GefHeading,
    (heading: GefHeading, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkLabel',
      {
        label: runtime.bind(() => heading.text),
        class: runtime.bind(() => ['title-1', 'title-2', 'title-3', 'title-4', 'heading', 'body'][heading.level - 1]!),
      },
      undefined,
    ),
  );
  registry.registerType(GefIcon,
    (icon: GefIcon, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkImage',
      { 'icon-name': runtime.bind(() => icon.iconName) },
      undefined,
    ),
  );
  registry.registerType(GefInput,
    (input: GefInput, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkEntry',
      {
        'placeholder-text': runtime.bind(() => input.placeholder),
        sensitive: runtime.bind(() => !input.disabled),
        text: runtime.bind(() => input.value),
        textChange: (value: string) => {
          input.value = value;
          input.valueChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefSlider,
    (slider: GefSlider, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkScale',
      {
        value: runtime.bind(() => slider.value),
        valueChange: (value: number) => {
          slider.value = value;
          slider.valueChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefSearchInput,
    (input: GefSearchInput, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkSearchEntry',
      {
        'placeholder-text': runtime.bind(() => input.placeholder),
        text: runtime.bind(() => input.value),
        textChange: (value: string) => {
          input.value = value;
          input.valueChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefPasswordInput,
    (input: GefPasswordInput, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkPasswordEntry',
      {
        'show-peek-icon': runtime.bind(() => input.showPeekIcon),
        text: runtime.bind(() => input.value),
        textChange: (value: string) => {
          input.value = value;
          input.valueChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefTextArea,
    (area: GefTextArea, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkScrolledWindow',
      { hexpand: true, vexpand: true },
      runtime.element(
        'GtkTextView',
        {
          'wrap-mode': 3,
          text: runtime.bind(() => area.value),
          textChange: (value: string) => {
            area.value = value;
            area.valueChange.emit(value);
          },
        },
        undefined,
      ),
    ),
  );
  registry.registerType(GefProgressBar,
    (progress: GefProgressBar, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkProgressBar',
      { fraction: runtime.bind(() => progress.fraction) },
      undefined,
    ),
  );
  registry.registerType(GefCheckbox,
    (checkbox: GefCheckbox, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkCheckButton',
      {
        active: runtime.bind(() => checkbox.checked),
        activeChange: (value: boolean) => {
          checkbox.checked = value;
          checkbox.checkedChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefSelect,
    (select: GefSelect, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkDropDown',
      {
        options: runtime.bind(() => select.options),
        value: runtime.bind(() => select.value),
        valueChange: (value: string) => {
          select.value = value;
          select.selectedChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefSwitch,
    (toggle: GefSwitch, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkSwitch',
      {
        active: runtime.bind(() => toggle.active),
        activeChange: (value: boolean) => {
          toggle.active = value;
          toggle.activeChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefSeparator,
    (_separator: GefSeparator, runtime: GtplRenderRuntime<GtkActor>) => runtime.element(
      'GtkSeparator',
      { orientation: 'horizontal' },
      undefined,
    ),
  );
  return registry;
}
