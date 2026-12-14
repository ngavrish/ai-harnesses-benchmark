import { CONFIGURATION_BREADCRUMBS } from './configurationBreadcrumbs.js';

const CASE_ID = 'AA-901184-001';

/** Данные кейса AA-901184-001: имя и разделы страницы конфигурации администратора. */
export const CONFIGURATION_SECTIONS = {
  caseId: CASE_ID,
  title:
    'Страница конфигурации отображает имя и разделы LINKED CAL IDS, PRIVATE NOTES, RELEASE NOTES',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Конфигурация по умолчанию, привязанная к Cal ID F_SUPERDUTY_1112_67LCA; тест её только читает. */
  configurationName: CONFIGURATION_BREADCRUMBS.configurationName,
  configurationNamePattern: CONFIGURATION_BREADCRUMBS.configurationNamePattern,
  /** Названия разделов так, как их видит пользователь (заглавные выводит CSS). */
  sections: ['LINKED CAL IDS', 'PRIVATE NOTES', 'RELEASE NOTES'] as const,
  testTimeoutMs: CONFIGURATION_BREADCRUMBS.testTimeoutMs,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    name: '1.1 В заголовке отображается имя конфигурации.',
    sections: '1.2 Отображаются разделы "LINKED CAL IDS", "PRIVATE NOTES" и "RELEASE NOTES".',
  },
};
