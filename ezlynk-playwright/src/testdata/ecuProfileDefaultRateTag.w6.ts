import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900416-001';

/** Данные кейса AA-900416-001: рейт-тег "Unrated" выбран на шаге "5. Add details" по умолчанию. */
export const ECU_PROFILE_DEFAULT_RATE_TAG = {
  caseId: CASE_ID,
  title: 'Рейт-тег "Unrated" выбран на шаге "Add details" по умолчанию',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Имя профиля шага 2 с меткой прогона; профиль не создаётся. */
  get profileName(): string {
    return createRunName('AA-900416 profile');
  },
  rateFieldTitle: 'Choose rate tag',
  defaultRate: 'Unrated',
  /** Передача ECM-файла и прохождение визарда. */
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    detailsStep: '1.1 Открывается шаг "5. Add details".',
    defaultRate: '1.2 В поле "Choose rate tag" выбрано значение "Unrated".',
  },
};
