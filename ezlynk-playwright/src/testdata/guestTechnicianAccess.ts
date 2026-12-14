import { NEW_USER_PORTAL_CHOOSER } from './newUserPortalChooser.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900057-001';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900057-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Гостевой аккаунт техника по кейсу не удаляется, поэтому каждому прогону нужен новый логин
 * (вместо адресов +aa900057 и +aa900057-2 из кейса); письма стенда на MAIL_DOMAIN не доходят
 * до ящика IMAP — та же подстановка, что в AA-900050-001.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес пользователя кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900057-r${repeat}${suffix}`);
}

/** Данные кейса AA-900057-001: "Access now" в TECHNICIAN создаёт гостевой аккаунт техника. */
export const GUEST_TECHNICIAN_ACCESS = {
  caseId: CASE_ID,
  title: 'Выбор TECHNICIAN создаёт гостевой аккаунт техника при отсутствии технической роли',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Гостевой аккаунт не удаляется, поэтому логин кейса новый в каждом прогоне: адрес MAIL_IMAP_USER ' +
          'с меткой +aa900057-r<повтор>[-N]-<метка прогона>, регистрация и подтверждение в отдельном контексте браузера.',
      },
    ],
  },
  buildEmail,
  readEnv: NEW_USER_PORTAL_CHOOSER.readEnv,
  /** Таймаут теста: регистрация, письмо по IMAP, вход и создание гостевого аккаунта. */
  testTimeoutMs: 420_000,
  routes: {
    customers: '/wp/customers',
  },
  /** Адрес страницы выбора портала. */
  portalChooserUrl: NEW_USER_PORTAL_CHOOSER.portalChooserUrl,
  /** Адрес портала техника (список Customers). */
  technicianPortalUrl: /\/wp\/customers(?:[/?#]|$)/,
  /** Заголовок портала гостевого техника: " TECHNICIAN ". */
  technicianPortalTitle: /^\s*technician\b/i,
  /** Алиасы ролей аккаунтов пользователя (operation/info roleRealm.alias). */
  roles: {
    guest: 'technicianGuest',
    technicianRoles: ['technician', 'technicianGuest', 'technicianEmployee'],
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    portalChooser: NEW_USER_PORTAL_CHOOSER.expected.portalChooser,
    guestCreated: '4.1 Пользователю создаётся гостевой аккаунт техника.',
    technicianPortal: '4.2 Открывается портал техника.',
  },
};
