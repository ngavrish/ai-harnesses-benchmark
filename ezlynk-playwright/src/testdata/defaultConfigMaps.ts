import { createRunName } from './runData.js';
import { type ConfigModule, SWITCH_CUSTOM_CONFIG } from './switchCustomConfig.js';

const CASE_ID = 'AA-900706-001';
const CAL_ID = SWITCH_CUSTOM_CONFIG.calId;

/** Номер повтора теста в имени профиля кейса; задаётся фикстурой перед подготовкой. */
const repeat = { index: 0 };

/**
 * Данные кейса AA-900706-001: выбор default-конфигурации ECM через 3dot строки профиля →
 * "Switch configuration" оставляет в ECU Editor только default-мапы ("ECM MAPS" и "TCM MAPS").
 * Локаторы и API окна "Switch configuration" — общие с кейсом AA-900496-001.
 */
export const DEFAULT_CONFIG_MAPS = {
  caseId: CASE_ID,
  title: 'При выборе default-конфигурации доступны только default-мапы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL AA-900675 copy" — общий профиль стенда, и он уже стоит на Default ECM. Профиль кейса — его ' +
          'черновая копия с меткой прогона; в Preconditions ECM копии переводится на "AAT-REAL Extended ECM" ' +
          '(через 3dot строки → "Switch configuration"), чтобы шаг 3 менял конфигурацию. Cleanup возвращает ' +
          'записанные конфигурации и удаляет копию.',
      },
    ],
  },
  readEnv: SWITCH_CUSTOM_CONFIG.readEnv,
  repeat,
  calId: CAL_ID,
  /** Собственный draft-профиль из данных кейса (только копируется). */
  sourceProfileName: 'AAT-REAL AA-900675 copy',
  /**
   * Имя профиля кейса — черновой копии исходного профиля.
   * @returns "AA-900706 copy r<N> <метка прогона>".
   */
  get profileName(): string {
    return createRunName(`AA-900706 copy r${repeat.index}`);
  },
  /** Модули профиля в порядке списков окна "Switch configuration". */
  modules: ['ECM', 'TCM'] as ConfigModule[],
  configs: {
    /** Default-конфигурация ECM, выбираемая на шаге 3. */
    defaultEcm: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
    /** Extended-конфигурация ECM из данных кейса: на неё профиль переводится в Preconditions. */
    extendedEcm: 'AAT-REAL Extended ECM',
    /** Тип конфигурации в API профиля после шага 4. */
    defaultType: 'Default',
  },
  /** Суффикс test-id строки default-конфигурации в списке модуля. */
  defaultTestIdSuffix: '_default-config',
  menu: {
    switchConfiguration: 'Switch configuration',
    openInEditor: 'Open in Editor',
    copy: 'Copy',
    delete: 'Delete',
  },
  buttons: { create: 'Create', ok: 'OK', delete: 'Delete' },
  routes: {
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /**
     * Формирует путь вкладки "INFO" draft-профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь вкладки.
     */
    buildDraftInfo: (id: number): string =>
      `/wp/ecuProfile/list/draft/${CAL_ID}/profile/${id}/info`,
    buildEditor: SWITCH_CUSTOM_CONFIG.routes.buildEditor,
  },
  api: {
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    /** Параметры списка, как у UI, но с большой страницей: профили других прогонов не вытесняют нужные. */
    listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0',
    copyName: SWITCH_CUSTOM_CONFIG.api.copyName,
    copyProfile: SWITCH_CUSTOM_CONFIG.api.copyProfile,
    deleteItems: '/api/ecuProfileItems/delete',
    buildProfile: SWITCH_CUSTOM_CONFIG.api.buildProfile,
  },
  /** Заголовки деревьев карт ECU Editor. */
  editorHeaders: SWITCH_CUSTOM_CONFIG.editorHeaders,
  /** Число деревьев карт ECU Editor на default ECM и TCM: "ECM MAPS" и "TCM MAPS". */
  defaultTreeCount: 2,
  buildExactPattern: SWITCH_CUSTOM_CONFIG.buildExactPattern,
  checkedClass: SWITCH_CUSTOM_CONFIG.checkedClass,
  uncheckedClass: SWITCH_CUSTOM_CONFIG.uncheckedClass,
  tickOpacity: SWITCH_CUSTOM_CONFIG.tickOpacity,
  switchModalTitle: SWITCH_CUSTOM_CONFIG.switchModalTitle,
  slowResponseTimeoutMs: SWITCH_CUSTOM_CONFIG.slowResponseTimeoutMs,
  editorLoadTimeoutMs: SWITCH_CUSTOM_CONFIG.editorLoadTimeoutMs,
  /** Таймаут теста: копирование, три переключения, ECU Editor и уборка. */
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Switch configuration".',
    modal: '2.1 Открывается модальное окно "Switch configuration".',
    checked: '3.1 Выбранный вариант отмечен иконкой галочки.',
    closed: '4.1 Модальное окно закрывается.',
    maps: '5.1 Доступны только default-мапы.',
  },
};
