import { test as defineTest } from '../uiFixtures.w8-1.js';
import type { LoginPage } from '../pages/LoginPage.w8-1.js';
import { LOGIN_DATA } from './login.js';

export const test = defineTest.extend<{
  anonymousLoginPage: LoginPage;
  positiveLoginPage: LoginPage;
}>({
  /** Передаёт странице незарегистрированные учётные данные, проверенные через API. */
  anonymousLoginPage: async ({ loginPage, anonymousIdentity }, use) => {
    loginPage.setAnonymousIdentity(anonymousIdentity);
    await use(loginPage);
  },
  /** Пропускает позитивный сценарий без выделенных учётных данных; передаёт открытую страницу входа. */
  positiveLoginPage: async ({ loginPage }, use) => {
    defineTest.skip(LOGIN_DATA.skipPositive, LOGIN_DATA.positiveSkipReason);
    await use(loginPage);
  },
});
