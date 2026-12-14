import { test, type Locator, type Response } from '@playwright/test';
import { DELETE_LOGIN_OTHER_BROWSER as data } from '../testdata/deleteLoginOtherBrowser.js';
import { CustomersEmptyListPage } from './CustomersEmptyListPage.js';

type DeleteLoginOtherBrowserFixtures = Parameters<
  Parameters<typeof import('../testdata/deleteLoginOtherBrowserFixtures.js').test>[2]
>[0];

/**
 * Портал техника кейса AA-900045-001 в одном из браузеров.
 * Preconditions регистрируют и подтверждают логин кейса с аккаунтом техника; первый браузер открывает
 * "Customers", второй (отдельный контекст) — "Login Information". Во втором браузере логин удаляется,
 * а первый при переходе на "ECU Profiles" показывает окно "To continue, please log into EZ LYNK Cloud again".
 */
export class DeleteLoginOtherBrowserPage extends CustomersEmptyListPage {
  /**
   * Построитель адресов логина кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Находит видимую ссылку Customers боковой панели (у нового техника есть скрытая копия AngularJS).
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Находит видимую ссылку "ECU Profiles" боковой панели портала техника.
   * @returns Локатор ссылки.
   */
  get ecuProfilesLink(): Locator {
    return this.page.locator(`a[href="${data.routes.ecuProfiles}"]:visible`).first();
  }

  /**
   * Находит аватар меню пользователя в правом верхнем углу.
   * @returns Локатор аватара.
   */
  get userMenuToggle(): Locator {
    return this.page.locator('app-user-profile-dropdown .header app-avatar');
  }

