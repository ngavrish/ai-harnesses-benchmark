import { test, type Locator } from '@playwright/test';
import { TECHNICIAN_RETURN_LOGIN as data } from '../testdata/technicianReturnLogin.js';
import { TechnicianReloginPage } from './TechnicianReloginPage.js';

type TechnicianReturnLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianReturnLoginFixtures.js').test>[2]
>[0];

/**
 * Страница входа и портал техника кейса AA-900056-001.
 * Preconditions (из TechnicianReloginPage) готовят подтверждённого техника кейса с меткой прогона:
 * регистрация, письмо подтверждения по IMAP, "Access now" в TECHNICIAN, форма "Fill in to complete
 * the registration" и выход через меню пользователя без очистки cookie, чтобы профиль браузера помнил портал.
 * Сценарий входит повторно и проверяет, что страница выбора портала пропущена и открыта "Customers".
 */
export class TechnicianReturnLoginPage extends TechnicianReloginPage {
  /**
   * Построитель адресов техника кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Находит блоки TECHNICIAN и FLEET MANAGER страницы выбора портала.
   * @returns Локатор блоков.
   */
  get portalChooserBlocks(): Locator {
    return this.page.locator('.mode-technician, .mode-fleetmanager');
  }

  /**
   * Шаг 3: нажимает "Log in" после задержки app-button и дожидается ухода со страницы входа, загрузки
   * пользователя и появления либо страницы выбора портала, либо ссылки Customers портала техника.
   * Куда именно привёл вход, проверяют пункты 3.1 и 3.2.
   */
  async submitReturnLogin(): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.logInSubmitButton);
    await test.step(`Дождаться ухода со страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => !url.pathname.startsWith(data.routes.login), {
        timeout: data.pageLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
      await this.customersLink
        .or(this.portalChooserBlocks.first())
        .first()
        .waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900056-001: повторный вход техника, ранее выбравшего портал техника в этом профиле
   * браузера, не показывает страницу выбора портала и открывает "Customers" портала техника.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTechnicianReturnLogin({
    technicianReturnLoginPage: relogin,
    expectedResult,
  }: TechnicianReturnLoginFixtures): Promise<void> {
    await relogin.checkTextContains(relogin.loginHeader, data.texts.loginHeader);
    // Шаг 1: ввести Email.
    await relogin.fill(relogin.loginEmailInput, relogin.email, { sensitive: true });
    // Шаг 2: ввести пароль.
    await relogin.fill(relogin.loginPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    // Шаг 3: нажать "Log in".
    await relogin.submitReturnLogin();
    await relogin.checkUrl(
      relogin.page,
      data.onboardingUrl,
      { not: true },
      data.expected.noChooser,
    );
    await relogin.checkElementCount(relogin.portalChooserBlocks, 0, data.expected.noChooser);
    await relogin.checkUrl(relogin.page, data.customersUrl, {}, data.expected.customers);
    await relogin.checkText(
      relogin.portalTitle,
      data.technicianPortalTitle,
      data.expected.customers,
    );
    await relogin.checkClass(relogin.customersLink, data.activeLinkClass, data.expected.customers);
    await relogin.checkVisibility(relogin.customersList, expectedResult);
  }
}
