/**
 * Проверяет результаты Allure на наличие исходных сценариев, корректных меток и уникальность строк чеклиста после учёта повторов.
 * @param input — Каталог результатов Allure.
 * @returns Источник чеклиста и сводка проверенных результатов.
 */
export function validateAllureResults(
  input: string,
): Promise<{
  source: unknown;
  tests: Array<{ name: string; status: string; caseId: string | null; relationship: string }>;
}>;
