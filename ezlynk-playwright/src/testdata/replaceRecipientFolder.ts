import { createRunName } from './runData.js';

const CASE_ID = 'AA-900516-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста; задаётся фикстурой перед подготовкой и входит в имена сущностей. */
const repeat = { index: 0 };

/**
 * Строит имя сущности кейса с номером повтора и меткой прогона.
 * @param kind Вид сущности ("source", "owner folder" и т. п.).
 * @returns Имя вида "AA-900516 <вид> r<N> <метка прогона>".
 */
function createCaseName(kind: string): string {
  return createRunName(`AA-900516 ${kind} r${repeat.index}`);
}

/**
 * Данные кейса AA-900516-001: существующий профиль замены остаётся в папке владельца и занимает
 * у получателя ту вложенную папку, где лежал исходный расшаренный профиль.
 */
export const REPLACE_RECIPIENT_FOLDER = {
  caseId: CASE_ID,
  title:
    'Существующий профиль замены сохраняет место владельца и занимает прежнее место у получателя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'BIN-файлов кейса на стенде нет: исходный профиль и профиль замены — public-копии ' +
          '"AAT-REAL ECMTCM public", перемещённые в разные папки техника A; вложенная папка ' +
          'получателя создана техником B, исходный профиль перемещён в неё через Move.',
      },
    ],
  },
  repeat,
  calId: CAL_ID,
  templateProfileName: 'AAT-REAL ECMTCM public',
  /**
   * Папка техника A с исходным профилем.
   * @returns Имя папки с меткой прогона.
   */
  get sourceFolderName(): string {
    return createCaseName('owner source folder');
  },
  /**
   * Другая папка техника A с профилем замены.
   * @returns Имя папки с меткой прогона.
   */
  get replacementFolderName(): string {
    return createCaseName('owner replacement folder');
  },
  /**
   * Вложенная папка техника B, куда перемещён исходный расшаренный профиль.
   * @returns Имя папки с меткой прогона.
   */
  get recipientFolderName(): string {
    return createCaseName('recipient folder');
  },
  /**
   * Исходный public-профиль техника A.
   * @returns Имя профиля с меткой прогона.
   */
  get sourceName(): string {
    return createCaseName('source');
  },
  /**
   * Существующий профиль замены техника A.
   * @returns Имя профиля с меткой прогона.
   */
  get replacementName(): string {
    return createCaseName('replacement');
  },
  rateTag: 'Unrated',
  addUses: '1',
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
  pickedClass: /\bcheck\b/,
  checkedClass: /(^|\s)_checked(\s|$)/,
  routes: {
    /**
     * Формирует путь папки в корне Cal ID.
     * @param folderId — Идентификатор папки.
     * @returns Путь страницы папки.
     */
    buildFolder: (folderId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`,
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
  },
  /** Ответы стенда на копирование, публикацию, замену и списки бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Сколько ждать, пока стенд применит замену у получателя, и интервал опроса. */
  recipientWaitMs: 120_000,
  recipientPollMs: 5_000,
  /** Таймаут теста: две сессии, две папки и два профиля с публикацией, шара, замена и уборка. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    replaced: '1.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '2.1 Модальное окно закрывается.',
    ownerFolder: '3.1 Профиль замены по-прежнему отображается в своей прежней папке владельца.',
    recipientFolder:
      '4.1 Исходный профиль отсутствует, а профиль замены отображается в той папке получателя, где до замены находился исходный профиль.',
  },
};
