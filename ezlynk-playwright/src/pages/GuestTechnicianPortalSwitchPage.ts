import { test, type Locator } from '@playwright/test';
import { GUEST_TECHNICIAN_PORTAL_SWITCH as data } from '../testdata/guestTechnicianPortalSwitch.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type GuestTechnicianPortalSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianPortalSwitchFixtures.js').test>[2]
>[0];

/**
 * Порталы флит-менеджера и техника кейса AA-900035-004 глазами пользователя без аккаунта техника.
 * Preconditions через web и IMAP регистрируют пользователя (новый адрес с меткой прогона), открывают
 * портал флит-менеджера кнопкой "Access now" в FLEET MANAGER; техник-работодатель "AA-900035 owner"
 * приглашает пользователя эмплои, приглашение принимается по письму; открывается "Logs". Сценарий
 * переключает портал меню 9dot (создаётся гостевой техник) и роль боковым меню; Cleanup возвращает
 * портал флит-менеджера и свою компанию.
 */
export class GuestTechnicianPortalSwitchPage extends PortalSwitchPage {
  /**
   * Находит кнопку "Access now" блока FLEET MANAGER онбординг-страницы.
   * @returns Локатор кнопки.
   */
  get fleetManagerAccessNowButton(): Locator {
    return this.page
      .locator('.mode-fleetmanager app-button-icon:visible')
      .filter({ hasText: data.texts.accessNow });
  }

  /**
   * Находит ссылку "Technician App Information" подменю "Settings" (может быть скрыта в свёрнутом подменю).
   * @returns Локатор ссылки.
   */
  get technicianAppInformationLink(): Locator {
    return this.page
      .locator('a[ng-click*="navigateToTechnicianAppPage"]')
      .filter({ hasText: data.texts.technicianAppInformation });
  }

