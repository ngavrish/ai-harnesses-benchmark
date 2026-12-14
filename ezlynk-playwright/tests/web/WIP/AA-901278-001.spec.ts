import { CloudPidsRestrictedCreateValidPage } from '../../../src/pages/CloudPidsRestrictedCreateValidPage.w2.js';
import { CLOUD_PIDS_RESTRICTED_CREATE_VALID } from '../../../src/testdata/cloudPidsRestrictedCreateValid.w2.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedCreateValidFixtures.w2.js';

/**
 * AA-901278-001. Создание Restricted-конфигурации с действительным архивом предзаполняет
 * версию и имя и запускает обработку.
 * Expected results:
 * 2.1 Поле "VERSION" предзаполнено номером, на 1 большим последней версии Restricted-конфигураций
 * (0, если Restricted-конфигураций ещё нет).
 * 2.2 Пустое поле "CONFIGURATION NAME" предзаполняется именем загруженного файла.
 * 5.1 Новая конфигурация поступает в обработку.
 * 5.2 "Available to" и "Private comments" равны значениям, указанным в визарде создания.
 * Preconditions (фикстура): вход администратором, вкладка "RESTRICTED", логин "Available to"
 * принят стендом, остатки прошлых прогонов удалены.
 * Cleanup (фикстура): удаление созданной Restricted-конфигурации вместе с загруженным архивом.
 */
test(
  CLOUD_PIDS_RESTRICTED_CREATE_VALID.title,
  CLOUD_PIDS_RESTRICTED_CREATE_VALID.metadata,
  CloudPidsRestrictedCreateValidPage.checkRestrictedConfigurationCreation,
);
