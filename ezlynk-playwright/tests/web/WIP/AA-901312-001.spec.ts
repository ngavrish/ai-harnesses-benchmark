import { AppVersionsScrollPage } from '../../../src/pages/AppVersionsScrollPage.w1.js';
import { APP_VERSIONS_SCROLL } from '../../../src/testdata/appVersionsScroll.js';
import { test } from '../../../src/testdata/appVersionsScrollFixtures.w1.js';

/**
 * AA-901312-001. Администратор на вкладке "APPS" ("EZ LYNK Display" > "Software Versions")
 * прокручивает список версий приложения от первой до последней записи.
 * Expected results: 1.1 каждая запись становится доступной один раз без дублирования
 * и изменения порядка.
 * Preconditions (вход администратора, приложение с прокручиваемым списком, эталонный порядок)
 * — в фикстуре; Cleanup не требуется.
 */
test(
  APP_VERSIONS_SCROLL.title,
  APP_VERSIONS_SCROLL.metadata,
  AppVersionsScrollPage.checkScrollKeepsOrder,
);
