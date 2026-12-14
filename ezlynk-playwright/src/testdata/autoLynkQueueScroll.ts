const CASE_ID = 'AA-900895-001';

/** Значения символов VIN для расчёта контрольной цифры (ISO 3779). */
const VIN_LETTER_VALUES = 'A1B2C3D4E5F6G7H8J1K2L3M4N5P7R9S2T3U4V5W6X7Y8Z9';

/** Веса позиций VIN для расчёта контрольной цифры (ISO 3779). */
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/**
 * Строит VIN кейса с правильной контрольной цифрой в 9-й позиции.
 * @param serial Порядковый номер VIN кейса (1–20).
 * @returns VIN вида 1FT7W2BT?BEA895NN.
 */
function buildCaseVin(serial: number): string {
  const draft = `1FT7W2BT0BEA895${String(serial).padStart(2, '0')}`;
  const sum = [...draft].reduce((total, char, index) => {
    // Цифры тоже встречаются в строке значений, поэтому в ней ищутся только буквы.
    const letterIndex = /[A-Z]/.test(char) ? VIN_LETTER_VALUES.indexOf(char) : -1;
    const value = letterIndex >= 0 ? Number(VIN_LETTER_VALUES[letterIndex + 1]) : Number(char);
    return total + value * (VIN_WEIGHTS[index] ?? 0);
  }, 0);
  const checkDigit = sum % 11 === 10 ? 'X' : String(sum % 11);
  return `${draft.slice(0, 8)}${checkDigit}${draft.slice(9)}`;
}

/** Данные кейса AA-900895-001: прокрутка списка "QUEUE" раздела "Auto Lynk". */
export const AUTO_LYNK_QUEUE_SCROLL = {
  caseId: CASE_ID,
  title: 'Прокрутка списка "QUEUE" не теряет и не дублирует записи',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** VIN кейса: добавляются в Preconditions, если записей в QUEUE не больше одной порции списка. */
  vins: Array.from({ length: 20 }, (_, index) => buildCaseVin(index + 1)),
  /** Размер порции списка QUEUE (параметр take запроса списка). */
  pageSize: 15,
  rowSelector: 'app-auto-lynk-queue app-table-body-row',
  rowValueSelector: '.item-value .value',
  /** Сдвиг прокрутки колесом мыши за один шаг, px. */
  wheelDelta: 300,
  /** Предел шагов прокрутки в одну сторону: защита от бесконечного цикла. */
  maxScrollSteps: 100,
  loadTimeoutMs: 30000,
  testTimeoutMs: 180000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    scrollIntegrity:
      '1.1 Прокрутка меняет видимую часть списка; записи не теряются, не дублируются и не меняют порядок.',
  },
};
