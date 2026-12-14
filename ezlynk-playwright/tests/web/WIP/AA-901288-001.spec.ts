import { CloudPidsRestrictedEditValidPage } from '../../../src/pages/CloudPidsRestrictedEditValidPage.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_VALID } from '../../../src/testdata/cloudPidsRestrictedEditValid.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedEditValidFixtures.js';

/**
 * AA-901288-001. Редактирование Restricted-конфигурации с действительным архивом обновляет
 * значения и "Modified at".
 * Expected results:
 * 1.1 Открывается дропдаун с опцией "Edit".
 * 2.1 Поле версии недоступно для редактирования.
 * 2.2 "Configuration name", "Available to" и "Private comments" предзаполнены существующими значениями.
 * 5.1 Изменённые значения полей равны значениям, отправленным в визарде редактирования.
 * 5.2 Поскольку файл изменился, начинается обработка конфигурации.
 * 5.3 "Modified at" изменяется по сравнению со значением, записанным до редактирования.
 * Preconditions (фикстура): вход администратором, тестовая Restricted-конфигурация с зафиксированными
 * значениями (создаётся визардом "Add configuration"), вкладка "RESTRICTED".
 * Cleanup (фикстура): возврат исходного архива и значений через "Edit", удаление тестовой конфигурации.
 */
test(
  CLOUD_PIDS_RESTRICTED_EDIT_VALID.title,
  CLOUD_PIDS_RESTRICTED_EDIT_VALID.metadata,
  CloudPidsRestrictedEditValidPage.checkRestrictedConfigurationEdit,
);
