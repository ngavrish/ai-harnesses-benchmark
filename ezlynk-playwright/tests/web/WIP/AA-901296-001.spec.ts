import { CloudPidsRestrictedApplyErrorPage } from '../../../src/pages/CloudPidsRestrictedApplyErrorPage.w3.js';
import { CLOUD_PIDS_RESTRICTED_APPLY_ERROR } from '../../../src/testdata/cloudPidsRestrictedApplyError.w3.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedApplyErrorFixtures.w3.js';

/**
 * AA-901296-001. Редактирование Restricted-конфигурации с недопустимым файлом показывает
 * "Configuration failed to apply: {name}".
 * Expected results:
 * 2.1 Изменения не применяются.
 * 2.2 Вверху страницы отображается уведомление "Configuration failed to apply: {name}" с текстом
 * "Please try again.", где {name} — название конфигурации.
 * Preconditions (фикстура): вход администратором, тестовая Restricted-конфигурация (мастер
 * "Add configuration"), вкладка "RESTRICTED".
 * Test data: "AA-901296.7z" — действительный 7z из двух файлов с одинаковым именем.
 * Cleanup (фикстура): уведомление об ошибке скрывается, тестовая конфигурация удаляется.
 */
test(
  CLOUD_PIDS_RESTRICTED_APPLY_ERROR.title,
  CLOUD_PIDS_RESTRICTED_APPLY_ERROR.metadata,
  CloudPidsRestrictedApplyErrorPage.checkEditFailedToApply,
);
