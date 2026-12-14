import { createRunName } from './runData.js';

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

const CASE_ID = 'AA-901228-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-901228-001: при создании профиля с Cal ID, удалённым из конфигурации блока
 * "PERFORM FILE CORRECTIONS PARAMETER", на шаге "3. Upload binary files" есть "Perform file corrections".
 */
export const WIZARD_CORRECTIONS_REMOVED_CAL_ID = {
  caseId: CASE_ID,
  title:
    'При создании профиля с Cal ID, удалённым из конфигурации, есть переключатель "Perform file corrections" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Учётные данные администратора AA и адрес стенда читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  adminAccountName: 'ADMIN_EMAIL',
  loginButtonText: 'Log in',
  /** Имя профиля "AA-901228 profile" в визарде (профиль не сохраняется) с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-901228 profile');
  },
  /** Имя копии файла конфигурации без записей Cal ID с меткой прогона (без расширения). */
  get newFileBaseName(): string {
    return createRunName('AA-901228 corrections');
  },
  fileMimeType: 'text/xml',
  /** Записи Cal ID в XML конфигурации блока (вместе с переводом строки) — удаляются из копии. */
  calIdRecordPattern: new RegExp(
    `[ \\t]*<calID\\b[^>]*>\\s*${CAL_ID}\\s*</calID>[ \\t]*(\\r?\\n)?`,
    'g',
  ),
  /** Запись Cal ID в активной конфигурации блока. */
  calIdPresencePattern: new RegExp(`<calID\\b[^>]*>\\s*${CAL_ID}\\s*</calID>`),
  admin: {
    pageTitle: 'ECU Profile Parameters',
    blockHeader: /^\s*Perform file corrections parameter\s*$/i,
    blockName: 'PERFORM FILE CORRECTIONS PARAMETER',
    submitButtonText: /^\s*Submit\s*$/,
  },
  newButtonOption: /^\s*Create ECU Profile\s*$/,
  oemQuestion: /^\s*Is this file OEM\?\s*$/,
  correctionsLabel: /^\s*Perform file corrections\s*$/,
  stepTitles: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
  },
  routes: {
    portal: '/wp/',
    fileCorrections: '/wp/administration/fileCorrections',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    fileInfo: '/api/admin/fileCorrections/file',
    configuration: '/api/admin/fileCorrections',
    /** Полный список корня PUBLIC Cal ID: таблица показывает только первую страницу. */
    publicProfiles: `/api/ECUProfile/list/public/${CAL_ID}?owner=3&source=3&take=500&skip=0`,
  },
  loginTimeoutMs: 60000,
  uploadTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    correctionsSwitch:
      '2.1 После загрузки файла под вопросом "Is this file OEM?" отображается переключатель "Perform file corrections".',
  },
};
