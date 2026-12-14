import { AppsVersionDeletePage } from '../../../src/pages/AppsVersionDeletePage.w4.js';
import { APPS_VERSION_DELETE } from '../../../src/testdata/appsVersionDelete.w4.js';
import { test } from '../../../src/testdata/appsVersionDeleteFixtures.w4.js';

/**
 * AA-901319-001. Администратор AA удаляет тестовую версию "Test app" на вкладке "APPS".
 * Expected results:
 * 2.1 Появляется окно подтверждения; до подтверждения тестовая версия остаётся в списке.
 * 3.1 Тестовая версия удалена из списка.
 * Preconditions (фикстура): вход администратором, вкладка "APPS", версия-компаньон и тестовая версия
 * "Test app" созданы через "Add version" со сгенерированным APK.
 * Cleanup (фикстура): удаление через UI только версий этого запуска (компаньон, тестовая — если осталась).
 */
test(
  APPS_VERSION_DELETE.title,
  APPS_VERSION_DELETE.metadata,
  AppsVersionDeletePage.checkDeleteConfirmation,
);
