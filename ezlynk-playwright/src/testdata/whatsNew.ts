const CASE_ID = 'AA-901130-001';

/** Данные кейса AA-901130-001: ссылка "What's new" бокового меню техника. */
export const WHATS_NEW = {
  caseId: CASE_ID,
  title: 'Ссылка "What\'s new" открывает окно с тремя вкладками',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  link: "What's new",
  /** Видимый заголовок окна (верхний регистр задаёт CSS). */
  modalTitle: "WHAT'S NEW",
  /** Видимые названия вкладок окна по порядку (верхний регистр задаёт CSS). */
  tabs: ['EZ LYNK CLOUD', 'AUTO AGENT 3', 'AUTO AGENT 2'],
  modalTimeoutMs: 30000,
  /** Пункт 2.1 Expected results по отдельным утверждениям; номер пункта входит в название шага. */
  expected: {
    modalOpened: '2.1 Открывается окно "WHAT\'S NEW".',
    modalTitle: '2.1 Заголовок окна — "WHAT\'S NEW".',
    tabCount: '2.1 В окне три вкладки.',
  },
};

/**
 * Формирует текст пункта 2.1 для проверки одной вкладки.
 * @param tab Название вкладки.
 * @returns Текст ожидаемого результата с номером пункта.
 */
export function getTabExpectation(tab: string): string {
  return `2.1 В окне есть вкладка "${tab}".`;
}
