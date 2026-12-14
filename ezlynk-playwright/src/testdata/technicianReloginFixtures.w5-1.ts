import { TechnicianReloginPage } from '../pages/TechnicianReloginPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { TECHNICIAN_RELOGIN as data } from './technicianRelogin.w5.js';

/**
 * Фикстура кейса AA-900015-001: до теста (Preconditions) готовит подтверждённого техника кейса,
 * выбирает портал техника и выходит из аккаунта с сохранением cookie SignHistory;
 * после теста (Cleanup) закрывает меню 9dot, выходит из аккаунта и удаляет письма подтверждения.
 */
export const test = defineTest.extend<{
  technicianReloginPage: TechnicianReloginPage;
}>({
  /**
   * Готовит страницу входа техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  technicianReloginPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const reloginPage = new TechnicianReloginPage(page, data.readEnv('WEB_BASE_URL'));
    reloginPage.repeat = info.repeatEachIndex + info.retry * 100;
    try {
      await reloginPage.prepareCase();
      await use(reloginPage);
    } finally {
      await reloginPage.cleanUpCase();
    }
  },
});
