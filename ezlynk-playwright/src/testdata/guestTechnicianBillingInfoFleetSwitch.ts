import { GUEST_TECHNICIAN_FLEET_SWITCH } from './guestTechnicianFleetSwitch.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900065-011';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900065-011-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Гостевые аккаунты не удаляются, поэтому каждому прогону нужен новый логин; метка отличается от
 * AA-900065-001…010, чтобы прогоны соседних кейсов не пересекались.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900065-011-r${repeat}${suffix}`);
}

/** Данные кейса AA-900065-011: с "Billing Info" портала техника 9dot переключает на портал флит-менеджера. */
export const GUEST_TECHNICIAN_BILLING_INFO_FLEET_SWITCH = {
  ...GUEST_TECHNICIAN_FLEET_SWITCH,
  caseId: CASE_ID,
  title: 'Со страницы Billing Info портала техника доступно переключение на портал флит-менеджера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900065-011-r<повтор>[-N]-<метка прогона> ' +
          'вместо {{MAIL_LOCAL}}+aa900065@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, ' +
          'а гостевые аккаунты не удаляются; после 9dot "Technician" стенд открывает "Customers", поэтому ' +
          'стартовая страница "Billing Info" открывается через меню профиля в верхнем меню → "Billing info".',
      },
    ],
  },
  buildEmail,
  /** Число входов с кодом "не подтверждён", после которых ссылка "Confirm login" открывается повторно. */
  unconfirmedLoginAttempts: 5,
  /** Коды ответа входа: успешный вход и неподтверждённый логин. */
  loginCodes: { ok: 'OK', unconfirmed: '401.0.6' },
  /** Адрес пункта "Billing info" меню профиля. */
  billingInfoRoute: '/wp/billingInfo',
  /** Адрес страницы "Billing Info" портала техника. */
  billingInfoUrl: /\/wp\/billingInfo(\?|$)/,
  /** Тексты меню профиля в верхнем меню портала техника. */
  profileTexts: {
    /** Пункт меню профиля, открывающий "Billing Info". */
    billingInfo: 'Billing info',
  },
};
