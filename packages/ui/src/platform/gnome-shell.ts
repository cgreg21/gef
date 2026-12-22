import { ComponentRegistry } from '../../../runtime/src/components/component-registry.js';
import type { GtplRenderRuntime } from '../../../runtime/src/rendering/gtpl-runtime.js';
import type { StActor } from '../../../runtime/src/renderers/gnome-shell/st-render-host.js';
import { GefCheckbox } from '../components/checkbox/checkbox.component.js';
import { GefProgressRing, renderProgressRing } from '../shell/progress-ring.js';
import { GefScrollingLabel, renderScrollingLabel } from '../shell/scrolling-label.js';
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

function progressText(fraction: number): string {
  const value = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  const filled = Math.round(value * 10);
  return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}`;
}

export function createStUiRegistry(): ComponentRegistry<StActor> {
  const registry = new ComponentRegistry<StActor>();
  registry.registerType(GefCard,
    (card: GefCard, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StBoxLayout',
      {
        class: 'gef-card',
        vertical: true,
        text: runtime.bind(() => [card.title, card.subtitle].filter(Boolean).join(' - ')),
      },
      undefined,
    ),
  );
  registry.registerType(GefProgressRing, renderProgressRing);
  registry.registerType(GefScrollingLabel, renderScrollingLabel);
  registry.registerType(GefBadge,
    (badge: GefBadge, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StLabel',
      {
        text: runtime.bind(() => badge.text),
        class: runtime.bind(() => `gef-badge gef-badge-${badge.tone}`),
      },
      undefined,
    ),
  );
  registry.registerType(GefAlert,
    (alert: GefAlert, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StBoxLayout',
      {
        class: runtime.bind(() => `gef-alert gef-alert-${alert.tone}`),
        vertical: true,
        text: runtime.bind(() => [alert.title, alert.message].filter(Boolean).join(': ')),
      },
      undefined,
    ),
  );
  registry.registerType(GefSpinner,
    (spinner: GefSpinner, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StSpinner',
      {
        active: runtime.bind(() => spinner.active),
        visible: runtime.bind(() => spinner.active),
        'icon-size': runtime.bind(() => spinner.size),
      },
      undefined,
    ),
  );
  registry.registerType(GefListItem,
    (item: GefListItem, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StButton',
      {
        label: runtime.bind(() => [item.title, item.subtitle].filter(Boolean).join(' - ')),
        checked: runtime.bind(() => item.selected),
        checkedChange: (value: boolean) => {
          item.selected = value;
          item.selectedChange.emit(value);
        },
        clicked: () => item.clicked.emit(undefined),
      },
      undefined,
    ),
  );
  // St has no tab or dialog widget: GefTabs is a row of toggle buttons and
  // GefDialog an inline panel, both built from widgets the St host maps.
  registry.registerType(GefTabs,
    (tabs: GefTabs, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StBoxLayout',
      { class: 'gef-tabs' },
      runtime.for(
        runtime.bind(() => tabs.labels),
        (label: string, index: number) => runtime.element(
          'StButton',
          {
            class: 'button gef-tab',
            label,
            checked: runtime.bind(() => tabs.selectedIndex === index),
            clicked: () => {
              if (tabs.selectedIndex === index) return;
              tabs.selectedIndex = index;
              tabs.selectedIndexChange.emit(index);
            },
          },
          undefined,
        ),
        (label: string, index: number) => `${index}:${label}`,
        () => runtime.fragment([]),
      ),
    ),
  );
  registry.registerType(GefDialog,
    (dialog: GefDialog, runtime: GtplRenderRuntime<StActor>) => {
      const close = (result: 'confirmed' | 'cancelled') => {
        dialog.open = false;
        dialog.openChange.emit(false);
        dialog[result].emit(undefined);
      };
      return runtime.element(
        'StBoxLayout',
        { class: 'gef-dialog', vertical: true, visible: runtime.bind(() => dialog.open) },
        runtime.fragment([
          runtime.element('StLabel', { class: 'gef-dialog-title', text: runtime.bind(() => dialog.title) }, undefined),
          runtime.element('StLabel', { class: 'gef-dialog-message', text: runtime.bind(() => dialog.message) }, undefined),
          runtime.element(
            'StBoxLayout',
            { class: 'gef-dialog-actions' },
            runtime.fragment([
              runtime.element('StButton', { class: 'button', label: 'Cancel', clicked: () => close('cancelled') }, undefined),
              runtime.element('StButton', { class: 'button default', label: 'OK', clicked: () => close('confirmed') }, undefined),
            ]),
          ),
        ]),
      );
    },
  );
  registry.registerType(GefAvatar,
    (avatar: GefAvatar, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StIcon',
      {
        'icon-name': runtime.bind(() => avatar.iconName),
        'icon-size': runtime.bind(() => avatar.size),
      },
      undefined,
    ),
  );
  registry.registerType(GefButton,
    (button: GefButton, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StButton',
      {
        class: runtime.bind(() => button.styleClass),
        accessibleName: runtime.bind(() => button.accessibleName || button.label),
        // St.Button has no `disabled` property: a disabled button is not reactive and takes no focus.
        reactive: runtime.bind(() => !button.disabled),
        canFocus: runtime.bind(() => !button.disabled),
        trackHover: true,
        visible: runtime.bind(() => button.visible),
        opacity: runtime.bind(() => button.opacity),
        width: runtime.bind(() => button.width),
        height: runtime.bind(() => button.height),
        yAlign: runtime.bind(() => button.yAlign),
        clicked: () => button.clicked.emit(undefined),
      },
      // A button with a label shows the text; otherwise its icon.
      button.label
        ? runtime.text(runtime.bind(() => button.label))
        : runtime.element('StIcon', {
          'icon-name': runtime.bind(() => button.iconName),
          gicon: runtime.bind(() => button.gicon ?? null),
          'fallback-icon-name': runtime.bind(() => button.fallbackIconName),
          'icon-size': runtime.bind(() => button.iconSize),
          class: runtime.bind(() => button.iconStyleClass),
          style: '-st-icon-style: regular;',
        }, undefined),
    ),
  );
  registry.registerType(GefLabel,
    (label: GefLabel, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StLabel',
      {
        text: runtime.bind(() => label.text),
        class: runtime.bind(() => label.styleClass),
        style: runtime.bind(() => label.cssStyle),
        xExpand: runtime.bind(() => label.expand),
        xAlign: runtime.bind(() => label.xAlign),
        yAlign: runtime.bind(() => label.yAlign),
      },
      undefined,
    ),
  );
  registry.registerType(GefHeading,
    (heading: GefHeading, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StLabel',
      {
        text: runtime.bind(() => heading.text),
        class: runtime.bind(() => heading.level === 1 ? 'title' : heading.level <= 4 ? 'heading' : 'caption'),
      },
      undefined,
    ),
  );
  registry.registerType(GefIcon,
    (icon: GefIcon, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StIcon',
      {
        'icon-name': runtime.bind(() => icon.iconName),
        'icon-size': runtime.bind(() => icon.size),
        class: runtime.bind(() => icon.styleClass),
        style: runtime.bind(() => icon.cssStyle),
        gicon: runtime.bind(() => icon.gicon ?? null),
        'fallback-icon-name': runtime.bind(() => icon.fallbackIconName),
      },
      undefined,
    ),
  );
  registry.registerType(GefInput,
    (input: GefInput, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StEntry',
      {
        'hint-text': runtime.bind(() => input.placeholder),
        reactive: runtime.bind(() => !input.disabled),
        can_focus: runtime.bind(() => !input.disabled),
        class: runtime.bind(() => input.styleClass),
        style: runtime.bind(() => input.cssStyle),
        text: runtime.bind(() => input.value),
        textChange: (value: string) => {
          input.value = value;
          input.valueChange.emit(value);
        },
        // Enter is handled by the entry's text, which emits its own activate signal.
        ref: runtime.bind(() => (entry: { clutter_text: { connect(signal: string, callback: () => void): unknown } }) => {
          entry.clutter_text.connect('activate', () => input.activated.emit(input.value));
        }),
      },
      undefined,
    ),
  );
  registry.registerType(GefSlider,
    (slider: GefSlider, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StSlider',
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
    (input: GefSearchInput, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StEntry',
      {
        'hint-text': runtime.bind(() => input.placeholder),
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
    (input: GefPasswordInput, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StPasswordEntry',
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
    (area: GefTextArea, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StTextArea',
      {
        class: runtime.bind(() => area.styleClass),
        style: runtime.bind(() => area.cssStyle),
        text: runtime.bind(() => area.value),
        textChange: (value: string) => {
          area.value = value;
          area.valueChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefProgressBar,
    (progress: GefProgressBar, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StLabel',
      { text: runtime.bind(() => progressText(progress.fraction)) },
      undefined,
    ),
  );
  registry.registerType(GefCheckbox,
    (checkbox: GefCheckbox, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StCheckBox',
      {
        checked: runtime.bind(() => checkbox.checked),
        checkedChange: (value: boolean) => {
          checkbox.checked = value;
          checkbox.checkedChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefSelect,
    (select: GefSelect, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StSelect',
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
    (toggle: GefSwitch, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StSwitch',
      {
        state: runtime.bind(() => toggle.active),
        stateChange: (value: boolean) => {
          toggle.active = value;
          toggle.activeChange.emit(value);
        },
      },
      undefined,
    ),
  );
  registry.registerType(GefSeparator,
    (_separator: GefSeparator, runtime: GtplRenderRuntime<StActor>) => runtime.element(
      'StWidget',
      { class: 'popup-separator-menu-item' },
      undefined,
    ),
  );
  return registry;
}
