import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import type { UsageLimit } from './types.js';

export async function readCodex(cancel: Gio.Cancellable, path = 'codex'): Promise<UsageLimit[]> {
  const flags = Gio.SubprocessFlags;
  const server = Gio.Subprocess.new([path, 'app-server'],
    flags.STDIN_PIPE | flags.STDOUT_PIPE | flags.STDERR_SILENCE);
  const timeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10, () => {
    cancel.cancel();
    return GLib.SOURCE_REMOVE;
  });
  const input = server.get_stdin_pipe()!;
  const output = new Gio.DataInputStream({ base_stream: server.get_stdout_pipe()! });

  async function request(id: number, method: string, params = {}, prefix = '') {
    const data = prefix + JSON.stringify({ id, method, params }) + '\n';
    await new Promise<void>((resolve, reject) => {
      input.write_all_async(new TextEncoder().encode(data), 0, cancel, (_, result) => {
        try {
          input.write_all_finish(result);
          resolve();
        } catch (e) { reject(e); }
      });
    });
    while (true) {
      const line = await new Promise<string | null>((resolve, reject) => {
        output.read_line_async(0, cancel, (_, result) => {
          try { resolve(output.read_line_finish_utf8(result)[0]); }
          catch (e) { reject(e); }
        });
      });
      if (!line) throw Error('Codex disconnected');
      const reply = JSON.parse(line);
      if (reply.id !== id) continue;
      if (reply.error) throw Error('Codex request failed');
      return reply.result;
    }
  }

  try {
    await request(1, 'initialize', { clientInfo: { name: 'claude_usage', version: '1' } });
    const result = await request(2, 'account/rateLimits/read', {}, '{"method":"initialized"}\n');
    const limits = result.rateLimitsByLimitId?.codex ?? result.rateLimits;
    const windows = [limits.primary, limits.secondary].filter(Boolean);
    if (!windows.length) throw Error('No Codex limits');
    return windows.map(({ usedPercent: percent, windowDurationMins: mins, resetsAt }) => {
      if (!Number.isFinite(percent) || percent < 0 || percent > 100 ||
          (resetsAt != null && !Number.isFinite(resetsAt))) throw Error('Invalid Codex limit');
      const kind = !Number.isInteger(mins) || mins <= 0 ? 'Usage' :
        mins === 10080 ? 'Weekly' : mins % 60 ? `${mins} minutes` :
        mins === 60 ? '1 hour' : `${mins / 60} hours`;
      return {
        kind, percent,
        severity: percent >= 90 ? 'critical' : percent >= 75 ? 'warning' : 'normal',
        resets_at: resetsAt == null ? null : new Date(resetsAt * 1000).toISOString(),
      };
    });
  } finally {
    if (GLib.MainContext.default().find_source_by_id(timeout)) GLib.Source.remove(timeout);
    server.force_exit();
    input.close(null);
    output.close(null);
  }
}
