import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900346-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Данные кейса AA-900346-001: "Perform file corrections" на вкладке файлов сохраняет выбранное состояние. */
export const ECU_PROFILE_FILES_CORRECTIONS = {
  caseId: CASE_ID,
  title: 'Чекбокс "Perform file corrections" сохраняет выбранное состояние',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  buildExactText,
  /** Профиль стенда, с вкладки файлов которого скачивается ECM-файл для визарда. */
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Собственный draft-профиль техника A, создаваемый в Preconditions, с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900346 profile');
  },
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  ecmFile: {
    name: 'F1112C67E.bin',
    uploadBlock: /^\s*ECM binary file\s*$/i,
    validatePath: '/api/File/ValidateEcmFile',
  },
  oemNo: /^\s*No\s*$/,
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  /** Вкладки профиля и раздела; заглавные буквы рисует CSS. */
  filesTab: /^\s*binaries & configurations\s*$/i,
  publicTab: /^\s*public\b/i,
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  correctionsLabel: /^\s*Perform file corrections\s*$/,
  /** Префикс test-id строки профиля в списке Cal ID; за ним идёт id профиля. */
  profileRowIdPrefix: 'ecu_profile_id_',
  menu: { delete: 'Delete' },
  deleteButton: 'Delete',
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  routes: {
    publicRoot: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
  },
  /** Задержка app-button: клик по только что показанной кнопке в течение этого времени теряется. */
  buttonClickDelayMs: 300,
  /** Догрузка порций списка Cal ID прокруткой колёсиком. */
  maxListPortions: 10,
  listScrollAttempts: 3,
  lazyWheelPx: 2000,
  listPortionTimeoutMs: 12000,
  folderOpenAttempts: 2,
  /** Окно, которым стенд сообщает, что не успел ответить; скачивание тогда повторяется. */
  requestNotCompleted: /^\s*Request not completed\s*$/i,
  downloadAttempts: 3,
  listTimeoutMs: 60000,
  infoTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Скачивание, проверка файлов, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    switchOn: '1.1 Чекбокс отображается установленным.',
    switchOff: '2.1 Чекбокс отображается снятым.',
  },
};
