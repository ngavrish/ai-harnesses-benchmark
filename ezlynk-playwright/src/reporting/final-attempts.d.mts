export interface AttemptIdentity {
  historyId?: string;
  start?: number;
  stop?: number;
  fullName?: string;
  testCaseId?: string;
  labels?: Array<{ name: string; value: string }>;
  parameters?: Array<{ name: string; value: string; excluded?: boolean }>;
}
/**
 * Оставляет последнюю попытку каждого historyId и отклоняет совпавшие идентификаторы разных сценариев.
 * @param results — Результаты всех попыток; записи без historyId сохраняются отдельно.
 * @returns Последние попытки для учёта статусов чеклиста.
 */
export function selectFinalAttempts<T extends AttemptIdentity>(results: T[]): T[];
