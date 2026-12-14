import { test, type Locator } from '@playwright/test';
import { FLEET_EMPLOYEE_RELOGIN as data } from '../testdata/fleetEmployeeRelogin.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type FleetEmployeeReloginFixtures = Parameters<
  Parameters<typeof import('../testdata/fleetEmployeeReloginFixtures.js').test>[2]
>[0];

/**
 * Страница входа и портал флит-менеджера кейса AA-900016-002 глазами эмплои флит-менеджера.
 * Preconditions готовят подтверждённого флит-менеджера кейса ("Access now" в FLEET MANAGER и форма аккаунта),
 * который приглашает эмплои кейса через "INVITE EMPLOYEE" на странице "Employees"; эмплои принимает
 * приглашение по письму с паролем TEST_PASSWORD, выбирает портал флит-менеджера и выходит с сохранением
 * cookie SignHistory. Сценарий входит эмплои повторно и проверяет "Logs" и меню 9dot; Cleanup закрывает
 * 9dot, выходит из аккаунта и удаляет письма кейса.
 */
export class FleetEmployeeReloginPage extends PortalSwitchPage {
  /**
   * Находит видимую кнопку "Access now" в блоке FLEET MANAGER онбординг-страницы.
   * @returns Локатор кнопки.
   */
  get fleetManagerAccessNowButton(): Locator {
    return this.page
      .locator('.mode-fleetmanager app-button-icon:visible')
      .filter({ hasText: data.texts.accessNow });
  }

  /**
   * Находит пункт "Technician" меню 9dot (создание аккаунта main company техника).
   * @returns Локатор пункта.
   */
  get technicianPortal(): Locator {
    return this.getPortalItem(data.texts.technician);
  }

  /**
   * "First name" и "Last name" эмплои кейса в окне "INVITE EMPLOYEE".
   * @returns Имя и фамилия приглашаемого.
   */
  override get inviteeName(): { firstName: string; lastName: string } {
    return data.invitee;
  }

  /**
   * Preconditions: эмплои флит-менеджера кейса принял приглашение, выбрал портал флит-менеджера
   * в текущем браузере и вышел из аккаунта через меню пользователя; открыта страница "LOG IN TO EZ LYNK".
   */
  override async prepareCase(): Promise<void> {
    await this.handleSubscriptionModal();
    this.party = {
      /**
       * Строит адрес флит-менеджера кейса с учётом повтора теста.
       * @param attempt Номер адреса, начиная с 1.
       * @returns Адрес флит-менеджера.
       */
      buildEmail: (attempt) => data.buildFleetManagerEmail(attempt, this.repeat),
      technicianForm: { name: data.fleetForm.carrierName, phone: '' },
      fleetForm: data.fleetForm,
    };
    this.employeeEmail = await this.selectFleetEmployeeEmail();
    this.email = this.employeeEmail;
    await this.openFleetManagerPortal();
    await this.checkCurrentRole(data.roles.fleetManagerEmployee);
    await this.closeSwitchAppsHint();
    // Выход без clearCookies: cookie SignHistory хранит выбранный портал для повторного входа.
    await this.logOutThroughUserMenu();
    await this.loginEmailInput.waitFor({ timeout: data.portalLoadTimeoutMs });
  }

