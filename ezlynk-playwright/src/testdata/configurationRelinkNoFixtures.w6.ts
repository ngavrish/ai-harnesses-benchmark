import { ConfigurationRelinkNoPage } from '../pages/ConfigurationRelinkNoPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { CONFIGURATION_RELINK_NO as data } from './configurationRelinkNo.js';

/**
 * Фикстура кейса AA-901188-001: вход администратором, страница "AAT-ADM Config A", окно "1. LINK CAL IDS"
 * с полем подтверждения релинка F_SHELBY_1114_5LA. Cleanup: "Cancel" (данные не меняются).
 */
export const test = defineTest.extend<{
  configurationRelinkNoPage: ConfigurationRelinkNoPage;
}>({
  /**
   * Готовит окно "Link Cal IDs" с полем подтверждения релинка и закрывает мастер после теста.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationRelinkNoPage: async ({ page, browser }, use, info) => {
    // Вход и загрузка списка конфигураций на медленном стенде занимают до нескольких минут.
    info.setTimeout(data.testTimeoutMs);
    const configurationPage = new ConfigurationRelinkNoPage(page, browser);
    try {
      await configurationPage.prepareCase();
      await use(configurationPage);
    } finally {
      // Cleanup кейса: "Cancel" открытого окна; своих сущностей тест не создаёт.
      await configurationPage.closeWizard();
    }
  },
});
