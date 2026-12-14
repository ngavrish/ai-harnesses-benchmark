import { readRunTag } from './runData.js';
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

const CASE_ID = 'AA-900515-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/**
 * Данные кейса AA-900515-001: замена расшаренного технику B профиля существующим профилем
 * оставляет исходный профиль у владельца и убирает его у получателя.
 */
export const ECU_PROFILE_REPLACE_SHARED = {
  caseId: CASE_ID,
  title: 'Замена расшаренного профиля оставляет его у владельца и убирает у получателя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'BIN-файлов кейса на стенде нет: исходный профиль и профиль замены — public-копии ' +
          '"AAT-REAL ECMTCM public" (исходный перемещён в папку кейса). На стенде шаг 3 визарда ' +
          'замены расшаренного профиля — "Assign tiers to technicians", подтверждение — шаг 5.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  runLabel,
  calId: CAL_ID,
  templateProfileName: 'AAT-REAL ECMTCM public',
  /** Имя компании техника-получателя B в записи вкладки "TECH-TO-TECH SHARING". */
  recipientCompanyName: 'AAT-ECU Tech B',
  /**
   * Email техника-получателя B читается только из окружения.
   * @returns Значение TECH_B_EMAIL.
   */
  get recipientEmail(): string {
    return readRequiredEnv('TECH_B_EMAIL');
  },
  /**
   * Имя папки кейса в корне Cal ID.
   * @returns "AA-900515 folder <метка прогона>-r<N>".
   */
  get folderName(): string {
    return `AA-900515 folder ${runLabel.suffix}`;
  },
  /**
   * Имя исходного профиля в папке кейса.
   * @returns "AA-900515 source <метка прогона>-r<N>".
   */
  get sourceName(): string {
    return `AA-900515 source ${runLabel.suffix}`;
  },
  /**
   * Имя профиля замены в корне Cal ID.
   * @returns "AA-900515 replacement <метка прогона>-r<N>".
   */
  get replacementName(): string {
    return `AA-900515 replacement ${runLabel.suffix}`;
  },
  rateTag: 'Unrated',
  addUses: '2',
  options: { replace: 'Replace profile' },
  buttons: { next: 'Next', confirm: 'Confirm', ok: 'OK' },
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    select: /^\s*2\. Select replacement profile\s*$/i,
    tiers: /^\s*3\. Assign tiers to technicians\s*$/i,
    notes: /^\s*4\. Add release notes\s*$/i,
    confirm: /^\s*\d+\. Confirm replacement\s*$/i,
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  /** Класс выбранной строки списка "Replace with" и отмеченной строки дерева "3. SELECT PROFILES". */
  pickedClass: /\bcheck\b/,
  checkedClass: /(^|\s)_checked(\s|$)/,
  /** Вкладка "TECH-TO-TECH SHARING (N)" профиля; N — число шар. */
  sharingTab: /^\s*TECH-TO-TECH SHARING \((\d+)\)\s*$/i,
  stopSharing: {
    unshareLink: 'Unshare',
    modalTitle: /^\s*STOP SHARING ECU PROFILE\s*$/i,
    button: 'Stop sharing',
  },
  routes: {
    /**
     * Формирует путь папки кейса в корне Cal ID.
     * @param folderId — Идентификатор папки.
     * @returns Путь страницы папки.
     */
    buildFolder: (folderId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`,
    /**
     * Формирует путь вкладки "TECH-TO-TECH SHARING" public-профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildSharing: (id: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/sharing`,
  },
  api: {
    list: `/api/ECUProfile/list/public/${CAL_ID}`,
    /**
     * Формирует путь замены профиля существующим.
     * @param sourceId — Идентификатор исходного профиля.
     * @param replacementId — Идентификатор профиля замены.
     * @returns Путь запроса.
     */
    buildReplacement: (sourceId: number, replacementId: number): string =>
      `/api/ECUProfile/${sourceId}/Replacement/${replacementId}`,
    /**
     * Формирует путь отмены шары профиля технику ("Stop sharing").
     * @param id — Идентификатор профиля.
     * @returns Путь запроса без параметра companyId.
     */
    buildShares: (id: number): string => `/api/ECUProfile/list/${id}/shares`,
  },
  /** Ответы стенда на копирование, публикацию, замену и списки бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Сколько проходов уборки профилей кейса по имени выполнить до отказа. */
  cleanupPasses: 3,
  /** Таймаут теста: две сессии, два профиля с публикацией, папка, шара, замена и уборка. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmStep: '1.1 Открывается шаг "Confirm replacement".',
    replaced: '2.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '3.1 Модальное окно закрывается.',
    ownerFolder: '4.1 Исходный профиль по-прежнему отображается в той же папке владельца.',
    recipientRemoved: '5.1 Исходный расшаренный профиль отсутствует у техника-получателя.',
  },
};