  /**
   * Перебирает адреса эмплои кейса и оставляет авторизованным первый пригодный: эмплои флит-менеджера,
   * принявшего приглашение ранее, или свободный адрес (флит-менеджер приглашает, эмплои принимает).
   * @returns Email эмплои кейса.
   */
  async selectFleetEmployeeEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      this.employeeEmail = data.buildEmployeeEmail(attempt, this.repeat);
      let code = await this.submitLogin(this.employeeEmail);
      if (code === data.loginCodes.unknownEmail) {
        await this.registerFleetEmployee();
        code = await this.submitLogin(this.employeeEmail);
      }
      if (code === data.loginCodes.ok && (await this.hasFleetEmployeeAccount()))
        return this.employeeEmail;
      test.info().annotations.push({
        type: 'prep',
        description: `Адрес эмплои №${attempt} пропущен: код входа ${code}`,
      });
    }
    throw new Error(`Нет пригодного адреса эмплои среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Проверяет наличие у пользователя подтверждённого аккаунта эмплои флит-менеджера.
   * @returns true, если такой аккаунт есть.
   */
  async hasFleetEmployeeAccount(): Promise<boolean> {
    const accounts = ((await this.readAccountInfo()).realms ?? []).flatMap(
      (realm) => realm.userAccounts ?? [],
    );
    test.info().annotations.push({
      type: 'prep-accounts',
      description: accounts.map((a) => `${a.roleRealm?.alias}:${String(a.isConfirmed)}`).join(', '),
    });
    return accounts.some(
      (a) => a.roleRealm?.alias === data.roles.fleetManagerEmployee && a.isConfirmed === true,
    );
  }

  /**
   * Флит-менеджер кейса приглашает эмплои через "INVITE EMPLOYEE" страницы "Employees",
   * эмплои принимает приглашение по письму с паролем TEST_PASSWORD.
   */
  async registerFleetEmployee(): Promise<void> {
    this.email = await this.selectFleetManagerEmail();
    await this.ensureOwnFleetManager();
    await this.confirmEmployeeInvite(await this.sendFleetInvite());
  }

  /**
   * Перебирает адреса флит-менеджера кейса и оставляет авторизованным первый пригодный: подтверждённый
   * логин, неподтверждённый (подтверждает кнопкой "Confirm login" из письма) или свободный (регистрирует
   * на странице "Create a login").
   * @returns Email флит-менеджера кейса.
   */
  async selectFleetManagerEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = this.party.buildEmail(attempt);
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
      if (code === data.loginCodes.ok) return email;
      test.info().annotations.push({
        type: 'prep',
        description: `Адрес флит-менеджера №${attempt} пропущен: код входа ${code}`,
      });
    }
    throw new Error(
      `Нет пригодного адреса флит-менеджера среди ${data.maxEmailAttempts} вариантов`,
    );
  }

  /**
   * Дожидается онбординг-страницы, портала техника, портала или формы аккаунта флит-менеджера после входа
   * и открывает портал флит-менеджера: "Access now" в FLEET MANAGER на онбординге, 9dot "Fleet Manager"
   * в портале техника.
   */
  override async openFleetManagerPortal(): Promise<void> {
    const accountForm = this.getAccountInput('firstName');
    await this.storeLinks
      .first()
      .or(this.customersLink)
      .or(this.logsLink)
      .or(accountForm)
      .first()
      .waitFor({ timeout: data.portalLoadTimeoutMs });
    if (await this.storeLinks.first().isVisible()) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.click(this.fleetManagerAccessNowButton);
      await this.logsLink.or(accountForm).first().waitFor({ timeout: data.portalLoadTimeoutMs });
    } else if (await this.customersLink.isVisible()) {
      await this.selectPortal(/^\s*Fleet Manager\s*$/, this.logsLink);
    }
    if (await this.logsLink.isVisible()) await this.waitForPortal(this.logsLink);
  }

  /**
   * Шаг 3: нажимает "Log in" после задержки app-button и дожидается любого портала (путь портала
   * флит-менеджера — /eld/wp/...) и окончания глобальной загрузки.
   */
  override async submitRelogin(): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.logInSubmitButton);
    await test.step(`Дождаться портала после входа [путь=${data.portalPath}]`, async () => {
      await this.page.waitForURL((url) => data.portalPath.test(url.pathname), {
        timeout: data.portalLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.portalLoadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900016-002: повторный вход эмплои флит-менеджера, ранее выбравшего портал флит-менеджера,
   * открывает "Logs" портала флит-менеджера; меню 9dot предлагает "Technician" (создание main company)
   * и не содержит пунктов администратора или сотрудника поддержки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetEmployeeRelogin({
    fleetEmployeeReloginPage: relogin,
    expectedResult,
  }: FleetEmployeeReloginFixtures): Promise<void> {
    await relogin.checkTextContains(
      relogin.loginHeader,
      data.texts.loginHeader,
      data.expected.loginForm,
    );
    await relogin.checkVisibility(
      [relogin.loginEmailInput, relogin.loginPasswordInput, relogin.logInSubmitButton],
      data.expected.loginForm,
    );
    // Шаги 1–2: ввести Email и пароль эмплои на странице "LOG IN TO EZ LYNK".
    await relogin.fill(relogin.loginEmailInput, relogin.employeeEmail, { sensitive: true });
    await relogin.fill(relogin.loginPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    // Шаг 3: нажать "Log in".
    await relogin.submitRelogin();
    await relogin.checkUrl(relogin.page, data.logsUrl, {}, data.expected.logs);
    await relogin.checkVisibility(relogin.logList, data.expected.logs);
    await relogin.checkText(relogin.portalTitle, data.employeePortalTitle, data.expected.logs);
    await relogin.checkClass(relogin.logsLink, data.activeLinkClass, data.expected.logs);
    await relogin.checkCurrentRole(data.roles.fleetManagerEmployee, data.expected.logs);
    await relogin.checkVisibility(relogin.switchPortalToggle, data.expected.nineDot);
    // Шаг 4: нажать 9dot.
    await relogin.openSwitchPortalMenu();
    await relogin.checkVisibility(relogin.technicianPortal, data.expected.mainCompany);
    await relogin.checkAccountRole(data.roles.technician, { not: true }, data.expected.mainCompany);
    await relogin.checkPatternAbsent(
      await relogin.readSwitchPortalMenuText(),
      data.forbiddenPortals,
      'Текст меню 9dot',
      expectedResult,
    );
  }
}
