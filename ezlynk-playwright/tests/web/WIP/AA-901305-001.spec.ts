import { CloudPidsRestrictedSidePanelPage } from '../../../src/pages/CloudPidsRestrictedSidePanelPage.w3.js';
import { CLOUD_PIDS_RESTRICTED_SIDE_PANEL } from '../../../src/testdata/cloudPidsRestrictedSidePanel.w3.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedSidePanelFixtures.w3.js';

/**
 * AA-901305-001. Боковая панель Restricted-конфигурации показывает её данные и позволяет править
 * "Available to" и "Private comments".
 * Expected results:
 * 1.1 На боковой панели отображается версия.
 * 1.2 Отображается имя.
 * 1.3 Отображается размер.
 * 1.4 Отображается поле "Contains".
 * 1.5 Отображается "Modified at".
 * 1.6 Отображается поле "Available to".
 * 1.7 Отображается поле "Private comments".
 * 2.1 Поля "Available to" и "Private comments" можно редактировать на боковой панели.
 * Preconditions (фикстура): вход администратором, тестовая Restricted-конфигурация варианта
 * с зафиксированными исходными значениями, вкладка "RESTRICTED".
 * Cleanup (фикстура): исходные значения "Available to" и "Private comments" вводятся на боковой
 * панели (только через UI).
 */
test(
  CLOUD_PIDS_RESTRICTED_SIDE_PANEL.title,
  CLOUD_PIDS_RESTRICTED_SIDE_PANEL.metadata,
  CloudPidsRestrictedSidePanelPage.checkSidePanel,
);
