import { createRunName } from './runData.js';

const CASE_ID = 'AA-900412-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900412-001: выбор OEM задаёт начальное состояние "Perform file corrections". */
export const ECU_PROFILE_OEM_CORRECTIONS = {
  caseId: CASE_ID,
  title: 'Выбор OEM задаёт начальное состояние "Perform file corrections"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя профиля в визарде (профиль не создаётся) с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900412 profile');
  },
  oemAnswers: { yes: /^\s*Yes\s*$/, no: /^\s*No\s*$/ },
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
  },
  routes: { publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}` },
  api: {
    /** Полный список корня PUBLIC Cal ID: таблица показывает только первые 15 строк. */
    publicProfiles: `/api/ECUProfile/list/public/${CAL_ID}?owner=3&source=3&take=100&skip=0`,
  },
  listTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmYes:
      '1.1 До выбора ни в одном блоке значение "Is this file OEM?" не выбрано и "Perform file corrections" выключен; после выбора для ECM выбран "Yes", "Perform file corrections" остаётся выключенным.',
    tcmNo: '2.1 Для TCM выбран "No"; "Perform file corrections" автоматически включается.',
  },
};
