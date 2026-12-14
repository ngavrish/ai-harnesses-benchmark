import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900333-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Вкладка раздела ECU Profiles, в которой лежит профиль. */
export type AutoShareFolder = 'public' | 'draft';

/**
 * Формирует регулярное выражение точного текста без учёта регистра и пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/** Данные кейса AA-900333-001: контрол "Auto Share with vehicles" отображается только у public ECU-профиля. */
export const ECU_PROFILE_AUTO_SHARE_PUBLIC_ONLY = {
  caseId: CASE_ID,
  title: 'Контрол "Auto Share with vehicles" отображается только у public ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Общий профиль "AAT-REAL pub 5" не переключается: подготовка копирует его в DRAFT с меткой прогона, ' +
          'публикует копию в корень PUBLIC Cal ID и включает у копии Auto Share; Cleanup удаляет копию.',
      },
    ],
  },
  calId: CAL_ID,
  /** Public-профиль с выключенной автошарой (общие данные стенда, только чтение). */
  publicOffProfileName: 'AAT-REAL ECMTCM public',
  /** Шаблон public-профиля с включённой автошарой: копируется, сам не меняется. */
  templateProfileName: 'AAT-REAL pub 5',
  /** Draft-профиль (общие данные стенда, только чтение). */
  draftProfileName: 'AAT-REAL AA-900675 copy',
  /**
   * Имя собственной public-копии "AAT-REAL pub 5" с меткой прогона.
   * @returns "AA-900333 pub 5 <метка прогона>".
   */
  get copyName(): string {
    return createRunName('AA-900333 pub 5');
  },
  /**
   * Подписи контрола: в DOM строчные (" off"/" on"), заглавными их делает CSS.
   * "NO"/"YES" из текста кейса на стенде — "OFF"/"ON" (решение заказчика 07.12.2026: верно поведение стенда).
   */
  autoShareOff: buildExactText('off'),
  autoShareOn: buildExactText('on'),
  /** Подпись поля вкладки INFO, по которой видно, что карточка профиля дорисована. */
  infoReadyLabel: /\bRate\b/,
  menu: { copy: 'Copy', publish: 'Publish', delete: 'Delete' },
  buttons: { next: 'Next', publish: 'Publish', delete: 'Delete', create: 'Create', ok: 'OK' },
  /** Префикс test-id строки профиля в списке: "ecu_profile_id_<id>". */
  profileRowIdPrefix: 'ecu_profile_id_',
  publishTitles: {
    selectFolder: buildExactText('1. Select folder to publish'),
    confirm: buildExactText('2. Confirm publishing'),
  },
  deleteModalTitle: buildExactText('Delete 1 item'),
  /** Класс выбранного узла дерева визарда "Publish". */
  selectedClass: /\bselected\b/,
  buildExactText,
  routes: {
    /**
     * Формирует путь папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param folder PUBLIC или DRAFT.
     * @returns Путь папки Cal ID.
     */
    buildFolder: (folder: AutoShareFolder): string => `/wp/ecuProfile/list/${folder}/${CAL_ID}`,
    /**
     * Формирует путь вкладки "INFO" профиля.
     * @param folder PUBLIC или DRAFT.
     * @param id Идентификатор профиля.
     * @returns Путь вкладки "INFO".
     */
    buildInfo: (folder: AutoShareFolder, id: number): string =>
      `/wp/ecuProfile/list/${folder}/${CAL_ID}/profile/${id}/info`,
  },
  api: {
    /** PUT, которым окно "Copy" запрашивает имя копии. */
    copyName: '/api/ECUProfile/CopyName',
    /** POST создания черновой копии профиля окном "Copy". */
    copyProfile: '/api/ECUProfile/Drafts',
    /**
     * Формирует путь публикации draft-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь API публикации.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
    /** PUT переключения автошары профиля: /api/ECUProfile/{id}/Generic?isGeneric=true. */
    generic: /^\/api\/ECUProfile\/\d+\/Generic$/i,
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Первая порция списка корня Cal ID на стенде приходит за 40–80 с. */
  listTimeoutMs: 300_000,
  /** Сколько ждать новой порции списка после одной прокрутки. */
  listPortionTimeoutMs: 100_000,
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 20,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько раз открывать папку заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  /** Сколько раз нажимать "Publish", если стенд отбросил клик. */
  publishClickAttempts: 3,
  /** Сколько ждать отправки запроса публикации после клика. */
  publishRequestTimeoutMs: 10_000,
  /** Задержка app-button между кликами по одной кнопке. */
  buttonClickDelayMs: 400,
  /** Копирование, публикация, переключение и удаление бывают дольше минуты. */
  slowResponseTimeoutMs: 240_000,
  /** Карточка INFO на медленном стенде. */
  infoTimeoutMs: 180_000,
  /** Вход, два списка, копия, публикация, три вкладки INFO и уборка. */
  testTimeoutMs: 900_000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 3.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    publicOff:
      '1.1 Контрол "Auto Share with vehicles" отображает кнопку "NO" (на стенде "OFF", решение заказчика 07.12.2026).',
    publicOn:
      '2.1 Контрол "Auto Share with vehicles" отображает кнопку "YES" (на стенде "ON", решение заказчика 07.12.2026).',
  },
};
