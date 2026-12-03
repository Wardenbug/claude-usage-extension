// Only the fields the extension reads. The real responses contain more.

export interface ClaudeToken {
  claudeAiOauth: {
    accessToken: string;
  };
}

export interface UsageLimit {
  kind: 'session' | 'weekly_all' | (string & {});
  percent: number;
  severity: 'normal' | 'warning' | 'critical' | (string & {});
  resets_at: string | null; // ISO 8601
}

export interface UsageResponse {
  limits: UsageLimit[];
}
