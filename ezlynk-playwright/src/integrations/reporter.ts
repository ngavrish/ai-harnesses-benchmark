import type {
  BugReportEvent,
  CaseStatus,
  CaseStatusEvent,
  DocumentCommentEvent,
  DocumentReportEvent,
  ExecutionOutcome,
  IntegrationKind,
  McpReporterConfig,
  PublishResult,
  SlackNotificationEvent,
  ToolGateway,
} from './types.js';

const outcomeStatuses: Record<ExecutionOutcome, CaseStatus> = {
  passed: 'PASSED',
  failed: 'FAILED',
  timedOut: 'TIMED_OUT',
  skipped: 'SKIPPED',
  interrupted: 'INTERRUPTED',
  flaky: 'FLAKY',
};

/**
 * Преобразует итог теста в единый статус, независимый от значений целевой таблицы.
 * @param outcome - Итоговое состояние теста.
 * @returns Статус для передачи в интеграции отчётности.
 */
export function convertCaseStatus(outcome: ExecutionOutcome): CaseStatus {
  return outcomeStatuses[outcome];
}

/**
 * Публикует события по явному вызову метода и только при включённой, настроенной интеграции.
 */
export class McpReporter {
  /**
   * Создаёт отправитель отчётных событий с настройками и шлюзом MCP.
   * @param config - Флаги публикации, имена инструментов и привязка таблицы.
   * @param gateway - Необязательный шлюз вызова инструментов MCP.
   */
  constructor(
    private readonly config: McpReporterConfig = {},
    private readonly gateway?: ToolGateway,
  ) {}

  /**
   * Формирует обновление единственной строки сценария и передаёт его в интеграцию.
   * @param event - Идентификатор сценария, итоговый статус и идентификатор запуска.
   * @returns Результат отправки или причину пропуска публикации.
   */
  publishCaseStatus(event: CaseStatusEvent): Promise<PublishResult> {
    const sheet = this.config.caseSheet;
    const payload = sheet
      ? {
          spreadsheetId: sheet.spreadsheetId,
          sheetName: sheet.sheetName,
          caseId: event.caseId,
          status: event.status,
          runId: event.runId,
          singleRow: {
            lookupColumn: sheet.caseIdColumn,
            lookupValue: event.caseId,
            requiredMatchCount: 1,
            statusColumn: sheet.statusColumn,
            runIdColumn: sheet.runIdColumn,
          },
        }
      : undefined;
    return this.publish('caseStatus', payload);
  }

  /**
   * Передаёт комментарий к документу в настроенный инструмент MCP.
   * @param event - Адресат комментария, текст и сведения о запуске.
   * @returns Результат отправки комментария.
   */
  publishDocumentComment(event: DocumentCommentEvent): Promise<PublishResult> {
    return this.publish('documentComment', { ...event });
  }

  /**
   * Передаёт сводку запуска в настроенный инструмент публикации документа.
   * @param event - Данные документа, сводка и необязательная ссылка на отчёт.
   * @returns Результат публикации сводки.
   */
  publishDocumentReport(event: DocumentReportEvent): Promise<PublishResult> {
    return this.publish('documentReport', { ...event });
  }

  /**
   * Передаёт уведомление о запуске в настроенный инструмент Slack.
   * @param event - Текст уведомления, запуск и необязательный канал назначения.
   * @returns Результат отправки уведомления.
   */
  publishRunNotification(event: SlackNotificationEvent): Promise<PublishResult> {
    return this.publish('slackNotification', { ...event });
  }

  /**
   * Передаёт сведения о дефекте в настроенный инструмент регистрации ошибок.
   * @param event - Сценарий, описание дефекта и ссылки на подтверждающие материалы.
   * @returns Результат публикации дефекта.
   */
  publishBug(event: BugReportEvent): Promise<PublishResult> {
    return this.publish('bugReport', { ...event });
  }

  /**
   * Проверяет настройки, вызывает инструмент MCP и обрабатывает ошибки по строгому режиму.
   * @param kind - Вид публикуемого события.
   * @param payload - Аргументы инструмента или undefined при отсутствии привязки.
   * @returns Состояние публикации и ошибку, если строгий режим отключён.
   */
  private async publish(
    kind: IntegrationKind,
    payload: Record<string, unknown> | undefined,
  ): Promise<PublishResult> {
    if (this.config.enabled !== true) {
      return { kind, state: 'disabled' };
    }

    const toolName = this.config.tools?.[kind]?.trim();
    if (!this.gateway || !toolName || !payload) {
      if (this.config.strict === true) {
        throw new Error(`MCP integration ${kind} is not configured`);
      }
      return { kind, state: 'unconfigured' };
    }

    try {
      await this.gateway.callTool({ name: toolName, arguments: payload });
      return { kind, state: 'sent' };
    } catch (error) {
      if (this.config.strict === true) {
        throw error;
      }
      return { kind, state: 'failed', error };
    }
  }
}

/**
 * Создаёт отправитель событий отчётности с заданными интеграциями.
 * @param config - Настройки публикации и соответствия инструментам MCP.
 * @param gateway - Необязательный шлюз вызова инструментов.
 * @returns Отправитель событий отчётности.
 */
export function createMcpReporter(
  config: McpReporterConfig = {},
  gateway?: ToolGateway,
): McpReporter {
  return new McpReporter(config, gateway);
}
