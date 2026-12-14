/**
 * Контракт вызова настроенных инструментов MCP с ошибкой при неуспешном результате.
 * Адаптер статуса сценария обязан проверять, что найдена ровно одна строка.
 */
export interface ToolGateway {
  /**
   * Вызывает настроенный инструмент MCP и отклоняет операцию при его ошибке.
   * @param request - Имя инструмента и его аргументы.
   * @returns Результат успешного вызова инструмента.
   */
  callTool(request: { name: string; arguments: Record<string, unknown> }): Promise<unknown>;
}

export type ExecutionOutcome =
  'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted' | 'flaky';

/** Единые статусы, которые адаптер MCP преобразует в фактические значения таблицы. */
export type CaseStatus = 'PASSED' | 'FAILED' | 'TIMED_OUT' | 'SKIPPED' | 'INTERRUPTED' | 'FLAKY';

export interface CaseStatusEvent {
  caseId: string;
  status: CaseStatus;
  runId: string;
}

/** Имена столбцов задаются после подтверждения структуры таблицы сценариев. */
export interface CaseSheetMapping {
  spreadsheetId: string;
  sheetName: string;
  caseIdColumn: string;
  statusColumn: string;
  runIdColumn: string;
}

export interface DocumentCommentEvent {
  documentId: string;
  runId: string;
  text: string;
  caseId?: string;
}

export interface DocumentReportEvent {
  documentId: string;
  runId: string;
  summary: string;
  reportUrl?: string;
}

export interface SlackNotificationEvent {
  runId: string;
  text: string;
  channel?: string;
  reportUrl?: string;
}

export interface BugReportEvent {
  runId: string;
  caseId: string;
  title: string;
  description: string;
  evidenceUrls?: string[];
}

export type IntegrationKind =
  'caseStatus' | 'documentComment' | 'documentReport' | 'slackNotification' | 'bugReport';

export interface McpReporterConfig {
  /** Включает публикацию; при false или отсутствии инструменты не вызываются. */
  enabled?: boolean;
  /** В строгом режиме отсутствие настроек и ошибки MCP прерывают вызов публикации. */
  strict?: boolean;
  tools?: Partial<Record<IntegrationKind, string>>;
  caseSheet?: CaseSheetMapping;
}

export type PublishResult =
  | { kind: IntegrationKind; state: 'disabled' | 'unconfigured' | 'sent' }
  | { kind: IntegrationKind; state: 'failed'; error: unknown };
