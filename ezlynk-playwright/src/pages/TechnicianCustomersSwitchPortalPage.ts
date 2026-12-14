import { test, type Locator, type Page } from '@playwright/test';
import { TECHNICIAN_CUSTOMERS_SWITCH_PORTAL as data } from '../testdata/technicianCustomersSwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianPortalChooserPage } from './TechnicianPortalChooserPage.js';

type TechnicianCustomersSwitchPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianCustomersSwitchPortalFixtures.js').test>[2]
>[0];

/**
 * Страница "Customers" портала техника кейса AA-900064-001.
 * Preconditions: в отдельном контексте браузера логин кейса регистрируется, подтверждается и становится
 * техником (форма "Fill in to complete the registration", Submit), затем в контексте теста техник входит
 * и нажимает "Access now" в TECHNICIAN — открывается стартовая страница "Customers".
 */
export class TechnicianCustomersSwitchPortalPage extends TechnicianPortalChooserPage {
  /** Строит адрес кейса (+aa900064-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит кнопку 9dot в верхнем меню портала.
   * @returns Локатор кнопки.
   */
  get switchPortalToggle(): Locator {
    return this.page.locator('.main-navbar app-switch-portal .switch-portal-toggle');
  }

  /**
   * Находит иконку кнопки 9dot.
   * @returns Локатор иконки.
   */
  get switchPortalIcon(): Locator {
    return this.switchPortalToggle.locator('img.switch-portal-toggle__icon');
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianCustomersSwitchPortalPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions в контексте теста: вход подтверждённым техником, "Access now" в TECHNICIAN на странице
   * выбора портала и стартовая страница "Customers" без подсказки о переключении приложений.
   */
  async openTechnicianPortal(): Promise<void> {
    await this.checkEqual(
      await this.submitLogin(this.email),
      data.loginCodes.ok,
      'Код входа подтверждённого техника кейса',
    );
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё
    // (под нагрузкой стенда — дольше обычного ожидания элемента).
    await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.technicianAccessNowButton);
    // После "Access now" страница перезагружается через "/" (7–9 с) — дольше обычного ожидания элемента.
    // Под нагрузкой стенда Angular-приложение иногда не запускается (в DOM остаются шаблоны {{…}}):
    // тогда страница портала перезагружается один раз.
    const portalReady = await this.customersLink
      .waitFor({ timeout: data.pageLoadTimeoutMs })
      .then(() => true)
      .catch(() => false);
    if (!portalReady) {
      await this.page.reload({ timeout: data.pageLoadTimeoutMs });
      await this.customersLink.waitFor({ timeout: data.pageLoadTimeoutMs });
    }
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    if (await this.switchAppsHintButton.isVisible()) {
      await this.click(this.switchAppsHintButton);
      await this.waitFor(this.switchAppsHintButton, 'hidden');
    }
  }

  /**
   * Cleanup: из портала техника выходит через меню пользователя, иначе — сбросом сессии;
   * закрывает контекст регистрации и удаляет письма подтверждения кейса.
   */
  override async cleanCase(): Promise<void> {
    if (!this.page.isClosed() && (await this.customersLink.isVisible())) {
      await test.step(`Открыть меню пользователя портала техника [адрес=${this.page.url()}]`, () =>
        this.logOutThroughUserMenu());
    }
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900064-001: шаг 1 открывает "Customers" ссылкой навигации портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCustomersSwitchPortalButton({
    technicianCustomersSwitchPortalPage: portal,
    expectedResult,
  }: TechnicianCustomersSwitchPortalFixtures): Promise<void> {
    // Шаг 1: "Customers" в навигации портала техника.
    await portal.click(portal.customersLink);
    await portal.waitForRoute(data.routes.customers);
    await portal.checkUrl(portal.page, data.customersUrl);
    await portal.checkAttribute(
      portal.switchPortalIcon,
      'src',
      data.nineDotIcon,
      {},
      data.expected.nineDot,
    );
    await portal.checkVisibility(portal.switchPortalToggle, expectedResult);
  }
}
