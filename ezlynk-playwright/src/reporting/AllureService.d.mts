/**
 * Выбирает проект Allure для слоя тестов или использует явно заданный проект.
 * @param layer — Имя слоя web, api, mobile, native, e2e или umbrella.
 * @param override — Явное имя проекта, имеющее приоритет над слоем.
 * @returns Идентификатор проекта Allure.
 */
export function getAllureProjectForLayer(layer: string, override?: string): string;
export const DEFAULT_ALLURE_SERVICE_URL: string;
export const DEFAULT_ALLURE_PROJECT_ID: string;
export interface AllurePublication {
  reportUrl: string;
  projectId: string;
  fileCount: number;
  publishedAt: string;
}
export class AllureService {
  /**
   * Проверяет адрес сервиса и ограничения публикации, сохраняет параметры HTTP-запросов и блокировки.
   * @param options — Адрес сервиса, проект, тайм-аут, размер пакета и каталог блокировок.
   */
  constructor(options?: {
    baseUrl?: string;
    projectId?: string;
    timeoutMs?: number;
    batchBytes?: number;
    lockRoot?: string;
  });

  /**
   * Проверяет наличие проекта Allure и создаёт его при отсутствии, учитывая параллельное создание другим процессом.
   */
  ensureProject(): Promise<void>;

  /**
   * Проверяет локальные результаты, загружает их пакетами и формирует отчёт с сохранением истории предыдущих запусков.
   * @param options — Каталог результатов и метаданные выполнения executionName, executionFrom, executionType.
   * @returns Проверенная ссылка на отчёт, проект, число файлов и время публикации.
   */
  publish(options: {
    resultsDir: string;
    executionName?: string;
    executionFrom?: string;
    executionType?: string;
  }): Promise<AllurePublication>;
}
