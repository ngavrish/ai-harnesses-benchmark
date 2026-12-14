import { AdminEmployeeFirmwareStartPage } from '../../../src/pages/AdminEmployeeFirmwareStartPage.w3.js';
import { ADMIN_EMPLOYEE_FIRMWARE_START } from '../../../src/testdata/adminEmployeeFirmwareStart.w3.js';
import { test } from '../../../src/testdata/adminEmployeeFirmwareStartFixtures.w3.js';

/**
 * AA-901352-001. Вход сотрудника поддержки с доступом "Full" по умолчанию открывает
 * страницу "Firmware Versions" на вкладке "AUTO AGENT 3".
 * Expected results: 1.1 — проверки в AdminEmployeeFirmwareStartPage.
 * Preconditions и Cleanup — в фикстуре adminEmployeeFirmwareStartFixtures.
 */
test(
  ADMIN_EMPLOYEE_FIRMWARE_START.title,
  ADMIN_EMPLOYEE_FIRMWARE_START.metadata,
  AdminEmployeeFirmwareStartPage.checkAdminEmployeeFirmwareStart,
);
