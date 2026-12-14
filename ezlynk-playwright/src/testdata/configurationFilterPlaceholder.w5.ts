import { test } from '@playwright/test';
import { createRunEmail, createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900628-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит метку повтора теста: метка прогона одна на воркер, а --repeat-each повторяет тест
 * в том же воркере, поэтому каждому повтору нужен свой техник.
 * @returns Метка вида r<повтор>.
 */
function buildRepeatTag(): string {
  const info = test.info();
  return `r${info.repeatEachIndex + info.retry * 100}`;
}

/** Данные кейса AA-900628-001: плейсхолдер списка конфигураций без совпадений по фильтрам. */
export const CONFIGURATION_FILTER_PLACEHOLDER = {
  caseId: CASE_ID,
  title: 'Фильтры без совпадений показывают плейсхолдер списка конфигураций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'У общего техника A на стенде есть custom-конфигурации TCM (сидовая и копии других прогонов), ' +
          'удалять их нельзя, поэтому кейс выполняет свежий техник с меткой прогона: ' +
          '+aa900628-r<повтор>[-N]-<метка прогона>; у нового техника только Default-конфигурации (F.44).',
      },
    ],
  },
  readEnv,
  /**
   * Email техника кейса; -N (с 2) — запасные адреса, если прежний логин непригоден.
   * @param attempt — Номер адреса, начиная с 1.
   * @returns Email техника.
   */
  buildTechnicianEmail(attempt: number): string {
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return createRunEmail(`aa900628-${buildRepeatTag()}${suffix}`);
  },
  /**
   * "Name displayed" регистрационной формы техника кейса.
   * @returns Имя с меткой прогона.
   */
  buildTechnicianName(): string {
    return createRunName(`AA-900628 tech ${buildRepeatTag()}`);
  },
  testTimeoutMs: 600_000,
  pageLoadTimeoutMs: 60_000,
  pageTitle: 'Configurations - EZ LYNK',
  routes: { configurations: '/wp/ecuMapConfigs' },
  api: { configurations: '/api/ecuMapConfigs' },
  /** Фильтры списка: значение пункта — суффикс test-id пункта дропдауна. */
  filters: {
    module: { name: 'Module', param: 'module', value: 'TCM' },
    type: { name: 'Type', param: 'type', value: 'Custom' },
  },
  /** Число конфигураций, подходящих под Module = TCM и Type = Custom, у техника кейса. */
  noMatchesCount: 0,
  texts: {
    placeholderTitle: 'No configurations to display',
    placeholderMessage: 'No configurations found to match specified filters.',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    placeholderTitle: '2.1 Отображается плейсхолдер с заголовком "No configurations to display".',
  },
};
