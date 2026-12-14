import type { Locator, Page } from '@playwright/test';
import { TECHNICIAN_SUPPORTED_VEHICLES_SWITCH_PORTAL as data } from '../testdata/technicianSupportedVehiclesSwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianCustomersSwitchPortalPage } from './TechnicianCustomersSwitchPortalPage.js';

type TechnicianSupportedVehiclesSwitchPortalFixtures = Parameters<
  Parameters<
    typeof import('../testdata/technicianSupportedVehiclesSwitchPortalFixtures.js').test
  >[2]
>[0];

/**
 * Страница "Supported Vehicles" портала техника кейса AA-900064-008.
 * Preconditions те же, что в AA-900064-001: логин кейса регистрируется, подтверждается и становится
 * техником в отдельном контексте, затем техник входит в контексте теста — стартовая страница "Customers".
 */
export class TechnicianSupportedVehiclesSwitchPortalPage extends TechnicianCustomersSwitchPortalPage {
  /** Строит адрес кейса (+aa900064-008-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит кнопку группы "Help" боковой навигации портала техника.
   * @returns Локатор кнопки.
   */
  get helpButton(): Locator {
    return this.page.getByRole('button', { name: data.texts.help }).first();
  }

  /**
   * Находит пункт "Supported Vehicles" группы "Help".
   * @returns Локатор ссылки.
   */
  get supportedVehiclesLink(): Locator {
    return this.page.getByRole('link', { name: data.texts.supportedVehicles, exact: true }).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianSupportedVehiclesSwitchPortalPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Находит спиннер загрузки списка клиентов: пока он виден, клики по навигации теряются.
   * @returns Локатор видимого спиннера.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Preconditions в контексте теста (как в AA-900064-001) и дополнительно — полная загрузка стартовой
   * страницы "Customers": список клиентов грузится под спиннером, после него появляется подсказка
   * о переключении приложений, она закрывается кнопкой "Got it!".
   */
  override async openTechnicianPortal(): Promise<void> {
    const customersLoaded = this.page
      .waitForResponse(
        (response) =>
          new URL(response.url()).pathname.toLowerCase() === data.api.customerList.toLowerCase(),
        { timeout: data.testTimeoutMs },
      )
      .then(() => true)
      .catch(() => false);
    await super.openTechnicianPortal();
    await this.checkEqual(
      await customersLoaded,
      true,
      'Загружен список клиентов стартовой страницы',
    );
    await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    if (await this.switchAppsHintButton.isVisible()) {
      await this.click(this.switchAppsHintButton);
      await this.waitFor(this.switchAppsHintButton, 'hidden');
    }
  }

  /**
   * Открывает "Supported Vehicles" через боковую навигацию: группа "Help" раскрывается кликом, если она
   * свёрнута (до раскрытия подменю клик по ссылке не срабатывает).
   */
  async openSupportedVehicles(): Promise<void> {
    await this.helpButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    if ((await this.getAttribute(this.helpButton, 'aria-expanded')) !== 'true')
      await this.click(this.helpButton);
    await this.click(this.supportedVehiclesLink);
    await this.waitForRoute(data.routes.supportedVehicles);
  }

  /**
   * Сценарий AA-900064-008: шаг 1 открывает "Supported Vehicles" через навигацию портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSupportedVehiclesSwitchPortalButton({
    technicianSupportedVehiclesSwitchPortalPage: portal,
    expectedResult,
  }: TechnicianSupportedVehiclesSwitchPortalFixtures): Promise<void> {
    // Шаг 1: Help → "Supported Vehicles" в навигации портала техника.
    await portal.openSupportedVehicles();
    await portal.checkUrl(portal.page, data.supportedVehiclesUrl);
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
