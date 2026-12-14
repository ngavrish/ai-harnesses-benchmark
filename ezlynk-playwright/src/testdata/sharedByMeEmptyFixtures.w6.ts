import { SharedByMeEmptyPage } from '../pages/SharedByMeEmptyPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { SHARED_BY_ME_EMPTY as data } from './sharedByMeEmpty.w6.js';

/**
 * Фикстура кейса AA-900835-001: до теста (Preconditions) готовит нового подтверждённого техника без шар
 * и открывает "Sharing To Techs"; после теста (Cleanup) удаляет письма подтверждения из ящика.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  sharedByMeEmptyPage: SharedByMeEmptyPage;
}>({
  /**
   * Готовит страницу "Sharing To Techs" техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  sharedByMeEmptyPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const sharingPage = new SharedByMeEmptyPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await sharingPage.prepareCase();
      await use(sharingPage);
    } finally {
      await sharingPage.cleanCase();
    }
  },
});
