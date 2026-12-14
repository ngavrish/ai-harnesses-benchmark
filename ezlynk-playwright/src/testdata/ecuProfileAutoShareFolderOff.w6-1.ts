import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900288-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Имена папки и подпапки из текста кейса; на стенде к ним добавляется метка прогона. */
const CASE_FOLDER_NAME = 'AA-900288 folder';
const CASE_SUBFOLDER_NAME = 'AA-900288 subfolder';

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

/** Данные кейса AA-900288-001: выключение автошары папки меняет только её статус. */
export const ECU_PROFILE_AUTO_SHARE_FOLDER_OFF = {
  caseId: CASE_ID,
  title: 'Выключение автошары папки меняет только её статус',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  calId: CAL_ID,
  /** Имя папки "AA-900288 folder" с меткой прогона: воркеры и повторные прогоны не пересекаются. */
  get folderName(): string {
    return createRunName(CASE_FOLDER_NAME);
  },
  /** Имя подпапки "AA-900288 subfolder" с меткой прогона. */
  get subfolderName(): string {
    return createRunName(CASE_SUBFOLDER_NAME);
  },
  /**
   * Статусы столбца "Auto Share": в DOM строчные (" on"/" off"), заглавными их делает CSS.
   * "YES"/"NO" из текста кейса на стенде — "ON"/"OFF" (решение заказчика 07.12.2026).
   */
  autoShareOn: /^\s*on\s*$/i,
  autoShareOff: /^\s*off\s*$/i,
  modalTitle: /^\s*Auto Share Folder\s*$/i,
  radioOn: 'Auto share folder on',
  radioOff: 'Auto share folder off',
  doneButton: 'Done',
  createButton: 'Create',
  createFolderOption: 'Create folder',
  deleteOption: 'Delete',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  folderNamePlaceholder: 'Folder name',
  /** Класс выбранной радиокнопки. */
  checkedClass: /(^|\s)checked(\s|$)/,
  routes: {
    /** Корень Cal ID на вкладке PUBLIC; папки идут первыми, по имени по возрастанию "AA-9…" — в начале. */
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc`,
    /** Выбор портала после входа; стенд иногда теряет на нём нажатие "Access now". */
    onboarding: '/wp/onboarding',
    /** URL открытой подпапки. */
    subfolder: /\/folder\/\d+(\?|$)/,
  },
  /** Запросы, которые отправляет само приложение в ответ на действия в UI. */
  api: {
    /** GET порции содержимого Cal ID (таблица). */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    /** POST создания папки ("Create"). */
    createFolder: '/api/ecuProfileFolder',
    /** DELETE записей ("Delete" в окне предупреждения). */
    deleteItems: '/api/ecuProfileItems/delete',
    /** PUT включения/выключения автошары папки: /api/ecuProfileFolder/{id}/Generic?isGeneric=true|false. */
    folderGeneric: /^\/api\/ecuProfileFolder\/\d+\/Generic$/i,
  },
  /** Префикс test-id строки папки: ecu_folder_id_<id>. */
  folderRowIdPrefix: 'ecu_folder_id_',
  /** Прокрутка колёсиком над последней строкой ленивого списка, px. */
  lazyWheelPx: 2000,
  /** Сколько порций таблицы (по 15 строк) догружать прокруткой в поисках строки папки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать таблицу, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Сколько ждать порции таблицы: на стенде они приходят за 3–20 с. */
  listTimeoutMs: 60000,
  /** Тайм-аут загрузки страниц и входа в портал. */
  loginTimeoutMs: 60000,
  /** Вход на стенде бывает долгим (до двух попыток "Access now"); подготовка создаёт папку и подпапку. */
  testTimeoutMs: 360000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.3 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    toggleOff: '1.1 Тоггл отображает выключенное состояние.',
    modalClosed: '2.1 Модальное окно закрывается.',
    folderOff:
      '2.2 В строке папки отображается статус "NO" (на стенде "OFF", решение заказчика 07.12.2026).',
  },
};
