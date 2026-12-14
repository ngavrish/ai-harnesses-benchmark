import { CloudPidsRestrictedDownloadDeletePage } from '../../../src/pages/CloudPidsRestrictedDownloadDeletePage.w4.js';
import { CLOUD_PIDS_RESTRICTED_DOWNLOAD_DELETE } from '../../../src/testdata/cloudPidsRestrictedDownloadDelete.w4.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedDownloadDeleteFixtures.w4.js';

/**
 * AA-901304-001. Скачивание отдельной Restricted-конфигурации и её удаление через модальное окно
 * "Confirm configuration removal".
 * Expected results:
 * 1.1 Браузер скачивает файл конфигурации "AA-901304 restricted config".
 * 1.2 Конфигурация остаётся в списке вкладки "RESTRICTED".
 * 2.1 Открывается модальное окно "Confirm configuration removal".
 * 3.1 Модальное окно "Confirm configuration removal" закрывается.
 * 3.2 Конфигурация "AA-901304 restricted config" больше не отображается в списке вкладки
 * "RESTRICTED".
 * 3.3 Остальные конфигурации на вкладке "RESTRICTED" остаются в списке.
 * Preconditions (фикстура): вход администратором, конфигурация кейса (PREP-NEW-1304) создаётся
 * мастером "Add configuration" с меткой варианта, на вкладке есть другие конфигурации.
 * Cleanup (фикстура): удаление скачанного файла; конфигурация кейса удаляется, если тест не дошёл
 * до шага 3.
 */
test(
  CLOUD_PIDS_RESTRICTED_DOWNLOAD_DELETE.title,
  CLOUD_PIDS_RESTRICTED_DOWNLOAD_DELETE.metadata,
  CloudPidsRestrictedDownloadDeletePage.checkDownloadAndDelete,
);
