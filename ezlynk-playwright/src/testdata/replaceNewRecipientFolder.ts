import { createRunName } from './runData.js';

const CASE_ID = 'AA-900533-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста; задаётся фикстурой перед подготовкой и входит в имена сущностей. */
const repeat = { index: 0 };

/**
 * Строит имя сущности кейса с номером повтора и меткой прогона.
 * @param kind Вид сущности из кейса ("owner", "source", "new", "recipient").
 * @returns Имя вида "AA-900533 <вид> r<N> <метка прогона>".
 */
function createCaseName(kind: string): string {
  return createRunName(`AA-900533 ${kind} r${repeat.index}`);
}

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

/**
 * Данные кейса AA-900533-001: замена расшаренного профиля новым профилем ("Create a new profile");
 * новый профиль появляется рядом с исходным у владельца и на прежнем месте исходного у получателя.
 */
export const REPLACE_NEW_RECIPIENT_FOLDER = {
  caseId: CASE_ID,
  title: 'Новый профиль появляется рядом с исходным у владельца и на прежнем месте у получателя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Исходный public-профиль создан не визардом "Create ECU Profile", а Copy "AAT-REAL ECMTCM public" → ' +
          'Publish → Move в папку владельца; визард замены выполняется по кейсу с загрузкой скачанного F1112C67E.bin.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  repeat,
  calId: CAL_ID,
  templateProfileName: 'AAT-REAL ECMTCM public',
  binarySourceProfileName: 'AAT-REAL ECMTCM 1',
  ecmFileName: 'F1112C67E.bin',
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  /**
   * Пароль {{TEST_PASSWORD}} окна "Download confirmation".
   * @returns Значение TEST_PASSWORD.
   */
  get testPassword(): string {
    return readRequiredEnv('TEST_PASSWORD');
  },
  /**
   * Папка владельца "AA-900533 owner".
   * @returns Имя папки с меткой прогона.
   */
  get ownerFolderName(): string {
    return createCaseName('owner');
  },
  /**
   * Исходный public-профиль "AA-900533 source".
   * @returns Имя профиля с меткой прогона.
   */
  get sourceName(): string {
    return createCaseName('source');
  },
  /**
   * Новый профиль "AA-900533 new", вводимый на шаге "Adjust profile info".
   * @returns Имя профиля с меткой прогона.
   */
  get newName(): string {
    return createCaseName('new');
  },
  /**
   * Папка получателя "AA-900533 recipient".
   * @returns Имя папки с меткой прогона.
   */
  get recipientFolderName(): string {
    return createCaseName('recipient');
  },
  rateTag: 'Unrated',
  addUses: '1',
  options: { replace: 'Replace profile' },
  buttons: { next: 'Next', confirm: 'Confirm', ok: 'OK' },
  oemNo: /^\s*No\s*$/,
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    configuration: /^\s*3\. Select configuration\s*$/i,
    adjust: /^\s*4\. Adjust profile info\s*$/i,
    notes: /^\s*5\. Add release notes\s*$/i,
    confirm: /^\s*6\. Confirm replacement\s*$/i,
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  checkedClass: /(^|\s)_checked(\s|$)/,
  pickedClass: /\bcheck\b/,
  routes: {
    /**
     * Формирует путь вкладки "BINARIES & CONFIGURATIONS" public-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildFiles: (id: number): string => `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/files`,
  },
  api: {
    validateEcm: '/api/File/ValidateEcmFile',
    passwordSecret: '/api/web-application/operation/secret/password',
    /**
     * Формирует путь замены профиля новым профилем.
     * @param sourceId Идентификатор исходного профиля.
     * @returns Путь POST-запроса.
     */
    buildReplaceNew: (sourceId: number): string => `/api/ECUProfile/${sourceId}/Replacement/New`,
  },
  /** Ответы стенда на скачивание, проверку файла, публикацию и замену бывают дольше минуты. */
  slowResponseTimeoutMs: 150_000,
  /** Таймаут теста: две сессии, скачивание, папки, публикация, шара, замена и уборка. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    replaced: '1.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '2.1 Модальное окно закрывается.',
    ownerFolder:
      '3.1 Новый профиль "AA-900533 new" отображается в той же папке владельца ("AA-900533 owner"), что и исходный профиль "AA-900533 source".',
    recipientFolder:
      '4.1 Исходный профиль "AA-900533 source" отсутствует, а новый профиль "AA-900533 new" отображается в папке получателя "AA-900533 recipient", где до замены находился исходный профиль.',
  },
};
