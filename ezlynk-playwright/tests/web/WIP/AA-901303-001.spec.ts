import { CloudPidsRestrictedBulkDownloadPage } from '../../../src/pages/CloudPidsRestrictedBulkDownloadPage.w1.js';
import { CLOUD_PIDS_RESTRICTED_BULK_DOWNLOAD } from '../../../src/testdata/cloudPidsRestrictedBulkDownload.w1.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedBulkDownloadFixtures.w1.js';

/**
 * AA-901303-001. Массовое скачивание выбранных Restricted-конфигураций загружает архив
 * с этими конфигурациями.
 * Expected results:
 * 1.1 Обе строки отмечены; в панели фильтров отображается счётчик "Selected: 2", иконки
 * скачивания и удаления становятся активными.
 * 2.1 Начинается скачивание архива.
 * 3.1 Архив содержит файлы двух выбранных Restricted-конфигураций и не содержит файлов
 * невыбранных конфигураций.
 * Preconditions (фикстура): вход администратором, три Restricted-конфигурации кейса
 * (две выбираются, третья нет), вкладка "RESTRICTED".
 * Cleanup (фикстура): закрыть окно "REQUEST COMPLETE", снять отметки, удалить скачанный архив.
 */
test(
  CLOUD_PIDS_RESTRICTED_BULK_DOWNLOAD.title,
  CLOUD_PIDS_RESTRICTED_BULK_DOWNLOAD.metadata,
  CloudPidsRestrictedBulkDownloadPage.checkSelectedArchiveDownload,
);
