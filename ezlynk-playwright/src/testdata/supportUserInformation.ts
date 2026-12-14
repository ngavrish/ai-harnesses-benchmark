const CASE_ID = 'AA-901368-001';

/** Значения полей окна "USER INFORMATION": имя и телефон в международном формате (+<код><цифры>). */
export type SupportUserInformationValues = { name: string; phone: string };

/**
 * Данные кейса AA-901368-001: эмплои администратора меняет имя и телефон в окне "USER INFORMATION".
 * Учётная запись SUPPORT общая для стенда — тест помечен @serial, исходные значения возвращаются в Cleanup.
 */
export const SUPPORT_USER_INFORMATION = {
  caseId: CASE_ID,
  title: 'Изменённые имя и телефон эмплои администратора в "USER INFORMATION" сохраняются @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Группа главного меню и её пункт, открывающий окно. */
  settingsGroup: 'Settings',
  settingsItem: 'User Information',
  /** Подписи кнопок окна. */
  saveButton: 'Save',
  /** Новые значения кейса (шаг 1). */
  newValues: { name: 'AA-901368 support', phone: '+12025550168' } as SupportUserInformationValues,
  /**
   * Значения учётной записи на стенде до кейса: подставляются в Cleanup, если прерванный прогон
   * оставил в окне значения кейса вместо исходных.
   */
  standValues: { name: 'AAT-SUP One', phone: '' } as SupportUserInformationValues,
  /** Запрос сохранения окна. */
  saveRequest: { method: 'PUT', path: '/api/admin/adminEmployee/me' },
  /** Пункт 2.1 — финальная проверка сценария. */
  expected: '2.1 После сохранения в окне отображаются новые имя и телефон.',
};
