import { ADMIN_LOGIN_FIRMWARE, type AdminLoginFirmwareData } from './adminLoginFirmware.js';
import { SUPPORT_LOGIN_FIRMWARE } from './supportLoginFirmware.js';

const CASE_ID = 'AA-900018-004';

/**
 * Данные кейса AA-900018-004: вход сотрудника поддержки в браузере с историей входа (ранее вошёл и вышел
 * кнопкой выхода) открывает "Firmware Versions". Учётная запись — как у AA-900018-002, Precondition с
 * историей входа — как у AA-900018-003; экран и ожидаемые результаты — те же, что у AA-900018-001.
 */
export const SUPPORT_RELOGIN_FIRMWARE: AdminLoginFirmwareData = {
  caseId: CASE_ID,
  title:
    'Авторизация сотрудника поддержки в браузере с историей входа открывает "Firmware Versions" без иконки 9dot',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Адрес стенда и учётная запись сотрудника поддержки ({{SUPPORT_EMAIL}}, {{SUPPORT_PASSWORD}}) — из окружения. */
  get credentials() {
    return SUPPORT_LOGIN_FIRMWARE.credentials;
  },
  routes: ADMIN_LOGIN_FIRMWARE.routes,
  texts: ADMIN_LOGIN_FIRMWARE.texts,
  accountCreationItems: ADMIN_LOGIN_FIRMWARE.accountCreationItems,
  pageTimeoutMs: ADMIN_LOGIN_FIRMWARE.pageTimeoutMs,
  testTimeoutMs: ADMIN_LOGIN_FIRMWARE.testTimeoutMs,
  /** Пункты Expected results кейса AA-900018-004 (совпадают с AA-900018-001). */
  expected: ADMIN_LOGIN_FIRMWARE.expected,
};
