// Declarations of the GNOME Shell modules that gnome-shell-extension.ts imports (the Shell provides them at runtime).
declare module 'gi://St' { const St: any; export default St; }
declare module 'gi://Clutter' { const Clutter: any; export default Clutter; }
declare module 'resource:///org/gnome/shell/ui/popupMenu.js' { const PopupMenu: any; export = PopupMenu; }
declare module 'resource:///org/gnome/shell/ui/panelMenu.js' { const PanelMenu: any; export = PanelMenu; }
declare module 'resource:///org/gnome/shell/ui/main.js' { const Main: any; export = Main; }
declare module 'resource:///org/gnome/shell/extensions/extension.js' {
  export class Extension {
    readonly uuid: string;
    readonly metadata: any;
    enable(): void;
    disable(): void;
  }
}
