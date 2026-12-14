import { AdminReplaceMapTreeAdmin } from '../pages/AdminReplaceMapTreeAdmin.w7.js';
import { AdminReplaceMapTreePage } from '../pages/AdminReplaceMapTreePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { ADMIN_REPLACE_MAP_TREE as data } from './adminReplaceMapTree.w7.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900682-001. Preconditions: администратор (отдельный контекст) создаёт свою default
 * ECM-конфигурацию и перепривязывает к ней Cal ID R672350BCA; техник A создаёт public- и draft-профиль из
 * ECM-файла "AAT-REAL RAM 4MB" на этой конфигурации; администратор заменяет конфигурацию файлом, в котором
 * мапа "Main quantity EOM0" переименована.
 * Cleanup: закрыть ECU Editor без сохранения, удалить профили, вернуть Cal ID исходной конфигурации,
 * удалить свою.
 */
export const test = defineTest.extend<{
  adminReplaceMapTreePage: AdminReplaceMapTreePage;
}>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Сведения о тесте: срок теста.
   */
  adminReplaceMapTreePage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const adminContext = await browser.newContext({ acceptDownloads: true });
    const admin = new AdminReplaceMapTreeAdmin(await adminContext.newPage(), browser);
    const casePage = new AdminReplaceMapTreePage(page, admin);
    let prepareError: unknown;
    try {
      await admin.logIn();
      await admin.saveSourceFiles();
      await casePage.saveSourceBinary();
      await admin.createOwnConfiguration();
      await casePage.createProfile('public');
      await casePage.createProfile('draft');
      await admin.replaceOwnConfiguration();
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
          await admin.deleteOwnConfiguration();
        },
        () => adminContext.close(),
      ]);
    }
  },
});
