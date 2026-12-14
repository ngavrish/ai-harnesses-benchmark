import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900276-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900276-001: плашки "ECM" и "TCM" в строках профилей соответствуют их бинарным модулям. */
export const ECU_PROFILE_MODULE_BADGES = {
  caseId: CASE_ID,
  title: 'Плашки "ECM" и "TCM" соответствуют бинарным модулям ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  ecmOnlyProfileName: 'AAT-REAL ECM only',
  ecmTcmProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя профиля "AA-900276 TCM only" с меткой прогона, чтобы параллельные варианты не пересекались. */
  get tcmOnlyProfileName(): string {
    return `AA-900276 TCM only ${readRunTag()}`;
  },
  newOptions: { createProfile: 'Create ECU Profile' },
  /** Точный текст блока плашек строки профиля для каждого набора модулей. */
  badgeTexts: {
    ecmOnly: /^\s*ECM\s*$/,
    tcmOnly: /^\s*TCM\s*$/,
    ecmAndTcm: /^\s*ECM\s+TCM\s*$/,
  },
  badges: { ecm: /^\s*ECM\s*$/, tcm: /^\s*TCM\s*$/ },
  routes: { publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}` },
  api: { createProfile: '/api/ECUProfile' },
  /** Скачивание, проверка файла, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmOnly: '1.1 Под названием профиля отображается только плашка "ECM".',
    tcmOnly: '2.1 Под названием профиля отображается только плашка "TCM".',
    ecmAndTcm: '3.1 Под названием профиля отображаются плашки "ECM" и "TCM".',
  },
};
