/** Общие данные визарда "Rename configuration" техника A. */
export const CONFIGURATION_RENAME_WIZARD = {
  renameOption: 'Rename',
  wizardTitle: 'Rename configuration',
  selectors: {
    /** Пункт раскрытого меню 3dot. */
    menuItem: 'app-context-menu-item',
    /** Название пункта меню. */
    menuItemTitle: '.title',
    /** Содержимое модального окна. */
    modal: '.modal-adaptive-content-holder',
    /** Заголовок модального окна. */
    modalTitle: 'app-modal-title .title',
    /** Поле имени конфигурации в визарде. */
    nameInput: 'input[formcontrolname="name"]',
    /** Кнопка "Cancel" окна. */
    cancelButton: 'app-button[test-id$="_cancel"]',
    /** Кнопка "Rename" (сохранение) окна. */
    submitButton: 'app-button[test-id$="_submit"]',
  },
};
