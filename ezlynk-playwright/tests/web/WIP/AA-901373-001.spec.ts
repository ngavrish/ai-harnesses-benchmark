import { SupportAddFirmwarePage } from '../../../src/pages/SupportAddFirmwarePage.w3.js';
import { SUPPORT_ADD_FIRMWARE } from '../../../src/testdata/supportAddFirmware.w3.js';
import { test } from '../../../src/testdata/supportAddFirmwareFixtures.w3.js';

/**
 * AA-901373-001. Эмплои администратора добавляет прошивку через "Add firmware" так же, как администратор.
 * Expected results:
 * 6.1 В списке прошивок появляется созданная запись с переданными тестовыми значениями
 * ("FIRMWARE KEY" — "AA-901373 key", "HARDWARE TYPE" — Auto Agent 3).
 * Preconditions (фикстура): вход сотрудником поддержки на "Firmware Versions", роль adminEmployeeFull.
 * Test data: файл AA-901373-firmware.dat (AA3 принимает только .dat) с версией больше последней.
 * Cleanup: нет — созданная прошивка остаётся на стенде.
 */
test(
  SUPPORT_ADD_FIRMWARE.title,
  SUPPORT_ADD_FIRMWARE.metadata,
  SupportAddFirmwarePage.checkAddFirmwareLikeAdmin,
);
