import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import {
  ResourceScope,
  bindGSettingsBoolean,
  createStRenderHost,
  mountGtplTemplate,
  type StClutterNamespace,
  type StNamespace,
} from '../../runtime/src/index.js';
import renderTemplate from './template.js';

export default class GefHelloWorldExtension extends Extension {
  private scope: ResourceScope | undefined;

  override enable(): void {
    if (this.scope) return;

    const scope = new ResourceScope();
    this.scope = scope;

    try {
      const settingsScope = new ResourceScope();
      scope.add(() => settingsScope.dispose());
      const enabled = bindGSettingsBoolean(this.getSettings(), 'enabled', settingsScope);
      const host = createStRenderHost(St as StNamespace, { clutter: Clutter as StClutterNamespace });
      const view = mountGtplTemplate({ enabled }, renderTemplate, host);
      scope.add(() => view.dispose());

      const indicator = new PanelMenu.Button(0, 'gef-hello-world');
      scope.add(() => indicator.destroy());
      indicator.add_child(view.node);
      Main.panel.addToStatusArea('gef-hello-world', indicator);
    } catch (error) {
      scope.dispose();
      this.scope = undefined;
      throw error;
    }
  }

  override disable(): void {
    const scope = this.scope;
    this.scope = undefined;
    scope?.dispose();
  }
}
