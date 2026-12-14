import { createRunEmail, createRunName } from './runData.js';

const CASE_ID = 'AA-901128-001';

/** Данные кейса AA-901128-001: страница подтверждения формы CCPA без кнопки "Back". */
export const CCPA_CONFIRMATION_NO_BACK = {
  caseId: CASE_ID,
  title:
    'Страница подтверждения после отправки формы показывает текст о возврате в приложение и не содержит кнопки "Back"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** "Name" из данных кейса с меткой прогона (поле ограничено 60 символами). */
  name: createRunName('AA-901128 name'),
  /** "Email" заявки: plus-адрес общего ящика с меткой кейса и прогона. */
  email: createRunEmail('aa901128'),
  /** Подпись кнопки отправки формы. */
  submitButton: 'Submit',
  /** Адрес API создания заявки CCPA. */
  submitApiPath: '/api/ccpa',
  /** Заголовок и текст страницы подтверждения из пункта 1.1. */
  confirmation: {
    title:
      'DO NOT SELL OR SHARE MY PERSONAL INFORMATION AND LIMIT THE USE OF SENSITIVE INFORMATION',
    message:
      'Your request has been submitted. You can now return to the application you were using.',
  },
  /** Видимые кнопки и ссылки страницы ("Back", возврат в портал) — для пункта 1.2. */
  navigationSelector:
    'a:visible, button:visible, app-button:visible, [role="button"]:visible, [role="link"]:visible',
  expected: {
    titleAndMessage:
      '1.1 Отображаются заголовок "DO NOT SELL OR SHARE MY PERSONAL INFORMATION AND LIMIT THE USE OF SENSITIVE INFORMATION" и текст "Your request has been submitted. You can now return to the application you were using.".',
    noBackButton: '1.2 Кнопки "Back" и ссылок для возврата в портал на странице нет.',
  },
};
