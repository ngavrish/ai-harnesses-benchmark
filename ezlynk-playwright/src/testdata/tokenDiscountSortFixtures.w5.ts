import { TokenDiscountSortPage } from '../pages/TokenDiscountSortPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { TOKEN_DISCOUNT_SORT as data } from './tokenDiscountSort.js';

/**
 * Фикстура кейса AA-901347-001: Preconditions до теста и Cleanup (вернуть сортировку по порогу
 * по возрастанию, удалить только добавленные строки) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{ tokenDiscountSortPage: TokenDiscountSortPage }>({
  /**
   * Готовит вкладку "TOKENS SETTINGS" с тремя базовыми скидками; после теста возвращает
   * сортировку, удаляет добавленные этим прогоном строки и проверяет их отсутствие.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  tokenDiscountSortPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sortPage = new TokenDiscountSortPage(page);
    let prepareError: unknown;
    try {
      await sortPage.prepareCase();
      await use(sortPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => sortPage.restoreSort(),
        () => sortPage.deleteAddedDiscounts(),
        () => sortPage.checkAddedDiscountsDeleted(),
      ]);
    }
  },
});
