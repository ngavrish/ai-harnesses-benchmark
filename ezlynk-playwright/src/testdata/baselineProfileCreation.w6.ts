import { readRunTag } from './runData.w5.js';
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

const CASE_ID = 'AA-901174-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-901174-001: добавление Baseline ECU-профиля на странице Cal ID. */
export const BASELINE_PROFILE_CREATION = {
  caseId: CASE_ID,
  title: 'Добавленный валидный Baseline ECU-профиль сразу отображается в списке профилей Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      adminEmail: readRequiredEnv('ADMIN_EMAIL'),
      adminPassword: readRequiredEnv('ADMIN_PASSWORD'),
      techEmail: readRequiredEnv('TECH_A_EMAIL'),
      techPassword: readRequiredEnv('TECH_A_PASSWORD'),
      testPassword: readRequiredEnv('TEST_PASSWORD'),
    };
  },
  /** Имя профиля кейса с меткой прогона: варианты харнеса работают на одном стенде. */
  get profileName(): string {
    return `AA-901174 ${readRunTag()}`;
  },
  calId: CAL_ID,
  breadcrumbs: ['Baselines', CAL_ID],
  addButtonText: 'Add Baseline profile',
  sourceProfile: {
    name: 'AAT-REAL ECMTCM 1',
    route: `/wp/ecuProfile/list/public/${CAL_ID}/profile/38290/files`,
  },
  binaries: {
    ecm: { block: /^\s*ECM calibration file\s*$/i, fileName: 'F1112C67E.bin', size: 3018130 },
    tcm: { block: /^\s*TCM calibration file\s*$/i, fileName: 'F1112C67T.bin' },
  },
  stepTitles: {
    name: /^\s*1\. Enter baseline profile name/i,
    upload: /^\s*2\. Upload binary files/i,
    access: /^\s*3\. Choose access settings/i,
    description: /^\s*4\. Add public description/i,
  },
  deleteOption: 'Delete baseline',
  deleteModalTitle: /^\s*Delete this ECU profile\?\s*$/i,
  requestNotCompleted: /Request not completed/i,
  routes: {
    calId: `/wp/administration/ecuProfile/baselines/${CAL_ID}`,
    onboarding: '/wp/onboarding',
  },
  api: {
    list: `/api/admin/ECUProfile/Baseline/list/${CAL_ID}`,
    validateName: '/api/admin/ECUProfile/Baseline/ValidateName',
    validateEcm: '/api/File/ValidateEcmFile',
    validateTcm: '/api/File/ValidateTcmFile',
    create: '/api/admin/ECUProfile/Baseline',
    delete: '/api/admin/ECUProfile/Baseline/',
    downloadSecret: '/api/web-application/operation/secret/password',
  },
  loginTimeoutMs: 60000,
  downloadTimeoutMs: 60000,
  deleteTimeoutMs: 90000,
  attempts: 3,
  testTimeoutMs: 540000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    listed:
      '5.1 В разделе "BASELINE PROFILES" страницы Cal ID сразу отображается новый профиль с введённым именем.',
  },
};
