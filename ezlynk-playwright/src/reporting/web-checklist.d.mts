export const webChecklist: {
  source: { checklistUrl: string; sheet: string; sheetId: number };
  tests: Array<{
    id: string;
    caseId: string;
    row: number;
    title: string;
    check: string;
    expected: string;
    url: string;
    expectedStatus: string;
  }>;
};
/**
 * Ищет сценарий в сохранённом веб-чеклисте по исходному идентификатору.
 * @param id — Идентификатор сценария чеклиста.
 * @returns Запись сценария или undefined, если ID отсутствует.
 */
export function getWebCase(id: string): (typeof webChecklist.tests)[number] | undefined;
