import { FleetEmployeeReloginPage } from '../pages/FleetEmployeeReloginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { FLEET_EMPLOYEE_RELOGIN as data } from './fleetEmployeeRelogin.js';

/**
 * Фикстура кейса AA-900016-002: до теста (Preconditions) готовит флит-менеджера кейса и его эмплои,
 * принявшего приглашение, выбирает эмплои портал флит-менеджера и выходит с сохранением cookie SignHistory;
 * после теста (Cleanup) закрывает меню 9dot, выходит из аккаунта и удаляет письма кейса.
 */
export const test = defineTest.extend<{
  fleetEmployeeReloginPage: FleetEmployeeReloginPage;
}>({
  /**
   * Готовит страницу входа эмплои кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письма.
   */
  fleetEmployeeReloginPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const reloginPage = new FleetEmployeeReloginPage(page, data.readEnv('WEB_BASE_URL'));
    reloginPage.repeat = info.repeatEachIndex + info.retry * 100;
    try {
      await reloginPage.prepareCase();
      await use(reloginPage);
    } finally {
      // Cleanup без возврата в портал техника: закрыть 9dot, выйти, удалить письма кейса.
      await reloginPage.cleanUpSession();
    }
  },
});
