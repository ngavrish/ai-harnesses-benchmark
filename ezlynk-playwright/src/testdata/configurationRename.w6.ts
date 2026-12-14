import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901191-001';

/** Данные кейса AA-901191-001: переименованная конфигурация сразу показывается с новым именем. */
export const CONFIGURATION_RENAME = {
  caseId: CASE_ID,
  title: 'Переименованная конфигурация сразу отображается с новым именем',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Исходное имя конфигурации кейса "AA-901191" с меткой прогона: каждый прогон создаёт и удаляет свою. */
  get configurationName(): string {
    return createRunName('AA-901191');
  },
  /** Новое имя "AA-901191 renamed" с меткой прогона. */
  get renamedName(): string {
    return createRunName('AA-901191 renamed');
  },
  editNameOption: 'Edit name',
  modalTitle: /^\s*Edit configuration name\s*$/i,
  saveButton: /^\s*Save\s*$/,
  configurationsTab: /^\s*CONFIGURATIONS\s*$/i,
  routes: {
    configurations: /\/wp\/administration\/ecuProfile\/configurations(\?.*)?$/,
  },
  api: {
    rename: /^\/api\/admin\/ECUProfile\/Configuration\/\d+\/Name$/,
  },
  loadTimeoutMs: 90000,
  /** Сколько Cleanup ждёт строку своей конфигурации в списке, который дорисовывается частями. */
  cleanupLookupMs: 30000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Edit name".',
    renamed:
      '4.1 Новое имя "AA-901191 renamed" отображается в заголовке страницы и в списке вкладки "CONFIGURATIONS".',
  },
};
