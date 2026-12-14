import { GuestRecoveryPhoneVerifyPage } from '../pages/GuestRecoveryPhoneVerifyPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_RECOVERY_PHONE_VERIFY as data } from './guestRecoveryPhoneVerify.js';

/**
 * Фикстура кейса AA-900075-002: до теста (Preconditions) регистрирует и подтверждает логин прогона,
 * создаёт гостевого техника кнопкой "Access now" и открывает "Fill in to complete the registration";
 * после теста (Cleanup) закрывает вкладку SMS-ящика и удаляет письма подтверждения, форму не отправляет.
 * Номер остаётся привязанным к логину прогона: следующий прогон берёт новый логин.
 */
export const test = defineTest.extend<{
  guestRecoveryPhoneVerifyPage: GuestRecoveryPhoneVerifyPage;
}>({
  /**
   * Готовит регистрационную форму гостевого техника и выполняет Cleanup после теста.
   * @param fixtures Браузерная страница теста.
   * @param use Выполняет тест с подготовленной страницей.
   * @param info Метаданные теста для увеличения таймаута на регистрацию, письмо и SMS.
   */
  guestRecoveryPhoneVerifyPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const formPage = new GuestRecoveryPhoneVerifyPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await formPage.prepareCase();
      await use(formPage);
    } finally {
      await formPage.cleanCase();
    }
  },
});
