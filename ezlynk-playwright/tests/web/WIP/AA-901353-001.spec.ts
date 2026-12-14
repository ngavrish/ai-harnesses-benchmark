import { AdminEmployeeMenuPage } from '../../../src/pages/AdminEmployeeMenuPage.js';
import { ADMIN_EMPLOYEE_MENU } from '../../../src/testdata/adminEmployeeMenu.js';
import { test } from '../../../src/testdata/adminEmployeeMenuFixtures.js';

/**
 * AA-901353-001. В меню эмплои администратора есть "Firmware Versions", "Recovery Requests", "Support Logs" и "User Information".
 * Expected results:
 * 1.1 В меню есть раздел "Firmware Versions".
 * 1.2 В меню есть раздел "Recovery Requests".
 * 1.3 В меню есть раздел "Support Logs".
 * 2.1 В группе "Settings" есть пункт "User Information".
 * Preconditions (фикстура): вход эмплои администратора (SUPPORT_EMAIL), стартовая страница "Firmware Versions".
 * Cleanup: данные не изменяются; очистка не требуется.
 */
test(
  ADMIN_EMPLOYEE_MENU.title,
  ADMIN_EMPLOYEE_MENU.metadata,
  AdminEmployeeMenuPage.checkMenuSections,
);
