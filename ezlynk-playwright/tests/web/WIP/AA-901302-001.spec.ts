import { CloudPidsRestrictedSearchPage } from '../../../src/pages/CloudPidsRestrictedSearchPage.w2.js';
import { CLOUD_PIDS_RESTRICTED_SEARCH } from '../../../src/testdata/cloudPidsRestrictedSearch.w2.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedSearchFixtures.w2.js';

/**
 * AA-901302-001. Поиск "Search by configuration name or version" оставляет только
 * Restricted-конфигурации с введённым значением в "Name" или "Version".
 * Expected results:
 * 1.1 В списке отображаются только Restricted-конфигурации, у которых поле "Version" или "Name"
 * содержит введённое значение, в том числе первая конфигурация; вторая конфигурация не отображается.
 * 2.1 В списке отображаются только Restricted-конфигурации, у которых поле "Version" или "Name"
 * содержит введённое значение, в том числе первая конфигурация; вторая конфигурация не отображается.
 * 3.1 В списке снова отображаются обе конфигурации.
 * Preconditions (фикстура): вход администратором, две тестовые Restricted-конфигурации
 * с непересекающимися "Name" и "Version", вкладка "RESTRICTED".
 * Cleanup: данные не изменяются, очистка не требуется.
 */
test(
  CLOUD_PIDS_RESTRICTED_SEARCH.title,
  CLOUD_PIDS_RESTRICTED_SEARCH.metadata,
  CloudPidsRestrictedSearchPage.checkSearchByNameOrVersion,
);
