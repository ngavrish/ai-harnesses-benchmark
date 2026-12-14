import { SupportFirmwareCommentsPage } from '../../../src/pages/SupportFirmwareCommentsPage.w4.js';
import { SUPPORT_FIRMWARE_COMMENTS } from '../../../src/testdata/supportFirmwareComments.w4.js';
import { test } from '../../../src/testdata/supportFirmwareCommentsFixtures.w4.js';

/**
 * AA-901372-001. Эмплои администратора просматривает и редактирует список прошивок так же, как администратор.
 * Expected results:
 * 1.1 Список и боковая панель отображаются так же, как у администратора.
 * 3.1 Изменения сохраняются и отображаются так же, как у администратора.
 * Preconditions (фикстура): вход эмплои администратора (SUPPORT_EMAIL), стартовая страница "Firmware Versions",
 * тестовая прошивка варианта и её исходный PRIVATE COMMENTS; администратор (ADMIN_EMAIL) — во втором контексте.
 * Cleanup (фикстура, finally): ввести и сохранить исходное значение PRIVATE COMMENTS.
 */
test(
  SUPPORT_FIRMWARE_COMMENTS.title,
  SUPPORT_FIRMWARE_COMMENTS.metadata,
  SupportFirmwareCommentsPage.checkFirmwareLikeAdmin,
);
