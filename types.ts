
export interface ClaudeToken {
  claudeAiOauth: {
    accessToken: string;
  };
}

export interface UsageLimit {
  kind: 'session' | 'weekly_all' | (string & {});
  percent: number;
  severity: 'normal' | 'warning' | 'critical' | (string & {});
  resets_at: string | null;
}

export interface UsageResponse {
  limits: UsageLimit[];
}