  /**
   * Preconditions: пользователь кейса без аккаунта техника, с гостевым флит-менеджером и подтверждённой
   * ролью эмплои техника "AA-900035 owner" авторизован в портале флит-менеджера со своим аккаунтом;
   * открыта страница "Logs".
   */
  override async prepareCase(): Promise<void> {
    // Окно "EZ LYNK ELD subscription not active" появляется в портале флит-менеджера с задержкой
    // и перекрывает боковое меню: перед действиями оно закрывается кнопкой "Close".
    await this.page.addLocatorHandler(this.subscriptionModalText, async () => {
      // app-button теряет клик раньше 300 мс после отрисовки.
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        shownAt + data.buttonClickDelayMs,
      );
      await this.click(this.subscriptionCloseButton);
    });
    this.party = data.guestUser;
    this.employeeEmail = await this.selectGuestUserEmail();
    await this.openOwnFleetPortal();
    const missing = this.findMissingEmployeeRoles(await this.readAccountInfo()).filter(
      (alias) => alias === data.roles.technicianEmployee,
    );
    if (missing.length > 0) {
      await this.registerEmployeeRoles(missing);
      this.party = data.guestUser;
      this.email = this.employeeEmail;
      const code = await this.submitLogin(this.employeeEmail);
      if (code !== data.loginCodes.ok)
        throw new Error(`Подготовка: вход пользователя кейса не удался: ${code}`);
      if (
        this.findMissingEmployeeRoles(await this.readAccountInfo()).includes(
          data.roles.technicianEmployee,
        )
      )
        throw new Error('Подготовка: роль эмплои техника не подтверждена после приглашения');
      await this.openOwnFleetPortal();
    }
    this.email = this.employeeEmail;
    await this.click(this.logsLink);
    await this.waitForPortalUrl(data.logsUrl);
    await this.closeSwitchAppsHint();
    if (await this.hasOwnTechnician())
      throw new Error('Подготовка: у пользователя кейса уже есть свой аккаунт техника');
  }

  /**
   * Проверяет, есть ли у авторизованного пользователя свой аккаунт техника (активный или гостевой).
   * @returns true, если свой аккаунт техника уже есть.
   */
  async hasOwnTechnician(): Promise<boolean> {
    const roles = await this.readAccountRoles();
    return roles.includes(data.roles.technician) || roles.includes(data.technicianGuestRole);
  }

  /**
   * Перебирает адреса пользователя кейса с меткой прогона и оставляет авторизованным первый пригодный:
   * подтверждённый логин без аккаунта техника (свободный регистрируется, неподтверждённый подтверждается
   * по письму).
   * @returns Email пользователя кейса.
   */
  async selectGuestUserEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxGuestEmailAttempts; attempt++) {
      const email = data.guestUser.buildEmail(attempt);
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
      const skipReason =
        code !== data.loginCodes.ok
          ? `код входа ${code}`
          : (await this.hasOwnTechnician())
            ? 'уже есть свой аккаунт техника'
            : '';
      if (!skipReason) return email;
      test.info().annotations.push({
        type: 'prep',
        description: `Адрес пользователя №${attempt} пропущен: ${skipReason}`,
      });
    }
    throw new Error(`Нет пригодного адреса пользователя среди ${data.maxGuestEmailAttempts}`);
  }

  /**
   * Открывает портал флит-менеджера после входа без создания аккаунта техника: "Access now" в FLEET
   * MANAGER на онбординг-странице или 9dot "Fleet Manager" из роли эмплои техника; выбирает свою компанию.
   */
  async openOwnFleetPortal(): Promise<void> {
    await this.storeLinks
      .first()
      .or(this.customersLink)
      .or(this.logsLink)
      .first()
      .waitFor({ timeout: data.portalLoadTimeoutMs });
    if (await this.storeLinks.first().isVisible()) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.click(this.fleetManagerAccessNowButton);
      await this.waitForPortal(this.logsLink);
    } else if (!(await this.logsLink.isVisible())) {
      await this.selectPortal(data.texts.fleetManager, this.logsLink);
    }
    const roles = await this.readAccountRoles();
    await this.selectOwnAccount(
      roles.includes(data.roles.fleetManager)
        ? data.roles.fleetManager
        : data.fleetManagerGuestRole,
    );
  }

  /**
   * Cleanup: через 9dot возвращает пользователя в портал флит-менеджера и нажимает аватарку своей компании
   * в боковом меню, затем выходит из аккаунта и удаляет письма кейса. Гостевой техник не удаляется.
   * Сбой возврата не скрывает ошибку теста.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      await this.closeSwitchPortalMenu();
      if (!(await this.logsLink.isVisible()) && (await this.switchPortalToggle.isVisible()))
        await this.selectPortal(data.texts.fleetManager, this.logsLink);
      if (await this.logsLink.isVisible()) {
        await this.openSidebar();
        await this.click(this.ownCompanyItem);
        await this.waitForPortalUrl(data.companyUrl);
      }
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Возврат в свой аккаунт флит-менеджера не выполнен: ${String(error)}`,
      });
    }
    await this.cleanUpSession();
  }

  /**
   * Сценарий AA-900035-004: из "Logs" портала флит-менеджера меню 9dot открывает портал техника
   * и создаёт гостевой аккаунт техника; контрол своей компании открывает "Technician App Information";
   * "Roles Shared with Me" → "Employee at AA-900035 owner" открывает "Customers" работодателя.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkGuestTechnicianPortalSwitch({
    guestTechnicianPortalSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianPortalSwitchFixtures): Promise<void> {
    const technician = portal.getPortalItem(data.texts.technician);
    const fleetManager = portal.getPortalItem(data.texts.fleetManager);
    // Шаг 1: нажать 9dot.
    await portal.openSwitchPortalMenu();
    await portal.checkVisibility([technician, fleetManager], data.expected.portalOptions);
    await portal.checkPortalHighlighted(fleetManager, data.expected.currentPortalHighlighted);
    await portal.checkAttribute(
      technician,
      'class',
      data.activePortalClass,
      { not: true },
      data.expected.currentPortalHighlighted,
    );
    // Шаг 2: выбрать "Technician".
    await portal.click(technician);
    await portal.waitForPortal(portal.customersLink);
    await portal.checkUrl(
      portal.page,
      data.technicianPortalUrl,
      {},
      data.expected.technicianPortalOpened,
    );
    await portal.checkVisibility(portal.customersLink, data.expected.technicianPortalOpened);
    await portal.checkAccountRole(
      data.technicianGuestRole,
      {},
      data.expected.guestTechnicianAccount,
    );
    await portal.checkCurrentRole(data.technicianGuestRole, data.expected.guestTechnicianAccount);
    await portal.checkNotEmployeeTitle(data.expected.guestTechnicianAccount);
    // Шаг 3: повторно нажать 9dot.
    await portal.openSwitchPortalMenu();
    await portal.checkPortalHighlighted(technician, data.expected.technicianHighlighted);
    await portal.checkAttribute(
      fleetManager,
      'class',
      data.activePortalClass,
      { not: true },
      data.expected.technicianHighlighted,
    );
    // Шаг 4: открыть левое боковое меню (меню 9dot закрывается повторным нажатием).
    await portal.closeSwitchPortalMenu();
    await portal.openSidebar();
    // Шаг 5: нажать аватарку (плейсхолдер) и название своей компании.
    await portal.click(portal.ownCompanyItem);
    await portal.waitForPortalUrl(data.technicianAppInformationUrl);
    await portal.checkUrl(
      portal.page,
      data.technicianAppInformationUrl,
      {},
      data.expected.ownCompanyOpened,
    );
    await portal.checkClass(
      portal.technicianAppInformationLink,
      data.activeLinkClass,
      data.expected.ownCompanyOpened,
    );
    await portal.checkCurrentRole(data.technicianGuestRole, data.expected.ownCompanyOpened);
    // Шаг 6: открыть "Roles Shared with Me".
    await portal.openSidebar();
    // Пункты подменю — flyout: Playwright считает их видимыми и до раскрытия, поэтому раскрывается всегда.
    await portal.click(portal.rolesSharedWithMeToggle);
    // Шаг 7: выбрать "Employee at AA-900035 owner".
    await portal.click(portal.employeeAtOwnerItem);
    await portal.waitForPortalUrl(data.customersUrl);
    await portal.checkCurrentAccount(
      data.roles.technicianEmployee,
      data.ownerCompany,
      data.expected.employeeAccount,
    );
    await portal.checkText(
      portal.portalTitle,
      data.employeeTechnicianPortalTitle,
      data.expected.employeeAccount,
    );
    await portal.checkUrl(portal.page, data.customersUrl, {}, data.expected.ownerCustomers);
    await portal.checkVisibility(portal.customersList, data.expected.ownerCustomers);
    await portal.checkTextContains(
      portal.portalTitle,
      data.ownerCompany,
      data.expected.ownerCustomers,
    );
    await portal.checkClass(portal.customersLink, data.activeLinkClass, expectedResult);
  }
}
