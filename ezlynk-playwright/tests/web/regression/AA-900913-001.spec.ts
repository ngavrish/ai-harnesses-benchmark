import { AutoLynkRemoveReceiveOnlyPage } from '../../../src/pages/AutoLynkRemoveReceiveOnlyPage.js';
import { AUTO_LYNK_REMOVE_RECEIVE_ONLY } from '../../../src/testdata/autoLynkRemoveReceiveOnly.js';
import { test } from '../../../src/testdata/autoLynkRemoveReceiveOnlyFixtures.js';

/**
 * AA-900913-001. Техник A удаляет из "QUEUE" запись VIN 1FT7W2BT0BEA99005 с планом "Receive Only"
 * (3dot → "Remove from the queue" → "Remove" в окне "CONFIRM REMOVAL").
 * Expected results: 1.1 дропдаун с опцией "Remove from the queue"; 2.1 окно "CONFIRM REMOVAL"
 * с предупреждением; 3.1 запись удалена; 3.2 на баланс возвращено 2 токена.
 */
test(
  AUTO_LYNK_REMOVE_RECEIVE_ONLY.title,
  AUTO_LYNK_REMOVE_RECEIVE_ONLY.metadata,
  AutoLynkRemoveReceiveOnlyPage.checkReceiveOnlyRemoval,
);
