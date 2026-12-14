import type { Locator, Page } from '@playwright/test';
import { TECHNICIAN_APP_INFO_SWITCH_PORTAL as data } from '../testdata/technicianAppInfoSwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianCustomersSwitchPortalPage } from './TechnicianCustomersSwitchPortalPage.js';

type TechnicianAppInfoSwitchPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianAppInfoSwitchPortalFixtures.js').test>[2]
>[0];

/**
 * Страница "Technician App Information" портала техника кейса AA-900064-006.
 * Preconditions те же, что в AA-900064-001: логин кейса регистрируется, подтверждается и становится
 * техником в отдельном контексте, затем техник входит в контексте теста — стартовая страница "Customers".
 */
export class TechnicianAppInfoSwitchPortalPage extends TechnicianCustomersSwitchPortalPage {
  /** Строит адрес кейса (+aa900064-006-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит кнопку группы "Settings" боковой навигации портала техника.
   * @returns Локатор кнопки.
   */
  get settingsButton(): Locator {
    return this.page.getByRole('button', { name: data.texts.settings }).first();
  }

  /**
   * Находит пункт "Technician App Information" группы "Settings".
   * @returns Локатор ссылки.
   */
  get appInformationLink(): Locator {
    return this.page.getByRole('link', { name: data.texts.appInformation, exact: true }).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianAppInfoSwitchPortalPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Открывает "Technician App Information" через боковую навигацию: группа "Settings" раскрывается
   * кликом, если она свёрнута (до раскрытия подменю прозрачно и клик по ссылке не срабатывает).
   */
  async openAppInformation(): Promise<void> {
    await this.settingsButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    if ((await this.getAttribute(this.settingsButton, 'aria-expanded')) !== 'true')
      await this.click(this.settingsButton);
    await this.click(this.appInformationLink);
    await this.waitForRoute(data.routes.appInformation);
  }

  /**
   * Сценарий AA-900064-006: шаг 1 открывает "Technician App Information" через навигацию портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAppInfoSwitchPortalButton({
    technicianAppInfoSwitchPortalPage: portal,
    expectedResult,
  }: TechnicianAppInfoSwitchPortalFixtures): Promise<void> {
    // Шаг 1: Settings → "Technician App Information" в навигации портала техника.
    await portal.openAppInformation();
    await portal.checkUrl(portal.page, data.appInformationUrl);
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
