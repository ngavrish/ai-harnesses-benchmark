import { SharedWithMeEmptyPage } from '../pages/SharedWithMeEmptyPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { SHARED_WITH_ME_EMPTY as data } from './sharedWithMeEmpty.w5.js';

/**
 * Фикстура кейса AA-900839-001: до теста (Preconditions) готовит нового подтверждённого техника,
 * которому никто не расшарил профили, и открывает "Sharing To Techs"; после теста (Cleanup) удаляет
 * письма подтверждения из ящика. Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  sharedWithMeEmptyPage: SharedWithMeEmptyPage;
}>({
  /**
   * Готовит страницу "Sharing To Techs" техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  sharedWithMeEmptyPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const sharingPage = new SharedWithMeEmptyPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await sharingPage.prepareCase();
      await use(sharingPage);
    } finally {
      await sharingPage.cleanCase();
    }
  },
});
