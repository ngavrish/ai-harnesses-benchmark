import { AdminReplaceApplyingUpdatesAdmin } from '../pages/AdminReplaceApplyingUpdatesAdmin.js';
import { AdminReplaceApplyingUpdatesPage } from '../pages/AdminReplaceApplyingUpdatesPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_REPLACE_APPLYING_UPDATES as data } from './adminReplaceApplyingUpdates.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900679-001. Preconditions: администратор (отдельный контекст) создаёт свою default
 * ECM-конфигурацию из CSV общей конфигурации, перепривязывает к ней Cal ID R672350BCA и остаётся на её
 * странице; техник A создаёт DRAFT-профиль profile_1 из ECM-файла "AAT-REAL RAM 4MB" на этой конфигурации и
 * остаётся на странице "ECU Profiles".
 * Cleanup: закрыть ECU Editor и удалить profile_1, вернуть Cal ID исходной конфигурации, удалить свою.
 */
export const test = defineTest.extend<{
  adminReplaceApplyingUpdatesPage: AdminReplaceApplyingUpdatesPage;
}>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Сведения о тесте: срок теста.
   */
  adminReplaceApplyingUpdatesPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const adminContext = await browser.newContext({ acceptDownloads: true });
    const admin = new AdminReplaceApplyingUpdatesAdmin(await adminContext.newPage(), browser);
    const casePage = new AdminReplaceApplyingUpdatesPage(page, admin);
    let prepareError: unknown;
    try {
      await admin.logIn();
      await admin.saveSourceFiles();
      await casePage.saveSourceBinary();
      await admin.createOwnConfiguration();
      await casePage.createProfileFromBinary();
      await use(casePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => casePage.cleanUp(),
        async () => {
          await admin.restoreCalIdLink();
          await admin.deleteOwnConfigurations();
        },
        () => adminContext.close(),
      ]);
    }
  },
});
