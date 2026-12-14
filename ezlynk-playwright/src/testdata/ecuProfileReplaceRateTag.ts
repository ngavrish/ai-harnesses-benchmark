import { createRunName } from './runData.js';

const CASE_ID = 'AA-900537-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста; задаётся фикстурой перед подготовкой. */
const repeat = { index: 0 };

/**
 * Читает обязательную переменную окружения.
 * @param name Имя переменной.
 * @returns Значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Данные кейса AA-900537-001: новый профиль замены наследует рейт-тег и его описание. */
export const ECU_PROFILE_REPLACE_RATE_TAG = {
  caseId: CASE_ID,
  title: 'Новый профиль наследует рейт-тег и его описание',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  repeat,
  templateProfileName: 'AAT-REAL ECMTCM public',
  binarySourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя своей копии исходного профиля с меткой прогона и номером повтора. */
  get sourceName(): string {
    return createRunName(`AA-900537 source r${repeat.index}`);
  },
  /** Имя нового профиля замены (шаг "4. Adjust profile info") с меткой прогона и номером повтора. */
  get newName(): string {
    return createRunName(`AA-900537 new r${repeat.index}`);
  },
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}}. */
  get testPassword(): string {
    return readRequiredEnv('TEST_PASSWORD');
  },
  rateKey: 'Rate',
  rateTag: 'Unrated',
  rateDescription: 'AAT-REAL Unrated description',
  files: {
    ecm: {
      name: 'F1112C67E.bin',
      calibrationBlock: /^\s*ECM calibration file\s*$/i,
      uploadBlock: /^\s*ECM binary file\s*$/i,
      validatePath: '/api/File/ValidateEcmFile',
    },
    tcm: {
      name: 'F1112C67T.bin',
      calibrationBlock: /^\s*TCM calibration file\s*$/i,
      uploadBlock: /^\s*TCM binary file\s*$/i,
      validatePath: '/api/File/ValidateTcmFile',
    },
  },
  oemNo: /^\s*No\s*$/,
  checkedClass: /\bchecked\b/,
  options: { replace: 'Replace profile', delete: 'Delete' },
  infoTab: /^\s*info\s*$/i,
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    configuration: /^\s*3\. Select configuration\s*$/i,
    adjust: /^\s*4\. Adjust profile info\s*$/i,
    releaseNotes: /^\s*5\. Add release notes\s*$/i,
    confirm: /^\s*6\. Confirm replacement\s*$/i,
  },
  confirmWith: /^\s*with\s*$/i,
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  /**
   * Адрес стенда из окружения.
   * @returns Базовый адрес AA web.
   */
  readBaseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  api: {
    passwordSecret: '/api/web-application/operation/secret/password',
    /**
     * Строит путь API замены профиля новым профилем.
     * @param sourceId Идентификатор исходного профиля.
     * @returns Путь POST-запроса замены.
     */
    buildReplaceNewPath(sourceId: number): string {
      return `/api/ECUProfile/${sourceId}/Replacement/New`;
    },
  },
  routes: {
    /**
     * Строит адрес вкладки "BINARIES & CONFIGURATIONS" public-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildFiles(id: number): string {
      return `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/files`;
    },
  },
  fileTransferTimeoutMs: 150_000,
  testTimeoutMs: 480_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    replacedModal: '1.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '2.1 Модальное окно закрывается.',
    rateInherited:
      '3.1 В поле "Rate" отображаются тот же рейт-тег "Unrated" и то же описание "AAT-REAL Unrated description", что у исходного профиля.',
  },
};
