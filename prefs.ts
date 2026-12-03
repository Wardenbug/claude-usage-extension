import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import { ExtensionPreferences, gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class ClaudeUsagePreferences extends ExtensionPreferences {
  fillPreferencesWindow(window: Adw.PreferencesWindow): Promise<void> {
    const settings = this.getSettings();

    const page = new Adw.PreferencesPage({
      title: _('General'),
      iconName: 'preferences-system-symbolic',
    });

    const group = new Adw.PreferencesGroup({ title: _('Sync') });
    page.add(group);

    const interval = new Adw.SpinRow({
      title: _('Refresh interval'),
      subtitle: _('Minutes between usage updates'),
      adjustment: new Gtk.Adjustment({ lower: 1, upper: 1440, stepIncrement: 1 }),
    });
    group.add(interval);
    settings.bind('refresh-interval', interval, 'value', Gio.SettingsBindFlags.DEFAULT);

    window.add(page);
    return Promise.resolve();
  }
}
