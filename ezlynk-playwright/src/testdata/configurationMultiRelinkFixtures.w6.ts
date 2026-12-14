import { ConfigurationMultiRelinkPage } from '../pages/ConfigurationMultiRelinkPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { CONFIGURATION_MULTI_RELINK as data } from './configurationMultiRelink.js';

/**
 * Фикстура кейса AA-901187-001: вход администратором и открытая страница "AAT-ADM Config A".
 * Cleanup: "Cancel" открытого окна "Link Cal IDs" (данные не меняются).
 */
export const test = defineTest.extend<{
  configurationMultiRelinkPage: ConfigurationMultiRelinkPage;
}>({
  /**
   * Готовит страницу конфигурации кейса и закрывает мастер после теста.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationMultiRelinkPage: async ({ page, browser }, use, info) => {
    // Вход и загрузка списка конфигураций на медленном стенде занимают до нескольких минут.
    info.setTimeout(data.testTimeoutMs);
    const configurationPage = new ConfigurationMultiRelinkPage(page, browser);
    try {
      await configurationPage.prepareCase();
      await use(configurationPage);
    } finally {
      // Cleanup кейса: "Cancel" открытого окна; своих сущностей тест не создаёт.
      await configurationPage.closeWizard();
    }
  },
});
