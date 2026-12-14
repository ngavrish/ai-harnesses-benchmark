import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900440-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900440-001: draft-профиль через PUBLIC "Add ECU Profile" создаётся в корне DRAFT. */
export const ECU_PROFILE_DRAFT_ROOT_VIA_ADD = {
  caseId: CASE_ID,
  title: 'Draft-профиль через PUBLIC "Add ECU Profile" создаётся в корне DRAFT',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900440 profile" с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900440 profile');
  },
  infoTab: /^\s*info\s*$/i,
  stepTitles: {
    review: '1. Review applicable vehicles',
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    configuration: '4. Select configuration',
    details: '5. Add details',
    createAs: '6. Create as',
  },
  publicTab: /^\s*public\b/i,
  routes: {
    /** Таблица всех Cal ID на вкладке PUBLIC. */
    publicCalIdTable: '/wp/ecuProfile/list/public',
  },
  /** Запросы, которые отправляет само приложение: тест только ждёт их ответов. */
  api: {
    /** Список Cal ID, который приложение запрашивает при открытии таблицы PUBLIC. */
    publicCalIdTable: '/api/ECUProfile/list/public',
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    createProfile: '/api/ECUProfile',
  },
  listTimeoutMs: 90000,
  /** Передача файлов на стенде бывает дольше минуты; уборка и шаги кейса укладываются в 15 минут. */
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    reviewStep:
      '1.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу и недоступны для редактирования.',
    rootValues:
      '1.2 Значения полей соответствуют Cal ID корневой папки, в рамках которой создаётся профиль.',
    nameStep: '2.1 Открывается шаг "2. Enter ecu profile name".',
    infoOpened: '14.1 В текущей вкладке открыта "INFO" созданного профиля.',
    inDraftRoot:
      '14.2 Профиль отображается в корневой папке выбранного Cal ID на вкладке "DRAFT (M)".',
  },
};
