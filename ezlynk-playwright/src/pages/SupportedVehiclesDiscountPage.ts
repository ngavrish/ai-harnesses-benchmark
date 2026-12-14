import { test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { SUPPORTED_VEHICLES_DISCOUNT as data } from '../testdata/supportedVehiclesDiscount.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';
import { WebPageObject } from './WebPageObject.js';

type SupportedVehiclesDiscountFixtures = Parameters<
  Parameters<typeof import('../testdata/supportedVehiclesDiscountFixtures.js').test>[2]
>[0];

/**
 * Экранирует спецсимволы регулярного выражения, чтобы текст совпадал буквально.
 * @param text Исходный текст.
 * @returns Шаблон для RegExp.
 */
function createLiteralPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Тип машин из API списка поддерживаемых машин техника. */
type VehicleCapability = {
  name: string;
  calibrationIdentifications: { name: string; isOnDiscount: boolean }[];
};

/** Файл конфигурации для выбора в окне "select a file". */
type ConfigFile = { name: string; mimeType: string; buffer: Buffer };

/** Отображение цены Cal ID в списке техника. */
type DiscountPriceState = {
  hasDiscount: boolean;
  oldPriceStruck: boolean;
  oldPriceLeftOfNew: boolean;
};

/** Страница администратора "Supported Vehicles" и вторая сессия техника A со списком машин. */
export class SupportedVehiclesDiscountPage extends WebPageObject {
  /** Браузерный контекст второй сессии техника A. */
  private technicianContext?: BrowserContext;

  /** Страница "Supported Vehicles" техника A во второй сессии. */
  private technician?: SupportedVehiclesPage;

  /** Исходный файл для восстановления (собирается в Preconditions). */
  private originalFile?: ConfigFile;

  /** Файл со скидкой для старого Cal ID кейса. */
  private discountFile?: ConfigFile;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит ссылку "select a file" области загрузки файла.
   * @returns Локатор ссылки выбора файла.
   */
  get selectFileLink(): Locator {
    return this.page
      .locator('.file-uploader-container .placeholder-text-link')
      .filter({ hasText: data.selectFileText });
  }

  /**
   * Находит кнопку "Submit" загрузки файла.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.page
      .locator('.admin-config-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${data.submitText}\\s*$`) });
  }

  /**
   * Возвращает страницу "Supported Vehicles" техника A.
   * @returns Объект страницы второй сессии.
   */
  get technicianPage(): SupportedVehiclesPage {
    if (!this.technician) throw new Error('Сессия техника A не открыта');
    return this.technician;
  }

  /**
   * Находит строку Cal ID кейса в списке машин техника.
   * @returns Локатор строки.
   */
  get calIdRow(): Locator {
    return this.technicianPage.vehicleRows.filter({
      has: this.technicianPage.page.locator('.section-calId', {
        hasText: new RegExp(`^\\s*${data.calId}\\s*$`),
      }),
    });
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает страницу администратора "Supported Vehicles" и ждёт сведений о текущем файле.
   */
  async openAdminSupportedVehicles(): Promise<void> {
    const { baseUrl } = data.adminCredentials;
    await test.step(`Открыть раздел [путь=${data.routes.supportedVehicles}]`, async () => {
      await this.page.goto(new URL(data.routes.supportedVehicles, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
      // Имя текущего файла выводится после ответа GET .../file; до него страница под загрузкой.
      await this.page
        .locator('.admin-config-subtitle__link')
        .waitFor({ timeout: data.loginTimeoutMs });
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
    });
    await this.waitFor(this.selectFileLink);
  }

  /**
   * Читает текст ответа API сессией администратора.
   * @param path Путь API.
   * @returns Тело ответа.
   */
  readApiText(path: string): Promise<string> {
    return test.step(`Прочитать ответ API [api=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.adminCredentials.baseUrl).href,
      );
      if (!response.ok()) throw new Error(`Запрос ${path} вернул ${response.status()}`);
      return response.text();
    });
  }

  /**
   * Готовит файлы кейса: исходный — текущая конфигурация со списками Cal ID из списка техника
   * (хранимый файл стенда устарел и не проходит проверку), со скидкой — Cal ID кейса в oldCalIds.
   */
  async buildConfigFiles(): Promise<void> {
    const xml = await this.readApiText(data.api.config);
    const capabilities = JSON.parse(
      await this.readApiText(data.api.capabilities),
    ) as VehicleCapability[];
    // Исходное состояние: Cal ID кейса без скидки (след неудачного Cleanup не переносится).
    let original = xml
      .replace(
        new RegExp(
          `(<oldCalIds>(?:(?!</oldCalIds>)[\\s\\S])*?)\\s*<calID>${data.calId}</calID>`,
          'g',
        ),
        '$1',
      )
      .replace(/<oldCalIdsDiscount4Weeks>\d+</g, '<oldCalIdsDiscount4Weeks>0<')
      .replace(/<oldCalIdsDiscountPermanent>\d+</g, '<oldCalIdsDiscountPermanent>0<');
    for (const type of capabilities) {
      if (type.calibrationIdentifications.length === 0) continue;
      const list = new RegExp(
        `(<name>${createLiteralPattern(type.name)}</name>\\s*<calIDs>\\s*<newCalIds>)[\\s\\S]*?(\\s*</newCalIds>)`,
      );
      if (!list.test(original)) throw new Error(`В конфигурации нет типа машин ${type.name}`);
      const ids = type.calibrationIdentifications.map(
        ({ name }) => `\r\n\t\t\t\t<calID>${name}</calID>`,
      );
      original = original.replace(
        list,
        (_match, start: string, end: string) => start + ids.join('') + end,
      );
    }
    // Скидка вписывается в первый тип машин (Diesel vehicles), где и находится Cal ID кейса.
    const firstType = capabilities[0]?.calibrationIdentifications ?? [];
    if (!firstType.some(({ name }) => name === data.calId)) {
      throw new Error(`Cal ID ${data.calId} не в первом типе машин`);
    }
    const caseCalId = new RegExp(`\\s*<calID>${data.calId}</calID>`);
    if (original.match(new RegExp(caseCalId.source, 'g'))?.length !== 1) {
      throw new Error(`Cal ID ${data.calId} должен встречаться в конфигурации ровно один раз`);
    }
    const discount = original
      .replace(caseCalId, '')
      .replace('<oldCalIds>', `<oldCalIds>\r\n\t\t\t\t<calID>${data.calId}</calID>`)
      .replace(
        /<oldCalIdsDiscount4Weeks>\d+</,
        `<oldCalIdsDiscount4Weeks>${data.oldCalIdsDiscount.fourWeeks}<`,
      )
      .replace(
        /<oldCalIdsDiscountPermanent>\d+</,
        `<oldCalIdsDiscountPermanent>${data.oldCalIdsDiscount.permanent}<`,
      );
    const { mimeType } = data.files;
    this.originalFile = { name: data.files.original, mimeType, buffer: Buffer.from(original) };
    this.discountFile = { name: data.files.discount, mimeType, buffer: Buffer.from(discount) };
  }

  /**
   * Выполняет Preconditions: администратор на "Supported Vehicles", файлы кейса собраны,
   * техник A во второй сессии на странице "Customers".
   * @param browser Браузер теста для второй сессии.
   */
  async prepareCase(browser: Browser): Promise<void> {
    await this.logIn();
    await this.openAdminSupportedVehicles();
    await this.buildConfigFiles();
    this.technicianContext = await browser.newContext();
    this.technician = new SupportedVehiclesPage(await this.technicianContext.newPage());
    await this.prepareTechnician();
  }

  /**
   * Ждёт загрузки страницы "Customers" техника: ответ списка клиентов, данные пользователя, спиннеры.
   * @param customersLoaded Ожидание ответа списка клиентов, зарегистрированное до перехода.
   */
  async waitForCustomers(customersLoaded: Promise<unknown>): Promise<void> {
    const technician = this.technicianPage;
    await test.step(`Дождаться загрузки стартовой страницы [путь=${data.routes.customers}]`, async () => {
      await technician.page.waitForURL(new RegExp(`${data.routes.customers}(\\?|$)`), {
        timeout: data.loginTimeoutMs,
      });
      await customersLoaded;
      await technician.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
      await technician.visibleSpinner.waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Готовит вторую сессию: вход техником A и загруженная страница "Customers".
   * Стенд иногда зависает на общем загрузчике после "Access now" — тогда страница обновляется один раз.
   */
  async prepareTechnician(): Promise<void> {
    const technician = this.technicianPage;
    /**
     * Регистрирует ожидание ответа списка клиентов до перехода на страницу.
     * @returns Ожидание ответа.
     */
    const waitForCustomerList = () =>
      technician.page.waitForResponse(
        (response) => new URL(response.url()).pathname === data.api.customerList,
        { timeout: data.loginTimeoutMs },
      );
    const firstLoad = waitForCustomerList();
    firstLoad.catch(() => undefined);
    await technician.logIn();
    try {
      await this.waitForCustomers(firstLoad);
    } catch {
      const secondLoad = waitForCustomerList();
      secondLoad.catch(() => undefined);
      await test.step(`Открыть заново страницу техника [путь=${data.routes.customers}]`, () =>
        technician.page.goto(new URL(data.routes.customers, data.adminCredentials.baseUrl).href, {
          timeout: data.loginTimeoutMs,
        }));
      await this.waitForCustomers(secondLoad);
    }
  }

  /**
   * Шаги 1–2: нажимает "select a file" и выбирает файл в окне выбора.
   * @param file Файл для выбора.
   */
  async selectFile(file: ConfigFile | undefined): Promise<void> {
    if (!file) throw new Error('Файл кейса не подготовлен');
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.uploadTimeoutMs });
    chooser.catch(() => undefined);
    await this.click(this.selectFileLink);
    await test.step(`Выбрать файл [файл=${file.name}]`, async () => {
      await (await chooser).setFiles(file);
    });
  }

  /**
   * Шаг 3: нажимает "Submit" и ждёт успешного сохранения конфигурации.
   */
  async submitFile(): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.config,
      { timeout: data.uploadTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(this.submitButton);
    await test.step(`Дождаться сохранения файла [api=${data.api.config}]`, async () => {
      const response = await saved;
      if (!response.ok()) {
        throw new Error(`Файл не принят: ${response.status()} ${await response.text()}`);
      }
    });
  }

  /**
   * Читает, как отображается цена Cal ID кейса: есть ли цена со скидкой, перечёркнута ли
   * старая цена (линия ::after у .full-price) и стоит ли она слева от новой.
   * @returns Состояние цены первого плана со скидкой.
   */
  async readDiscountPrice(): Promise<DiscountPriceState> {
    await this.waitFor(this.calIdRow);
    // Цена со скидкой рисуется вместе со строкой; ждём её, чтобы не прочитать строку раньше времени.
    // Если её нет, ожидание не роняет тест: отсутствие скидки фиксирует проверка 4.1.
    await this.waitFor(
      this.calIdRow.locator('.tokens-value_has-discount .full-price').first(),
    ).catch(() => undefined);
    return test.step(`Прочитать цену со скидкой [cal_id=${data.calId}]`, async () => {
      const discounted = this.calIdRow.locator('.tokens-value_has-discount');
      if ((await discounted.count()) === 0) {
        return { hasDiscount: false, oldPriceStruck: false, oldPriceLeftOfNew: false };
      }
      return discounted.first().evaluate((value) => {
        const oldPrice = value.querySelector('.full-price');
        const newPrice = value.querySelector('app-icon:not(.full-price)');
        if (!oldPrice || !newPrice) {
          return { hasDiscount: true, oldPriceStruck: false, oldPriceLeftOfNew: false };
        }
        const line = getComputedStyle(oldPrice, '::after');
        const oldBox = oldPrice.getBoundingClientRect();
        const lineWidth = parseFloat(line.width);
        const lineTop = parseFloat(line.top);
        return {
          hasDiscount: true,
          oldPriceStruck:
            line.content !== 'none' &&
            parseFloat(line.height) > 0 &&
            lineTop >= oldBox.height * 0.25 &&
            lineTop <= oldBox.height * 0.75 &&
            lineWidth >= oldBox.width * 0.9 &&
            line.backgroundColor !== 'rgba(0, 0, 0, 0)',
          oldPriceLeftOfNew: oldBox.right <= newPrice.getBoundingClientRect().left,
        };
      });
    });
  }

  /**
   * Cleanup: на странице "Supported Vehicles" администратора загружает исходный файл
   * и проверяет, что у Cal ID кейса больше нет скидки.
   */
  async restoreOriginalFile(): Promise<void> {
    if (!this.originalFile) return;
    await this.openAdminSupportedVehicles();
    await this.selectFile(this.originalFile);
    await this.submitFile();
    const capabilities = JSON.parse(
      await this.readApiText(data.api.capabilities),
    ) as VehicleCapability[];
    const entry = capabilities
      .flatMap((type) => type.calibrationIdentifications)
      .find(({ name }) => name === data.calId);
    await this.checkDeepEqual(
      { present: Boolean(entry), isOnDiscount: entry?.isOnDiscount ?? false },
      { present: true, isOnDiscount: false },
      `Cal ID ${data.calId} после восстановления`,
    );
  }

  /**
   * Закрывает вторую сессию техника A.
   */
  async closeTechnicianSession(): Promise<void> {
    const context = this.technicianContext;
    this.technicianContext = undefined;
    this.technician = undefined;
    await context?.close();
  }

  /**
   * Сценарий AA-901116-001: администратор загружает файл со скидкой, техник A видит у Cal ID
   * перечёркнутую старую цену слева от новой.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOldCalIdDiscount({
    supportedVehiclesDiscountPage: page,
    expectedResult,
  }: SupportedVehiclesDiscountFixtures): Promise<void> {
    // Шаги 1–2: "select a file" → файл со скидкой.
    await page.selectFile(page.discountFile);
    // Шаг 3: "Submit".
    await page.submitFile();
    // Шаг 4: техник A открывает "Supported Vehicles" и находит Cal ID.
    await page.technicianPage.openSupportedVehicles();
    const price = await page.readDiscountPrice();
    // 4.1: старая перечёркнутая цена слева от новой цены со скидкой.
    await page.checkDeepEqual(
      price,
      data.expectedPrice,
      `Цена Cal ID ${data.calId}`,
      expectedResult,
    );
  }
}
