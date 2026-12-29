import { readCodex } from './codex.js';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import GObject from 'gi://GObject';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import Soup from 'gi://Soup';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Animation from 'resource:///org/gnome/shell/ui/animation.js';
import type { ClaudeToken, UsageLimit, UsageResponse } from './types.js';
import { formatReset, humanize } from './utils.js';

class UsageError extends Error {
  constructor(message: string, readonly hint: string) {
    super(message);
  }
}

const Indicator = GObject.registerClass(
  class Indicator extends PanelMenu.Button {
    static readonly API_URL = "https://api.anthropic.com/api/oauth/usage";

    private declare _session: Soup.Session;
    private declare _spinner: Animation.Spinner;
    private declare _loadingItem: PopupMenu.PopupBaseMenuItem;
    private declare _timerId: number;
    private declare _results: PopupMenu.PopupMenuSection;
    private declare _codexHeader: PopupMenu.PopupMenuItem;
    private declare _codex: PopupMenu.PopupMenuSection;
    private declare _codexRequest?: Gio.Cancellable;
    private declare _settings: Gio.Settings;
    private declare _claudeHeader: PopupMenu.PopupMenuItem;
    private declare _claudeRequest?: Gio.Cancellable;
    private declare _footerLabel: St.Label;
    private declare _refreshButton: St.Button;
    private declare _panelPercent: St.Label;

    _init() {
      super._init(0.0, "AI Usage Monitor");
      this._session = new Soup.Session();

      const menu = this.menu as PopupMenu.PopupMenu;

      const loadingItem = new PopupMenu.PopupBaseMenuItem({
        reactive: false,
        can_focus: false
      });
      this._spinner = new Animation.Spinner(16, {
        animate: true,
        hideOnStop: true
      });

      loadingItem.add_child(new St.Label({ text: 'Loading...', y_align: Clutter.ActorAlign.CENTER }));
      loadingItem.add_child(this._spinner);
      this._claudeHeader = new PopupMenu.PopupMenuItem('Claude Code', {
        reactive: false, can_focus: false, style_class: 'claude-usage-section-title',
      });
      menu.addMenuItem(this._claudeHeader);
      menu.addMenuItem(loadingItem);
      loadingItem.visible = false;
      this._loadingItem = loadingItem;

      this._results = new PopupMenu.PopupMenuSection();
      menu.addMenuItem(this._results);
      this._codexHeader = new PopupMenu.PopupMenuItem('Codex', {
        reactive: false, can_focus: false, style_class: 'claude-usage-section-title',
      });
      this._codexHeader.visible = false;
      menu.addMenuItem(this._codexHeader);
      this._codex = new PopupMenu.PopupMenuSection();
      menu.addMenuItem(this._codex);
      this._addFooter(menu);
      menu.connect('open-state-changed', (_, open) => {
        if (open) this._updateCodex().catch(console.error);
      });
    }

    start(settings: Gio.Settings, dir: Gio.File) {
      const panelBox = new St.BoxLayout({ style_class: 'panel-status-indicators-box' });
      panelBox.add_child(new St.Icon({
        gicon: Gio.FileIcon.new(dir.resolve_relative_path('icons/ai-symbolic.svg')),
        style_class: 'system-status-icon',
      }));
      this._panelPercent = new St.Label({ y_align: Clutter.ActorAlign.CENTER, visible: false });
      panelBox.add_child(this._panelPercent);
      this.add_child(panelBox);

      this._settings = settings;
      settings.connectObject(
        'changed::refresh-interval', () => this._startTimer(),
        'changed::claude-enabled', () => this._applyProviders('claude'),
        'changed::codex-enabled', () => this._applyProviders('codex'),
        this);
      this._applyProviders();
    }

    _applyProviders(changed?: 'claude' | 'codex') {
      const claude = this._settings.get_boolean('claude-enabled');
      const codex = this._settings.get_boolean('codex-enabled');
      this._refreshButton.visible = claude || codex;
      this._footerLabel.text = claude || codex ? 'Refresh' : 'Enable a provider in Preferences';

      if (changed !== 'codex') {
        this._claudeHeader.visible = claude;
        this._startTimer();
        if (claude) {
          this._update().catch(console.error);
        } else {
          this._claudeRequest?.cancel();
          this._claudeRequest = undefined;
          this._spinner.stop();
          this._loadingItem.visible = false;
          this._panelPercent.visible = false;
          this._results.removeAll();
        }
      }

      if (changed === 'claude') return;
      if (!codex) {
        this._codexRequest?.cancel();
        this._codexRequest = undefined;
        this._codexHeader.visible = false;
        this._codex.removeAll();
      } else if ((this.menu as PopupMenu.PopupMenu).isOpen) {
        this._updateCodex().catch(console.error);
      }
    }

    _startTimer() {
      if (this._timerId) GLib.Source.remove(this._timerId);
      this._timerId = 0;
      if (!this._settings.get_boolean('claude-enabled')) return;
      this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,
        this._settings.get_int('refresh-interval') * 60, () => {
          this._update().catch((err) => console.error(err));
          return GLib.SOURCE_CONTINUE;
        });
    }

    destroy() {
      this._settings?.disconnectObject(this);
      if (this._timerId) GLib.Source.remove(this._timerId);
      this._timerId = 0;
      this._codexRequest?.cancel();
      this._codexRequest = undefined;
      this._claudeRequest?.cancel();
      this._claudeRequest = undefined;
      this._session.abort();
      super.destroy();
    }

    async _updateCodex() {
      if (this._codexRequest || !this._settings.get_boolean('codex-enabled')) return;
      const path = GLib.find_program_in_path('codex') ??
        GLib.find_program_in_path('/home/linuxbrew/.linuxbrew/bin/codex');
      this._codexHeader.visible = !!path;
      this._codex.removeAll();
      if (!this._settings.get_boolean('claude-enabled'))
        this._footerLabel.text = path ? 'Refresh' : 'Codex CLI not found';
      if (!path) return;
      const request = this._codexRequest = new Gio.Cancellable();
      this._codex.addMenuItem(new PopupMenu.PopupMenuItem('Loading…', { reactive: false }));
      try {
        const limits = await readCodex(request, path);
        if (this._codexRequest !== request) return;
        this._codex.removeAll();
        this._addLimits(this._codex, limits, 'Codex');
      } catch {
        if (this._codexRequest !== request) return;
        this._codex.removeAll();
        this._addError(this._codex, 'Usage unavailable', request.is_cancelled()
          ? 'Request timed out. Try refreshing.'
          : 'Check your connection and sign in with `codex login`.');
      } finally {
        if (this._codexRequest === request) this._codexRequest = undefined;
      }
    }

    async _update() {
      if (this._claudeRequest || !this._settings.get_boolean('claude-enabled')) return;
      const request = this._claudeRequest = new Gio.Cancellable();
      this._spinner.play();
      this._loadingItem.visible = true;
      try {
        const token = await this._loadToken(request);
        if (request.is_cancelled()) return;
        const usage = await this._getUsage(token, request);
        if (request.is_cancelled()) return;
        this._showSuccessPage(usage.limits);
      } catch (error) {
        if (request.is_cancelled()) return;
        console.error(error);
        if (error instanceof UsageError) {
          this._showErrorPage(error.message, error.hint);
        } else {
          this._showErrorPage('Something went wrong', String(error));
        }
      } finally {
        if (this._claudeRequest === request) {
          this._claudeRequest = undefined;
          this._spinner.stop();
          this._loadingItem.visible = false;
        }
      }
    }

    _showSuccessPage(usageLimits: UsageLimit[]) {
      this._results.removeAll();

      const session = usageLimits.find((limit) => limit.kind === 'session');
      if (session) {
        this._panelPercent.text = `${session.percent}%`;
        this._panelPercent.style_class = `claude-usage-panel-percent ${session.severity}`;
      }
      this._panelPercent.visible = !!session;

      this._addLimits(this._results, usageLimits, 'Claude');
    }

    _addLimits(section: PopupMenu.PopupMenuSection, usageLimits: UsageLimit[], provider: string) {
      usageLimits.forEach((usageLimit) => {
        const item = new PopupMenu.PopupBaseMenuItem({
          reactive: false,
          can_focus: false,
        });

        const box = new St.BoxLayout({ vertical: true });

        box.add_child(new St.Label({ text: humanize(usageLimit.kind) }));

        const row = new St.BoxLayout({ y_align: Clutter.ActorAlign.CENTER });

        const outer = new St.BoxLayout({ style_class: `claude-usage-bar ${usageLimit.severity}`, y_align: Clutter.ActorAlign.CENTER });

        outer.add_child(new St.Widget({
          style_class: `claude-usage-bar-fill ${usageLimit.severity}`,
          width: Math.round(usageLimit.percent * 2),
        }));

        row.add_child(outer);
        row.add_child(new St.Label({
          text: `used ${usageLimit.percent}%`,
          style_class: 'claude-usage-percent',
          y_align: Clutter.ActorAlign.CENTER,
        }));

        box.add_child(row);
        if (usageLimit.resets_at) {
          box.add_child(new St.Label({ text: formatReset(new Date(usageLimit.resets_at)) }));
        }

        item.add_child(box);

        section.addMenuItem(item);
      });

      const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      section.addMenuItem(new PopupMenu.PopupMenuItem(`${provider} synced at ${time}`, {
        reactive: false, can_focus: false,
      }));
    }

    _addFooter(menu: PopupMenu.PopupMenu) {
      const item = new PopupMenu.PopupBaseMenuItem({
        reactive: false,
        can_focus: false,
      });

      this._footerLabel = new St.Label({
        opacity: 180,
        x_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
      });
      item.add_child(this._footerLabel);

      const button = new St.Button({
        style_class: 'icon-button flat claude-usage-refresh',
        child: new St.Icon({ icon_name: 'view-refresh-symbolic', icon_size: 16 }),
        can_focus: true,
        accessible_name: 'Refresh',
      });
      button.connect('clicked', () => {
        this._update().catch(console.error);
        this._updateCodex().catch(console.error);
      });
      item.add_child(button);
      this._refreshButton = button;

      menu.addMenuItem(item);
    }

    _showErrorPage(title: string, hint: string) {
      this._results.removeAll();
      this._panelPercent.visible = false;
      this._addError(this._results, title, hint);
    }

    _addError(section: PopupMenu.PopupMenuSection, title: string, hint: string) {
      const item = new PopupMenu.PopupBaseMenuItem({
        reactive: false,
        can_focus: false,
      });

      item.add_child(new St.Icon({
        icon_name: 'dialog-warning-symbolic',
        style_class: 'claude-usage-error-icon',
        y_align: Clutter.ActorAlign.START,
      }));

      const box = new St.BoxLayout({ vertical: true });
      box.add_child(new St.Label({ text: title, style_class: 'claude-usage-error-title' }));

      const hintLabel = new St.Label({ text: hint, style_class: 'claude-usage-error-hint', opacity: 180 });
      hintLabel.clutter_text.line_wrap = true;
      box.add_child(hintLabel);

      item.add_child(box);
      section.addMenuItem(item);
    }

    async _loadToken(request: Gio.Cancellable): Promise<ClaudeToken> {
      const filepath = GLib.build_filenamev([GLib.get_home_dir(), '.claude', '.credentials.json']);

      const file = Gio.File.new_for_path(filepath);
      let contents: Uint8Array;
      try {
        [contents] = await file.load_contents_async(request);
      } catch (e) {
        if (e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)) {
          throw new UsageError('Not signed in', 'Run `claude` in a terminal and log in.');
        }

        throw e;
      }

      let token: ClaudeToken;
      try {
        token = JSON.parse(new TextDecoder().decode(contents));
      } catch {
        throw new UsageError('Credentials file is corrupted', `Couldn't parse ${filepath}. Log in to \`claude\` again.`);
      }

      if (!token?.claudeAiOauth?.accessToken) {
        throw new UsageError('No access token found', 'Run `claude` in a terminal and log in.');
      }

      return token;
    }

    async _getUsage(token: ClaudeToken, request: Gio.Cancellable): Promise<UsageResponse> {
      const msg = Soup.Message.new("GET", Indicator.API_URL);
      msg.request_headers.append("Authorization", `Bearer ${token.claudeAiOauth.accessToken}`);
      msg.request_headers.append('anthropic-beta', 'oauth-2025-04-20');

      let bytes: GLib.Bytes;
      try {
        bytes = await this._session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, request);
      } catch (e) {
        if (request.is_cancelled()) throw e;
        console.error(e);
        throw new UsageError("Can't reach Anthropic", 'Check your internet connection.');
      }

      const status = msg.get_status();

      if (status === Soup.Status.UNAUTHORIZED) {
        throw new UsageError('Session expired', 'Run `claude` in a terminal to refresh your login.');
      }

      if (status !== Soup.Status.OK) {
        throw new UsageError('Failed to load usage', `Server responded with HTTP ${status}.`);
      }

      return JSON.parse(new TextDecoder().decode(bytes.get_data()!));
    }
  }
);

export default class ClaudeUsageExtension extends Extension {
  private _indicator?: InstanceType<typeof Indicator>;

  enable() {
    this._indicator = new Indicator();
    this._indicator.start(this.getSettings(), this.dir);
    Main.panel.addToStatusArea(this.uuid, this._indicator);
  }

  disable() {
    this._indicator?.destroy();
    this._indicator = undefined;
  }
}
