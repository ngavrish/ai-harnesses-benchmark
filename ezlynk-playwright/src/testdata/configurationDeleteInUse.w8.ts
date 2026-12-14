import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900666-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900666 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900666 Custom ECM r${attempt}`);
}

/**
 * Формирует имя своей черновой копии профиля, использующей конфигурацию кейса.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900666 copy r<N> <метка прогона>".
 */
function buildCopyName(attempt: number): string {
  return createRunName(`AA-900666 copy r${attempt}`);
}

/** Данные кейса AA-900666-001: используемую профилем конфигурацию нельзя удалить. */
export const CONFIGURATION_DELETE_IN_USE = {
  caseId: CASE_ID,
  title: 'Конфигурацию, используемую ECU-профилем, шарой или копией, нельзя удалить',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM" и "AAT-REAL AA-900675 copy", а общие данные менять нельзя: ' +
          'Preconditions создают свою Custom ECM-конфигурацию ("Add configuration", sample_config.csv) и ' +
          'черновую копию "AAT-REAL pub 5" с меткой прогона, переключают ECM копии на свою конфигурацию ' +
          'и открывают страницу конфигурации — всё через UI. Cleanup удаляет только свои копию и ' +
          'конфигурацию этого прогона по id через UI.',
      },
    ],
  },
  buildCustomConfigName,
  buildCopyName,
  /** Идентификатор публичного профиля "AAT-REAL pub 5" техника A — источник своей копии. */
  templateProfileId: 38298,
  deleteOption: 'Delete',
  inUseTitle: 'Configuration is in use',
  okButton: 'OK',
  /** Заголовок окна удаления профиля ("DELETE 1 ITEM" через CSS uppercase). */
  deleteProfileModalTitle: /^\s*Delete 1 item\s*$/i,
  selectors: {
    /** Ссылка "Configurations" бокового меню (не хлебная крошка с тем же адресом). */
    sidebarConfigurationsLink: 'a.sidebar-item[href="/wp/ecuMapConfigs"]',
    /** Окно удаления ECU-профиля. */
    deleteProfileModal: 'app-delete-ecu-item-modal',
    /** Пункт раскрытого меню 3dot. */
    menuItem: 'app-context-menu-item',
    /** Название пункта меню. */
    menuItemTitle: '.title',
    /** Информационное окно ("Configuration is in use"). */
    infoModal: 'app-info-modal',
    /** Окно подтверждения удаления ("Delete this configuration?"). */
    deleteModal: 'app-delete-modal',
    /** Заголовок модального окна. */
    modalTitle: 'app-modal-title .title',
    /** Кнопка окна. */
    button: 'app-button',
    /** Кнопка 3dot на вкладке INFO профиля. */
    profileMenuButton: 'app-ecu-profile-context-menu .dropdown-icon',
    /** Поле имени окна копирования профиля. */
    copyNameInput: 'input[formcontrolname="name"]',
    /** Чекбокс "Open in editor" окна копирования профиля. */
    openInEditorCheckbox: 'app-check-box.open-in-editor',
    /** Блоки вкладки "BINARIES & CONFIGURATIONS". */
    filesTabPanel: 'app-container.container-ecu-profile-files > app-panel',
    /** Заголовок блока. */
    panelHeader: 'app-panel-header',
    /** Кнопка 3dot блока "PROFILE CONFIGURATION". */
    panelMenuButton: 'app-panel-action-bar app-context-menu .dropdown-icon',
    /** Шаг окна "Switch configuration". */
    switchModalStep: 'app-switch-ecu-map-config-modal app-modal-wizard-step',
    /** Список конфигураций модуля в окне "Switch configuration". */
    switchConfigList: 'app-ecu-profile-map-configs > .config',
    /** Бейдж модуля списка ("ECM", "TCM"). */
    switchConfigBadge: '.head app-badge',
    /** Строка конфигурации в списке модуля. */
    switchConfigRow: '.list-item._config',
    /** Имя конфигурации в строке. */
    switchConfigName: '.list-item__config-name',
  },
  api: {
    /** DELETE /api/ecuMapConfigs/<id>. */
    deleteConfig: /^\/api\/ecuMapConfigs\/\d+$/i,
    /** DELETE /api/ecuProfileItems/delete — удаление ECU-профиля. */
    deleteProfileItems: '/api/ecuProfileItems/delete',
  },
  /** Таймаут теста: создание конфигурации визардом, копия, переключение, удаление копии и конфигурации. */
  testTimeoutMs: 420_000,
  /** Пункты Expected results 1.1 и 2.1; пункт 3.1 приходит фикстурой expectedResult. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Delete".',
    rejected:
      '2.1 Удаление используемой конфигурации недоступно или отклонено; конфигурация не удаляется.',
  },
};
