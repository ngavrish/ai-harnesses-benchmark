import { createRunName } from './runData.js';

const CASE_ID = 'AA-900532-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста; задаётся фикстурой перед подготовкой и входит в имена сущностей. */
const repeat = { index: 0 };

/**
 * Данные кейса AA-900532-001: замена расшаренного технику B профиля на вновь созданный оставляет
 * исходный профиль в папке владельца и убирает его у получателя.
 */
export const ECU_PROFILE_REPLACE_NEW_SHARED = {
  caseId: CASE_ID,
  title:
    'При замене на вновь созданный профиль исходный профиль остаётся на месте у владельца и исчезает у получателя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'BIN-файлов кейса на стенде нет: исходный профиль — public-копия "AAT-REAL ECMTCM public", ' +
          'перемещённая в папку кейса; в визард замены загружается ECM-файл F1112C67E.bin, ' +
          'скачанный с "AAT-REAL ECMTCM 1".',
      },
    ],
  },
  repeat,
  calId: CAL_ID,
  templateProfileName: 'AAT-REAL ECMTCM public',
  /**
   * Email техника-получателя B читается только из окружения.
   * @returns Значение TECH_B_EMAIL.
   */
  get recipientEmail(): string {
    const value = process.env.TECH_B_EMAIL;
    if (!value) throw new Error('Не задана переменная окружения TECH_B_EMAIL');
    return value;
  },
  /**
   * Имя папки кейса в корне Cal ID.
   * @returns "AA-900532 folder r<N> <метка прогона>".
   */
  get folderName(): string {
    return createRunName(`AA-900532 folder r${repeat.index}`);
  },
  /**
   * Имя исходного профиля в папке кейса.
   * @returns "AA-900532 source r<N> <метка прогона>".
   */
  get sourceName(): string {
    return createRunName(`AA-900532 source r${repeat.index}`);
  },
  rateTag: 'Unrated',
  addUses: '2',
  options: { replace: 'Replace profile' },
  buttons: { next: 'Next', confirm: 'Confirm', ok: 'OK' },
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    info: /^\s*3\. Adjust profile info\s*$/i,
    notes: /^\s*4\. Add release notes\s*$/i,
    confirm: /^\s*5\. Confirm replacement\s*$/i,
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  checkedClass: /(^|\s)_checked(\s|$)/,
  routes: {
    /**
     * Формирует путь файлов профиля-источника ECM-файла.
     * @param id — Идентификатор профиля.
     * @returns Путь вкладки "BINARIES & CONFIGURATIONS".
     */
    buildFiles: (id: number): string => `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/files`,
  },
  api: {
    /**
     * Формирует путь замены профиля на вновь созданный.
     * @param sourceId — Идентификатор исходного профиля.
     * @returns Путь запроса.
     */
    buildReplacement: (sourceId: number): string => `/api/ECUProfile/${sourceId}/Replacement/New`,
    /**
     * Формирует путь полного списка профилей корня раздела Cal ID.
     * @param section — Раздел ECU Profiles: public или draft.
     * @returns Путь запроса с параметрами UI и take=100.
     */
    buildSectionList: (section: 'public' | 'draft'): string =>
      `/api/ECUProfile/list/${section}/${CAL_ID}?owner=3&source=3&take=100&skip=0`,
  },
  /** Ответы стенда на копирование, публикацию, замену и списки бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Таймаут теста: две сессии, профиль с публикацией, папка, шара, файл, замена и уборка. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    replaced: '1.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '2.1 Модальное окно закрывается.',
    ownerFolder:
      '3.1 Исходный профиль по-прежнему отображается в той же вложенной папке владельца.',
    recipientRemoved: '4.1 Исходный расшаренный профиль отсутствует у техника-получателя.',
  },
};
