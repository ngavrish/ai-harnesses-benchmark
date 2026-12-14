import { createRunName } from './runData.js';

const CASE_ID = 'AA-901179-001';

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Данные кейса AA-901179-001: изменение "ACCESS SETTINGS" и "PUBLIC DESCRIPTION" Baseline-профиля. */
export const BASELINE_PROFILE_ACCESS = {
  caseId: CASE_ID,
  title:
    'Изменённые "ACCESS SETTINGS" и "PUBLIC DESCRIPTION" профиля сразу отображаются после сохранения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя профиля кейса с меткой прогона: прогоны и варианты харнеса работают на одном стенде. */
  get profileName(): string {
    return createRunName('AA-901179');
  },
  /** Техник, которому открывается доступ к PRIVATE-профилю (обязательный список техников). */
  get techEmail(): string {
    return readRequiredEnv('TECH_A_EMAIL');
  },
  sections: {
    access: /^\s*Access settings\s*$/i,
    description: /^\s*Public description\s*$/i,
  },
  initialAccess: 'Available to all technicians',
  changeAccessOption: 'Change access settings',
  modalTitle: /^\s*Choose access settings\s*$/i,
  privateOption: /^\s*Private\s*$/i,
  description: 'AA-901179 description',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Change access settings".',
    access: '4.1 В разделе "ACCESS SETTINGS" сразу отображается выбранное значение.',
    description: '7.1 В разделе "PUBLIC DESCRIPTION" сразу отображается введённое описание.',
  },
};
