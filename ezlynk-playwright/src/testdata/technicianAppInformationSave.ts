const CASE_ID = 'AA-900789-001';

/**
 * Данные кейса AA-900789-001: "Save" закрывает страницу редактирования Technician App Information
 * и применяет новое "Name displayed". "Name displayed" — общая настройка учётки TECH_A, поэтому
 * тест помечен @serial, а исходное значение возвращается в Cleanup.
 */
export const TECHNICIAN_APP_INFORMATION_SAVE = {
  caseId: CASE_ID,
  title: 'Сохранение закрывает страницу редактирования и применяет изменения @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  newName: 'AA-900789 name',
  /** Имя техника A по умолчанию: восстанавливается, если прошлый прогон оставил новое значение. */
  defaultName: 'autotester',
  routes: {
    settings: '/wp/settings/technician-app-information',
    settingsEdit: '/wp/settings/technician-app-information/edit',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdownOpened: '1.1 Открывается дропдаун с опцией "Edit information".',
    editPageOpened: '2.1 Открывается страница редактирования.',
    editPageClosed: '4.1 Страница редактирования закрывается.',
    nameApplied: '4.2 В блоке "OVERVIEW" в "Name displayed" отображается "AA-900789 name".',
  },
};
