import { createRunName } from './runData.js';

const CASE_ID = 'AA-900285-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста; задаётся фикстурой, чтобы повторы stable не делили одну копию. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900285-001: кнопка "Auto Share with vehicles" переключает состояние public ECU-профиля. */
export const ECU_PROFILE_AUTO_SHARE_TOGGLE = {
  caseId: CASE_ID,
  title: 'Кнопка "Auto Share with vehicles" переключает состояние public ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Общий профиль стенда из данных кейса; только источник копии, сам не меняется. */
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Собственная public-копия кейса (ECM и TCM) с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900285 autoshare r${runLabel.repeat}`);
  },
  copyOption: 'Copy',
  publishOption: 'Publish',
  deleteOption: 'Delete',
  profileCreatedTitle: 'PROFILE CREATED',
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  stepTitles: {
    selectFolder: /^\s*1\. Select folder to publish\s*$/i,
    confirmPublishing: /^\s*2\. Confirm publishing\s*$/i,
  },
  /**
   * Состояния контрола "YES"/"NO" кейса так, как их показывает стенд: "ON"/"OFF" (в DOM " on"/" off",
   * верхний регистр задаёт CSS). Решение заказчика 07.12.2026: при расхождении текста кейса со стендом
   * правильным считается поведение стенда.
   */
  autoShareYes: /^\s*ON\s*$/i,
  autoShareNo: /^\s*OFF\s*$/i,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    listQuery: '?sortBy=name&sortDir=asc&skip=0&take=1000&owner=3&source=3',
    profile: '/api/ECUProfile/',
    publish: '/Publish',
    generic: '/Generic',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Копирование, публикация, удаление и PUT /Generic на стенде бывают дольше минуты. */
  slowResponseTimeoutMs: 120000,
  /** Копирование, публикация и удаление на медленном стенде заняли 7.9 мин в одном прогоне. */
  testTimeoutMs: 900000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    turnedOn: '1.1 Состояние контрола изменяется на "YES".',
  },
};
