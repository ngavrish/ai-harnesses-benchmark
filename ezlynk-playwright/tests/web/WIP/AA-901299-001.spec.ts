import { CloudPidsRestrictedScrollPage } from '../../../src/pages/CloudPidsRestrictedScrollPage.w2.js';
import { CLOUD_PIDS_RESTRICTED_SCROLL } from '../../../src/testdata/cloudPidsRestrictedScroll.w2.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedScrollFixtures.w2.js';

/**
 * AA-901299-001. Прокрутка списка Restricted-конфигураций подгружает записи без потерь,
 * дублей и смены порядка.
 * Expected results:
 * 1.1 Прокрутка меняет видимый диапазон списка без потери, дублирования или изменения порядка
 * существующих записей.
 * Preconditions (фикстура): вход администратором, записей больше одной порции подгрузки,
 * вкладка "RESTRICTED".
 * Cleanup: данные не изменяются, очистка не требуется.
 */
test(
  CLOUD_PIDS_RESTRICTED_SCROLL.title,
  CLOUD_PIDS_RESTRICTED_SCROLL.metadata,
  CloudPidsRestrictedScrollPage.checkRestrictedListScroll,
);
