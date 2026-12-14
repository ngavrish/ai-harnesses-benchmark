import { ADMIN_LOGIN_FIRMWARE, type AdminLoginFirmwareData } from './adminLoginFirmware.js';

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900018-002';

/**
 * Данные кейса AA-900018-002: вход сотрудника поддержки в новом браузере открывает "Firmware Versions".
 * Экран и ожидаемые результаты те же, что у администратора (AA-900018-001), отличается учётная запись.
 */
export const SUPPORT_LOGIN_FIRMWARE: AdminLoginFirmwareData = {
  caseId: CASE_ID,
  title:
    'Авторизация сотрудника поддержки в новом браузере открывает "Firmware Versions" без иконки 9dot',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Адрес стенда и учётная запись сотрудника поддержки ({{SUPPORT_EMAIL}}, {{SUPPORT_PASSWORD}}) — из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('SUPPORT_EMAIL'),
      password: readRequiredEnv('SUPPORT_PASSWORD'),
    };
  },
  routes: ADMIN_LOGIN_FIRMWARE.routes,
  texts: ADMIN_LOGIN_FIRMWARE.texts,
  accountCreationItems: ADMIN_LOGIN_FIRMWARE.accountCreationItems,
  pageTimeoutMs: ADMIN_LOGIN_FIRMWARE.pageTimeoutMs,
  testTimeoutMs: ADMIN_LOGIN_FIRMWARE.testTimeoutMs,
  /** Пункты Expected results кейса AA-900018-002 (совпадают с AA-900018-001). */
  expected: ADMIN_LOGIN_FIRMWARE.expected,
};
