import { NEW_USER_PORTAL_CHOOSER } from './newUserPortalChooser.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900050-002';

/**
 * Строит Email техника кейса: {{MAIL_LOCAL}}+aa900050-tech-r<повтор>[-N]-<метка прогона> на домене ящика IMAP
 * (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP — та же подстановка, что в AA-900050-001).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900050-tech-r${repeat}${suffix}`);
}

/** Данные кейса AA-900050-002: первый вход техника в новом профиле браузера открывает выбор портала. */
export const TECHNICIAN_PORTAL_CHOOSER = {
  caseId: CASE_ID,
  title: 'Первый вход в браузере техника открывает страницу выбора портала',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин техника регистрируется на адресе MAIL_IMAP_USER с меткой +aa900050-tech-r<повтор>[-N]-<метка прогона>; ' +
          'стенд сам не открывает "Fill in to complete the registration" после "Access now", ' +
          'форма открывается по её адресу /wp/technician/create.',
      },
    ],
  },
  buildEmail,
  readEnv: NEW_USER_PORTAL_CHOOSER.readEnv,
  /** Таймаут теста: регистрация, письмо по IMAP, регистрация техника, выход и вход. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  routes: {
    onboarding: '/wp/onboarding',
    technicianCreate: '/wp/technician/create',
    customers: '/wp/customers',
    login: '/account/login',
  },
  loginCodes: { ok: 'OK' },
  roles: { technician: 'technician', guest: 'technicianGuest' },
  /** Значения формы "Fill in to complete the registration"; "Send replies to" — Email кейса. */
  form: {
    name: 'AA-900050 tech',
    phone: '+12025550150',
  },
  texts: {
    logOut: 'Log out',
    gotIt: 'Got it!',
  },
  /** Пункты Expected results (те же, что в AA-900050-001); номер пункта входит в название шага. */
  expected: NEW_USER_PORTAL_CHOOSER.expected,
};
