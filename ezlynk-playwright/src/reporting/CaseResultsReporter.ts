import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FullConfig, Reporter, Suite, TestCase } from '@playwright/test/reporter';
import {
  convertCaseStatus,
  type CaseStatusEvent,
  type ExecutionOutcome,
} from '../integrations/index.js';

type ResultLike = Pick<TestCase, 'outcome' | 'results'>;

/**
 * Определяет итог теста по последней попытке, отдельно сохраняя статус нестабильного прохождения.
 * @param test — Тест с попытками выполнения и итогом Playwright.
 * @returns Статус для учёта покрытия исходного сценария.
 */
export function getFinalOutcome(test: ResultLike): ExecutionOutcome {
  if (test.outcome() === 'flaky') return 'flaky';
  const status = test.results.at(-1)?.status;
  if (status === 'passed') return 'passed';
  if (status === 'failed') return 'failed';
  if (status === 'timedOut') return 'timedOut';
  if (status === 'interrupted') return 'interrupted';
  return 'skipped';
}

/** Writes one status record per annotated source case; external writes are a separate MCP step. */
export default class CaseResultsReporter implements Reporter {
  private suite?: Suite;

  /**
   * Сохраняет дерево тестов для итогового сбора статусов.
   * @param _config — Конфигурация Playwright; в этом репортёре не используется.
   * @param suite — Полное дерево запущенных тестов.
   */
  onBegin(_config: FullConfig, suite: Suite): void {
    this.suite = suite;
  }

  /**
   * Записывает итоговый JSON со статусом каждого исходного сценария; отклоняет повторные или неоднозначные sourceCaseId.
   */
  async onEnd(): Promise<void> {
    const runId = process.env.TEST_RUN_ID || process.env.CI_PIPELINE_ID || 'local';
    const project = process.env.TEST_PROJECT || 'all';
    const outputFile =
      process.env.CASE_STATUS_RESULTS_FILE || `artifacts/case-statuses/${project}.json`;
    const seen = new Set<string>();
    const cases: CaseStatusEvent[] = [];
    for (const test of this.suite?.allTests() ?? []) {
      const ids = test.annotations
        .filter((annotation) => annotation.type === 'sourceCaseId')
        .map((annotation) => annotation.description?.trim())
        .filter((id): id is string => Boolean(id));
      if (ids.length === 0) continue;
      if (ids.length !== 1)
        throw new Error(`У проверки ${test.title} должен быть ровно один sourceCaseId`);
      const caseId = ids[0]!;
      if (seen.has(caseId)) throw new Error(`Повторный sourceCaseId в одном запуске: ${caseId}`);
      seen.add(caseId);
      cases.push({ caseId, runId, status: convertCaseStatus(getFinalOutcome(test)) });
    }
    cases.sort((a, b) => a.caseId.localeCompare(b.caseId));
    await mkdir(path.dirname(outputFile), { recursive: true });
    await writeFile(outputFile, `${JSON.stringify({ runId, cases }, null, 2)}\n`, 'utf8');
  }
}
