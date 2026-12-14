import { AutoLynkQueueScrollPage } from '../../../src/pages/AutoLynkQueueScrollPage.js';
import { AUTO_LYNK_QUEUE_SCROLL } from '../../../src/testdata/autoLynkQueueScroll.js';
import { test } from '../../../src/testdata/autoLynkQueueScrollFixtures.js';

/**
 * AA-900895-001. Техник A на вкладке "QUEUE" раздела "Auto Lynk", где записей больше, чем
 * помещается на экране, прокручивает список вниз до конца, затем обратно вверх.
 * Expected results: 1.1 прокрутка меняет видимую часть списка; записи не теряются,
 * не дублируются и не меняют порядок.
 */
test(
  AUTO_LYNK_QUEUE_SCROLL.title,
  AUTO_LYNK_QUEUE_SCROLL.metadata,
  AutoLynkQueueScrollPage.checkScrollIntegrity,
);
