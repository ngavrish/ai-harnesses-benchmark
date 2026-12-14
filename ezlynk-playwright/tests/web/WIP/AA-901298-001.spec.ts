import { CloudPidsRestrictedEditBusyPage } from '../../../src/pages/CloudPidsRestrictedEditBusyPage.w4.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_BUSY } from '../../../src/testdata/cloudPidsRestrictedEditBusy.w4.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedEditBusyFixtures.w4.js';

/**
 * AA-901298-001. Редактирование Restricted-конфигурации во время применения другой показывает
 * окно "Configuration cannot be applied".
 * Expected results:
 * 3.1 Отображается всплывающее окно "Configuration cannot be applied".
 * Preconditions (фикстура): вход администратором, тестовая конфигурация с зафиксированными
 * полями (создаётся при отсутствии), ни одна конфигурация не в обработке, вкладка RESTRICTED.
 * Cleanup (фикстура): ожидание окончания применения, удаление конфигурации шага 1, возврат
 * зафиксированных полей тестовой конфигурации через Edit, если они изменились.
 */
test(
  CLOUD_PIDS_RESTRICTED_EDIT_BUSY.title,
  CLOUD_PIDS_RESTRICTED_EDIT_BUSY.metadata,
  CloudPidsRestrictedEditBusyPage.checkEditWhileApplying,
);
