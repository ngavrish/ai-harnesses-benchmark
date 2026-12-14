const CASE_ID = 'AA-900257-001';

/** Данные кейса AA-900257-001: сортировка "Cal ID" сохраняет папки с профилями выше пустых папок. */
export const ECU_PROFILE_CAL_ID_SORT = {
  caseId: CASE_ID,
  title: 'Сортировка "Cal ID" сохраняет папки с профилями выше пустых папок',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Подпись заголовка столбца "Cal ID". */
  calIdHeaderText: /^\s*Cal ID\s*$/,
  /** Значение параметра sortBy запроса списка при сортировке по "Cal ID". */
  sortBy: 'calid',
  /** Локаль эталонного порядка: Intl.Collator совпал со всеми 475 папками стенда в обе стороны. */
  collatorLocale: 'en',
  /** Папка массового импорта, которой не должно быть в таблице. */
  importedName: /\bIMPORTED\b/i,
  loadTimeoutMs: 60000,
  /** Вход ждёт список клиентов до 180 с; подготовка и оба шага прокручивают по 475 папок. */
  testTimeoutMs: 420000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.3 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    ascGroups: '1.1 Папки с ECU-профилями находятся выше папок без ECU-профилей.',
    ascOrder: '1.2 Папки внутри каждой из двух групп отсортированы по "Cal ID" по возрастанию.',
    ascImported: '1.3 Папка "IMPORTED" отсутствует в таблице.',
    descGroups: '2.1 Папки с ECU-профилями остаются выше папок без ECU-профилей.',
    descOrder: '2.2 Папки внутри каждой из двух групп отсортированы по "Cal ID" по убыванию.',
  },
};
