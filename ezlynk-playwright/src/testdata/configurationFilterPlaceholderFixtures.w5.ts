import { ConfigurationFilterPlaceholderPage } from '../pages/ConfigurationFilterPlaceholderPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { CONFIGURATION_FILTER_PLACEHOLDER as data } from './configurationFilterPlaceholder.w5.js';

/**
 * Фикстура кейса AA-900628-001: до теста (Preconditions) готовит свежего подтверждённого техника,
 * открывает "Configurations" и выбирает Module = TCM; после теста (Cleanup) сбрасывает фильтры
 * "Type" и "Module" крестиками и удаляет письма подтверждения логина.
 */
export const test = defineTest.extend<{
  configurationFilterPlaceholderPage: ConfigurationFilterPlaceholderPage;
}>({
  /**
   * Готовит страницу "Configurations" техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  configurationFilterPlaceholderPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const configurationsPage = new ConfigurationFilterPlaceholderPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    try {
      await configurationsPage.prepareCase();
      await use(configurationsPage);
    } finally {
      await configurationsPage.cleanCase();
    }
  },
});
