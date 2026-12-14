import { test, type Locator, type Response } from '@playwright/test';
import { CUSTOMERS_EMPTY_LIST as data } from '../testdata/customersEmptyList.w5.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.w5-1.js';

type CustomersEmptyListFixtures = Parameters<
  Parameters<typeof import('../testdata/customersEmptyListFixtures.w5-1.js').test>[2]
>[0];

/**
 * Страница "Customers" нового техника кейса AA-900113-001.
 * Preconditions готовят подтверждённого техника без кастомеров (регистрация, письмо подтверждения по IMAP,
 * "Access now" в TECHNICIAN, форма "Fill in to complete the registration"); сценарий открывает "Customers"
 * и проверяет плейсхолдер пустого списка; Cleanup удаляет письма подтверждения из ящика.
 * Тест работает только через UI: код входа, роли и список читаются из формы, экрана и ответов,
 * которые отправляет само приложение; прямых запросов к API стенда нет.
 */
export class CustomersEmptyListPage extends GuestTechnicianRegistrationPage {
  /**
   * Находит индикатор глобальной загрузки приложения.
   * @returns Локатор индикатора.
   */
  get globalLoading(): Locator {
    return this.page.locator('body.global-loading');
  }

  /**
   * Находит спиннер загрузки списка.
   * @returns Локатор спиннера.
   */
  get loadingSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new').first();
  }

  /**
   * Находит список кастомеров страницы "Customers".
   * @returns Локатор списка.
   */
  get customersList(): Locator {
    return this.page.locator('app-customers-list');
  }

  /**
   * Находит заголовок плейсхолдера пустого списка кастомеров.
   * @returns Локатор заголовка.
   */
  get emptyPlaceholder(): Locator {
    return this.customersList.locator('app-table-empty-placeholder h4');
  }

  /**
   * Находит видимые части таблицы кастомеров: заголовок и строки (пустой app-table остаётся в DOM).
   * @returns Локатор частей таблицы.
   */
  get visibleTableParts(): Locator {
    return this.customersList.locator('app-table-header:visible, app-table-body-row:visible');
  }

  /**
   * Preconditions: подтверждённый техник кейса без кастомеров авторизован, открыт портал техника.
   */
  async prepareCase(): Promise<void> {
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
  }

  /**
   * Построитель адресов техника кейса по номеру попытки; наследники подставляют свой.
   * @returns Функция построения адреса.
   */
  get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration"; наследники подставляют свои.
   * @returns "Name displayed" и "Contact phone".
   */
  get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Перебирает адреса техника кейса и оставляет авторизованным первый пригодный:
   * готового техника, логин без аккаунта техника (заполняет регистрационную форму),
   * неподтверждённый (подтверждает по письму) или свободный (регистрирует).
   * @returns Email техника кейса.
   */
  async selectTechnicianEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = this.technicianEmailBuilder(attempt);
      this.email = email;
      let code = await this.submitLogin(email);
      if (code === data.loginCodes.unknownEmail) {
        await this.registerEmail(email);
        code = await this.submitLogin(email);
      }
      if (code === data.loginCodes.unconfirmed) {
        await this.confirmEmail(email);
        code = await this.submitLogin(email);
      }
      if (code !== data.loginCodes.ok) {
        test.info().annotations.push({
          type: 'prep',
          description: `Адрес техника №${attempt} пропущен: код входа ${code}`,
        });
        continue;
      }
      if (!(await this.readAccountRoles()).includes(data.technicianRole))
        await this.registerTechnician();
      return email;
    }
    throw new Error(`Нет пригодного адреса техника среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN онбординг-страницы, если вход привёл на неё,
   * и дожидается портала техника.
   */
  async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith(data.routes.onboarding)) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitFor(this.storeLinks.first());
      await this.click(this.technicianAccessNowButton);
    }
    // После регистрации техника портал открывается через навигацию на "/", дольше обычного ожидания.
    await this.customersLink.waitFor({ timeout: data.pageLoadTimeoutMs });
  }

  /**
   * Регистрирует техника: "Access now" в TECHNICIAN и форма "Fill in to complete the registration"
   * ("Name displayed", "Send replies to", "Contact phone", "Submit").
   */
  async registerTechnician(): Promise<void> {
    await this.openTechnicianPortal();
    await this.openRoute(data.routes.technicianCreate);
    await this.checkValue(this.emailInput, this.email);
    await this.fill(this.nameInput, this.technicianForm.name);
    await this.fill(this.supportEmailInput, this.email, { sensitive: true });
    await this.fill(this.phoneInput, this.technicianForm.phone);
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.technicianRequest),
    );
    await this.click(this.submitButton);
    await this.checkEqual(
      (await response).ok(),
      true,
      `Успешность ${data.technicianRequest.method} ${data.technicianRequest.path}`,
    );
    await this.checkAccountRole(data.technicianRole);
  }

  /**
   * Шаг 1: открывает "Customers" и дожидается ответа списка кастомеров, данных пользователя и спиннера.
   */
  async openCustomers(): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${data.routes.customers}]`, async () => {
      // Ждётся ответ на запрос, который отправляет само приложение при открытии страницы.
      const customersLoaded = this.page.waitForResponse(
        (response) => this.isRequest(response, data.customerListRequest),
        { timeout: data.pageLoadTimeoutMs },
      );
      await this.page.goto(new URL(data.routes.customers, this.page.url()).href, {
        timeout: data.pageLoadTimeoutMs,
      });
      await customersLoaded;
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
      await this.loadingSpinner.waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900113-001: у нового техника на странице "Customers" отображается плейсхолдер
   * "The customers list is empty", таблица кастомеров не отображается.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmptyCustomersPlaceholder({
    customersEmptyListPage: customers,
    expectedResult,
  }: CustomersEmptyListFixtures): Promise<void> {
    // Шаг 1: открыть страницу "Customers".
    await customers.openCustomers();
    await customers.checkText(
      customers.emptyPlaceholder,
      data.texts.emptyPlaceholder,
      data.expected.placeholder,
    );
    await customers.checkElementCount(customers.visibleTableParts, 0, expectedResult);
  }
}
