import { test, type Locator, type Page } from '@playwright/test';
import { LOGIN_INFO_SUBSCRIPTIONS as data } from '../testdata/loginInfoSubscriptions.js';
import { createRunName } from '../testdata/runData.js';
import { WebPageObject } from './WebPageObject.js';

type LoginInfoSubscriptionsFixtures = Parameters<
  Parameters<typeof import('../testdata/loginInfoSubscriptionsFixtures.js').test>[2]
>[0];

/** Веса позиций VIN для контрольной цифры (позиция 9 не учитывается). */
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
/** Числовые значения букв VIN для расчёта контрольной цифры. */
const VIN_LETTER_VALUES: Record<string, number> = {
  A: 1,
  B: 2,
  C: 3,
  D: 4,
  E: 5,
  F: 6,
  G: 7,
  H: 8,
  J: 1,
  K: 2,
  L: 3,
  M: 4,
  N: 5,
  P: 7,
  R: 9,
  S: 2,
  T: 3,
  U: 4,
  V: 5,
  W: 6,
  X: 7,
  Y: 8,
  Z: 9,
};

/**
 * Строит VIN с верной контрольной цифрой (позиция 9) из префикса, середины и серийного номера.
 * @param serial Шесть цифр серийного номера.
 * @returns VIN из 17 символов.
 */
function buildVin(serial: string): string {
  const draft = `${data.vehicle.vinPrefix}0${data.vehicle.vinMiddle}${serial}`;
  const sum = [...draft].reduce(
    (total, char, index) =>
      total +
      (/\d/u.test(char) ? Number(char) : (VIN_LETTER_VALUES[char] ?? 0)) *
        (VIN_WEIGHTS[index] ?? 0),
    0,
  );
  const checkDigit = sum % 11 === 10 ? 'X' : String(sum % 11);
  return `${draft.slice(0, 8)}${checkDigit}${draft.slice(9)}`;
}

/**
 * Экран "Login Information" техника A, раздел "SUBSCRIPTIONS", и подготовка активной подписки
 * Drivewyze через портал Fleet Manager.
 */
export class LoginInfoSubscriptionsPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит видимый глобальный спиннер загрузки.
   * @returns Локатор видимого спиннера.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible');
  }

  /**
   * Находит кнопку переключения приложений в верхнем меню.
   * @returns Локатор кнопки с 9 точками.
   */
  get portalSwitcher(): Locator {
    return this.page.locator(`[title="${data.texts.portalSwitcherTitle}"]`);
  }

  /**
   * Находит раскрывающееся меню пользователя в верхнем меню.
   * @returns Локатор блока с аватаром и email.
   */
  get userMenuToggle(): Locator {
    return this.page.locator('.user-profile-menu app-user-profile-dropdown .profile-names');
  }

  /**
   * Находит пункт "Login info" меню пользователя.
   * @returns Локатор пункта меню.
   */
  get loginInfoMenuItem(): Locator {
    return this.page
      .locator('li.menu-list-item a')
      .filter({ hasText: new RegExp(`^\\s*${data.texts.loginInfoMenuItem}\\s*$`, 'u') });
  }

  /**
   * Находит заголовок раздела "SUBSCRIPTIONS".
   * @returns Локатор заголовка панели.
   */
  get sectionTitle(): Locator {
    return this.page
      .locator('app-panel-header .title')
      .filter({ hasText: new RegExp(`^\\s*${data.texts.sectionTitle}\\s*$`, 'iu') });
  }

  /**
   * Находит строку подписки "EZ LYNK ELD".
   * @returns Локатор блока подписки.
   */
  get eldInfo(): Locator {
    return this.page.locator('app-eld-subscription-info-panel .subscription-info');
  }

  /**
   * Находит строку подписки "Drivewyze".
   * @returns Локатор блока подписки.
   */
  get drivewyzeInfo(): Locator {
    return this.page.locator('app-drivewyze-subscription-info-panel .subscription-info');
  }

  /**
   * Находит 3dot-кнопку активной подписки Drivewyze.
   * @returns Локатор значка меню.
   */
  get drivewyzeMenuIcon(): Locator {
    return this.drivewyzeInfo.locator('app-context-menu .dropdown-icon');
  }

  /**
   * Находит пункт "Cancel subscription" в 3dot-меню Drivewyze.
   * @returns Локатор пункта меню.
   */
  get cancelSubscriptionItem(): Locator {
    return this.drivewyzeInfo
      .locator('app-context-menu-item')
      .filter({ hasText: data.texts.cancelSubscription });
  }

  /**
   * Находит переключатель "Enable Drivewyze Free services for all vehicles".
   * @returns Локатор компонента переключателя.
   */
  get freeServicesSwitch(): Locator {
    return this.drivewyzeInfo
      .locator('app-round-switch')
      .filter({ hasText: data.texts.freeServicesSwitch });
  }

  /**
   * Находит значок "?" подсказки рядом с переключателем Drivewyze Free.
   * @returns Локатор значка.
   */
  get freeServicesHintIcon(): Locator {
    return this.drivewyzeInfo.locator('.analytics-row app-hint-tooltip .tooltip-helper__icon');
  }

  /**
   * Находит текст подсказки о безопасных уведомлениях Drivewyze.
   * @returns Локатор текста подсказки.
   */
  get freeServicesHintText(): Locator {
    return this.drivewyzeInfo.locator('.analytics-row__tip-text');
  }

  /**
   * Находит заголовок экрана в верхней панели.
   * @returns Локатор заголовка.
   */
  get screenTitle(): Locator {
    return this.page.locator('.top-bar-container__title');
  }

  /**
   * Находит видимую кнопку с точным текстом (последнюю — кнопки мастера в нижней панели).
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  findVisibleButton(text: string): Locator {
    return this.page.getByText(text, { exact: true }).locator('visible=true').last();
  }

  /**
   * Выполняет вход техником A и попадает в портал техника: выбирает "Access now" на выборе портала
   * или возвращается из портала Fleet Manager.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//u, { timeout: data.loginTimeoutMs });
    });
    if (this.page.url().includes(data.routes.onboarding)) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
      await this.click(this.page.getByText('Access now', { exact: true }).first());
      await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
        await this.page.waitForURL(
          (url) =>
            url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
          { timeout: data.loginTimeoutMs },
        );
      });
    }
    await this.openTechnicianPortal();
  }

  /**
   * Дожидается загрузки портала: пропадают глобальная загрузка и видимый спиннер.
   */
  async waitForPortal(): Promise<void> {
    await test.step(`Дождаться загрузки портала [переключатель=${data.texts.portalSwitcherTitle}]`, async () => {
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
      await this.portalSwitcher.waitFor({ timeout: data.loginTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Переключает учётную запись в указанное приложение через меню с 9 точками.
   * @param portal Название приложения в меню, например "Technician".
   * @param isTarget Проверяет, что адрес принадлежит выбранному приложению.
   */
  async openPortal(portal: string, isTarget: (url: URL) => boolean): Promise<void> {
    await this.waitForPortal();
    await this.click(this.portalSwitcher);
    await this.click(this.page.locator('app-switch-portal .portal').filter({ hasText: portal }));
    await test.step(`Дождаться открытия приложения [приложение=${portal}]`, async () => {
      await this.page.waitForURL(isTarget, { timeout: data.loginTimeoutMs });
    });
    await this.waitForPortal();
  }

  /**
   * Возвращает портал техника, если открыт портал Fleet Manager (его открывают "Subscribe" и подготовка).
   */
  async openTechnicianPortal(): Promise<void> {
    if (!new URL(this.page.url()).pathname.startsWith(data.routes.fleetPortalPrefix)) {
      await this.waitForPortal();
      return;
    }
    await this.openPortal(
      data.texts.technicianPortal,
      (url) => !url.pathname.startsWith(data.routes.fleetPortalPrefix),
    );
  }

  /**
   * Открывает "Login Information" через меню пользователя и дожидается статусов подписок.
   */
  async openLoginInfo(): Promise<void> {
    await this.click(this.userMenuToggle);
    await this.click(this.loginInfoMenuItem);
    await test.step(`Дождаться экрана Login Information [путь=${data.routes.loginInfo}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.loginInfo, {
        timeout: data.loginTimeoutMs,
      });
      // Строки подписок появляются только после загрузки их статусов.
      await this.eldInfo
        .locator('.subscription-info__label')
        .waitFor({ timeout: data.loginTimeoutMs });
      await this.drivewyzeInfo
        .locator('.subscription-info__label')
        .waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Возвращает признаки состояния Drivewyze после загрузки: активна (есть 3dot), отменяется, не активна.
   * @returns Состояние подписки Drivewyze на экране "Login Information".
   */
  async readDrivewyzeState(): Promise<'active' | 'pending' | 'inactive'> {
    const pending = this.drivewyzeInfo.filter({ hasText: data.texts.pendingCancellation });
    const subscribe = this.drivewyzeInfo.locator('.subscription-info__link');
    await this.waitFor(this.drivewyzeMenuIcon.or(pending).or(subscribe).first());
    if (await this.drivewyzeMenuIcon.isVisible()) return 'active';
    return (await pending.isVisible()) ? 'pending' : 'inactive';
  }

  /**
   * Подтверждает операцию паролем техника A в окне "CONFIRMATION".
   */
  async confirmPassword(): Promise<void> {
    const modal = this.page.locator('app-password-confirmation-modal');
    await this.fill(modal.locator('input[name=password]'), data.credentials.password, {
      sensitive: true,
    });
    await this.click(modal.locator('app-button').filter({ hasText: 'Confirm' }));
  }

  /**
   * Возобновляет отменённую Drivewyze ("Pending cancellation"): включает US у ТС со статусом
   * "Will be removed" и сохраняет изменения без оплаты.
   */
  async resumeDrivewyze(): Promise<void> {
    await this.openPortal('Fleet Manager', (url) =>
      url.pathname.startsWith(data.routes.fleetPortalPrefix),
    );
    await this.goto(this.page, `${data.credentials.baseUrl}${data.routes.drivewyzeVehicles}`);
    await this.click(
      this.page
        .locator('app-button-icon.top-bar-container__button')
        .filter({ hasText: data.texts.manageSubscription }),
    );
    await this.click(
      this.page
        .locator('li.program-item')
        .filter({ has: this.page.locator('.program-item__name', { hasText: /^\s*US\s*$/u }) })
        .filter({ hasText: 'Will be removed' })
        .first()
        .locator('.slider'),
    );
    await this.click(this.findVisibleButton('Next'));
    await this.click(this.page.locator('app-check-box:visible .icon').last());
    await this.click(this.findVisibleButton('Next'));
    await this.confirmPassword();
    await test.step(`Дождаться сохранения подписки [сообщение=${data.texts.changedSuccessfully}]`, async () => {
      await this.page
        .getByText(data.texts.changedSuccessfully)
        .first()
        .waitFor({ timeout: data.paymentTimeoutMs });
    });
  }

  /**
   * Принимает текущие условия использования: прокручивает документ до конца и нажимает "Accept".
   * @param marker Текст, по которому видно, что открыт нужный документ.
   */
  async confirmTerms(marker: string): Promise<void> {
    await this.waitFor(this.page.getByText(marker).locator('visible=true').first());
    const documents = this.page.locator('app-legal-document-content:visible');
    if (await documents.count()) await this.scrollToBottom(documents.first());
    const accept = this.page.locator('.accept-button:visible:not(.disabled)');
    await this.click(accept);
  }

  /**
   * Оформляет Drivewyze (US Bypass) на собственное ТС с меткой прогона и оплачивает тестовой картой.
   */
  async createDrivewyzeSubscription(): Promise<void> {
    const serial = String(Date.now()).slice(-6);
    const vehicleId = `${data.vehicle.idPrefix}${serial}`;
    await this.click(this.drivewyzeInfo.locator('.subscription-info__link'));
    await test.step(`Дождаться экрана Drivewyze [путь=${data.routes.drivewyzeOverview}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.drivewyzeOverview, {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitForPortal();
    await this.click(
      this.page.getByText('Subscribe', { exact: true }).locator('visible=true').first(),
    );
    await this.click(this.page.getByText(data.texts.proceedToSubscription, { exact: true }));
    await this.click(this.findVisibleButton(data.texts.addNewVehicle));
    await this.fill(this.page.locator('input[name=cmvNumber]'), vehicleId);
    await this.fill(this.page.locator('input[name=name]'), createRunName(data.vehicle.namePrefix));
    await this.fill(
      this.page.locator('input[name=licensePlate]'),
      `${data.vehicle.platePrefix}${serial}`,
    );
    await this.click(this.page.getByPlaceholder(data.texts.jurisdictionPlaceholder));
    await this.click(this.page.getByText(data.texts.jurisdiction, { exact: true }));
    await this.fill(this.page.locator('input[name=vin]'), buildVin(serial));
    await this.click(this.findVisibleButton('Done'));
    await this.click(
      this.page
        .locator('app-table-body-row')
        .filter({ hasText: vehicleId })
        .locator('li.program-item')
        .filter({ has: this.page.locator('.program-item__name', { hasText: /^\s*US\s*$/u }) })
        .locator('.slider'),
    );
    await this.click(this.findVisibleButton('Next'));
    await this.confirmTerms('TERMS OF USE');
    await this.confirmTerms('Please follow the link and read Drivewyze policies');
    await this.click(this.findVisibleButton('Next'));
    await this.confirmPassword();
    await this.fillCard();
    await this.click(this.findVisibleButton('Confirm'));
    await test.step(`Дождаться оформления подписки [сообщение=${data.texts.congratulations}]`, async () => {
      await this.page
        .getByText(data.texts.congratulations)
        .waitFor({ timeout: data.paymentTimeoutMs });
    });
    await this.click(this.page.getByText('OK', { exact: true }));
  }

  /**
   * Заполняет форму оплаты тестовой картой стенда (поля Stripe во фреймах).
   */
  async fillCard(): Promise<void> {
    const { number, expiry, cvc, holder } = data.card;
    await this.fill(
      this.page
        .frameLocator('iframe[title="Secure card number input frame"]')
        .locator('input[name=cardnumber]'),
      number,
    );
    await this.fill(
      this.page
        .frameLocator('iframe[title="Secure expiration date input frame"]')
        .locator('input[name=exp-date]'),
      expiry,
    );
    await this.fill(
      this.page.frameLocator('iframe[title="Secure CVC input frame"]').locator('input[name=cvc]'),
      cvc,
    );
    await this.fill(this.page.getByPlaceholder(data.texts.holderPlaceholder), holder);
  }

  /**
   * Выполняет Preconditions: вход техником A, активная (отменяемая) подписка Drivewyze и
   * экран "Login Information" в портале техника.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openLoginInfo();
    const state = await this.readDrivewyzeState();
    if (state === 'active') return;
    if (state === 'pending') await this.resumeDrivewyze();
    else await this.createDrivewyzeSubscription();
    await this.openTechnicianPortal();
    await this.openLoginInfo();
    await this.waitFor(this.drivewyzeMenuIcon);
  }

  /**
   * Дожидается перехода на экран оформления подписки EZ LYNK ELD в портале Fleet Manager.
   */
  async waitForSubscriptionScreen(): Promise<void> {
    await test.step(`Дождаться экрана оформления подписки [путь=${data.routes.eldSubscription}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.eldSubscription, {
        timeout: data.loginTimeoutMs,
      });
      await this.screenTitle.first().waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Сценарий AA-901021-001: раздел "SUBSCRIPTIONS" показывает статусы подписок, переключатель
   * Drivewyze Free, отмену активной подписки, а "Subscribe" открывает экран оформления.
   * @param fixtures Подготовленный экран "Login Information" и текст ожидаемого результата 3.1.
   */
  static async checkSubscriptionsSection({
    loginInfoSubscriptionsPage: page,
    expectedResult,
  }: LoginInfoSubscriptionsFixtures): Promise<void> {
    const { texts, expected } = data;
    // Шаг 1: просмотреть раздел "SUBSCRIPTIONS".
    await page.checkVisibility(page.sectionTitle);
    // 1.1: статусы подписок — у неактивной "Not active", у активной статус и дата следующего платежа.
    await page.checkText(page.eldInfo.locator('.subscription-info__label'), texts.notActive);
    await page.checkText(page.drivewyzeInfo.locator('.subscription-info__label'), /\S/u);
    await page.checkText(
      page.drivewyzeInfo.locator('.subscription-info__date'),
      texts.nextPayment,
      expected.statuses,
    );
    // 1.2: подписка "EZ LYNK ELD".
    await page.checkText(
      page.eldInfo.locator('.subscription-info__name'),
      texts.eldName,
      expected.eld,
    );
    // 1.3: подписка "Drivewyze".
    await page.checkText(
      page.drivewyzeInfo.locator('.subscription-info__name'),
      texts.drivewyzeName,
      expected.drivewyze,
    );
    // 1.4: переключатель Drivewyze Free и "?" с подсказкой о безопасных уведомлениях.
    await page.checkText(
      page.freeServicesSwitch.locator('.switch-control-title'),
      texts.freeServicesSwitch,
    );
    await page.checkText(page.freeServicesHintIcon, texts.tooltipIcon);
    await page.hover(page.freeServicesHintIcon);
    await page.checkTextContains(
      page.freeServicesHintText,
      texts.tooltipText,
      expected.freeServicesSwitch,
    );
    // Шаг 2: найти отмену активной подписки — 3dot-меню Drivewyze (подписку не отменяем).
    await page.click(page.drivewyzeMenuIcon);
    // 2.1: в меню есть "Cancel subscription".
    await page.checkText(page.cancelSubscriptionItem, texts.cancelSubscription, expected.cancel);
    await page.click(page.drivewyzeMenuIcon);
    await page.waitFor(page.cancelSubscriptionItem, 'hidden');
    // Шаг 3: нажать "Subscribe" у неактивной подписки "EZ LYNK ELD".
    await page.click(
      page.eldInfo.locator('.subscription-info__link').filter({ hasText: texts.subscribe }),
    );
    await page.waitForSubscriptionScreen();
    // 3.1: открыт экран оформления подписки EZ LYNK ELD.
    await page.checkText(page.screenTitle, texts.subscriptionScreenTitle);
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.eldSubscription}$`, 'u'),
      {},
      expectedResult,
    );
  }
}