  /**
   * Находит пункт "Login info" меню пользователя.
   * @returns Локатор пункта.
   */
  get loginInfoItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu .menu-list-item')
      .filter({ hasText: data.texts.loginInfo });
  }

  /**
   * Находит кнопку 3dot страницы "Login Information" (первая; вторая — меню подписки, если она есть).
   * @returns Локатор кнопки.
   */
  get contextMenuToggle(): Locator {
    return this.page.locator('app-user-profile app-context-menu .dropdown-icon').first();
  }

  /**
   * Находит опцию "Delete login" меню 3dot.
   * @returns Локатор опции.
   */
  get deleteLoginItem(): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: data.texts.deleteLogin });
  }

  /**
   * Находит заголовок полноэкранного модального окна "Download your data and delete login".
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-modal-fullscreen app-modal-title-fullscreen .title');
  }

  /**
   * Находит кнопку "Delete login" полноэкранного модального окна.
   * @returns Локатор кнопки.
   */
  get deleteModalButton(): Locator {
    return this.page.locator('app-modal-fullscreen app-button.delete-button');
  }

  /**
   * Находит модальное окно "Confirmation" с паролем.
   * @returns Локатор окна.
   */
  get confirmationModal(): Locator {
    return this.page.locator('app-password-confirmation-modal');
  }

  /**
   * Находит заголовок окна "Confirmation".
   * @returns Локатор заголовка.
   */
  get confirmationTitle(): Locator {
    return this.confirmationModal.locator('.title-content .title');
  }

  /**
   * Находит поле "Password" окна "Confirmation".
   * @returns Локатор поля.
   */
  get confirmationPasswordInput(): Locator {
    return this.confirmationModal.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Confirm" окна "Confirmation".
   * @returns Локатор кнопки.
   */
  get confirmButton(): Locator {
    return this.confirmationModal.locator('app-button').filter({ hasText: data.texts.confirm });
  }

  /**
   * Находит модальное окно истёкшей сессии (Angular app-info-modal либо окно AngularJS) по его тексту.
   * @returns Локатор окна.
   */
  get expiredSessionModal(): Locator {
    return this.page
      .locator('app-info-modal, .modal-dialog')
      .filter({ hasText: data.texts.expiredSession });
  }

  /**
   * Находит текст окна истёкшей сессии.
   * @returns Локатор текста.
   */
  get expiredSessionMessage(): Locator {
    return this.expiredSessionModal.getByText(data.texts.expiredSession).first();
  }

  /**
   * Находит кнопку "OK" окна истёкшей сессии.
   * @returns Локатор кнопки.
   */
  get expiredSessionOkButton(): Locator {
    return this.expiredSessionModal
      .locator('app-button, button')
      .filter({ hasText: data.texts.ok })
      .first();
  }

  /**
   * Находит заголовок публичной страницы "LOG IN TO EZ LYNK".
   * @returns Локатор заголовка.
   */
  get loginHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Нажимает "Access now" в TECHNICIAN, если вход привёл на выбор портала, и ждёт портал техника
   * с увеличенным ожиданием: первая загрузка портала нового техника бывает долгой.
   */
  override async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith('/wp/onboarding')) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitFor(this.storeLinks.first());
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала техника [ожидание_мс=${data.pageLoadTimeoutMs}]`, async () => {
      await this.customersLink.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Preconditions первого браузера: подтверждённый логин кейса с аккаунтом техника и страница "Customers".
   */
  async prepareFirstBrowser(): Promise<void> {
    await this.prepareCase();
    await this.openCustomers();
  }

  /**
   * Preconditions второго браузера: вход тем же логином, портал техника и страница "Login Information"
   * через меню пользователя → "Login info".
   * @param email Email логина кейса.
   */
  async prepareSecondBrowser(email: string): Promise<void> {
    this.email = email;
    await this.checkEqual(
      await this.submitLogin(email),
      data.loginCodes.ok,
      'Код входа логина кейса',
    );
    await this.openTechnicianPortal();
    await this.click(this.userMenuToggle);
    await this.click(this.loginInfoItem);
    await this.waitForRoute('/wp/loginInfo');
    await test.step(`Дождаться страницы Login Information [ожидание_мс=${data.pageLoadTimeoutMs}]`, async () => {
      await this.contextMenuToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Начинает запись переходов страницы и ответов API с ошибкой (диагностика окна истёкшей сессии).
   * @returns Пополняемый список событий.
   */
  trackPageEvents(): string[] {
    const events: string[] = [];
    this.page.on('framenavigated', (frame) => {
      if (frame === this.page.mainFrame()) events.push(`переход ${new URL(frame.url()).pathname}`);
    });
    this.page.on('response', (response) => {
      if (response.status() < 400) return;
      void response.text().then(
        (body) =>
          events.push(
            `${response.status()} ${new URL(response.url()).pathname} ${body.slice(0, 200)}`,
          ),
        () => events.push(`${response.status()} ${new URL(response.url()).pathname}`),
      );
    });
    return events;
  }

  /**
   * Сценарий AA-900045-001: удаление логина во втором браузере и окно истёкшей сессии в первом.
   * @param fixtures Первый и второй браузеры, браузер проверки входа и текст ожидаемого результата (7.1).
   */
  static async checkDeleteLoginOtherBrowser({
    firstBrowser: first,
    secondBrowser: second,
    loginProbe,
    expectedResult,
  }: DeleteLoginOtherBrowserFixtures): Promise<void> {
    // Шаг 1: во втором браузере кнопка 3dot.
    await second.click(second.contextMenuToggle);

    // Шаг 2: опция "Delete login".
    await second.click(second.deleteLoginItem);
    await second.checkText(
      second.deleteModalTitle,
      data.texts.deleteModalTitle,
      data.expected.deleteModal,
    );

    // Шаг 3: "Delete login" в полноэкранном окне.
    await second.click(second.deleteModalButton);
    await second.checkText(
      second.confirmationTitle,
      data.texts.confirmationTitle,
      data.expected.confirmationModal,
    );
    await second.checkVisibility(
      [second.confirmationPasswordInput, second.confirmButton],
      data.expected.confirmationModal,
    );

    // Шаг 4: пароль в поле "Password".
    await second.fill(second.confirmationPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });

    // Шаг 5: "Confirm".
    const deleteResponse = second.waitForResponse(second.page, (r: Response) =>
      second.isRequest(r, data.deleteUserRequest),
    );
    await second.click(second.confirmButton);
    await second.checkEqual(
      (await deleteResponse).ok(),
      true,
      `Успешность ${data.deleteUserRequest.method} ${data.deleteUserRequest.path}`,
      data.expected.loginDeleted,
    );
    await second.checkEqual(
      await loginProbe.submitLogin(second.email),
      data.unknownLoginCode,
      'Код входа удалённым логином',
      data.expected.loginDeleted,
    );
    await second.checkUrl(second.page, data.routes.login, {}, data.expected.secondLoginPage);
    await second.checkText(
      second.loginHeader,
      data.texts.loginHeader,
      data.expected.secondLoginPage,
    );

    // Шаг 6: в первом браузере "ECU Profiles" через навигацию портала.
    const events = first.trackPageEvents();
    await first.click(first.ecuProfilesLink);
    try {
      await first.checkVisibility(first.expiredSessionMessage, data.expected.expiredModal);
    } finally {
      await test.info().attach('Переходы и ошибки API первого браузера', {
        body: events.join('\n') || 'нет',
        contentType: 'text/plain',
      });
    }

    // Шаг 7: "OK" в окне.
    await first.click(first.expiredSessionOkButton);
    await first.checkUrl(first.page, data.routes.login, {}, data.expected.loginPage);
    await first.checkText(first.loginHeader, data.texts.loginHeader, expectedResult);
  }
}
