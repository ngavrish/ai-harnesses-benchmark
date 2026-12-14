import { readFile } from 'node:fs/promises';
import {
  request,
  test,
  type APIRequestContext,
  type Download,
  type Locator,
  type Page,
} from '@playwright/test';
import { z } from 'zod';
import { VEHICLE_SHARING_PARAMS as data } from '../testdata/vehicleSharingParams.js';
import { WebPageObject } from './WebPageObject.js';

type VehicleSharingParamsFixtures = Parameters<
  Parameters<typeof import('../testdata/vehicleSharingParamsFixtures.js').test>[2]
>[0];

/** Параметр шаринга в сравниваемом виде: имя и упорядоченный список значений. */
export type SharingParameter = { name: string; values: string[] };

/** Ответ мобильного входа: токен доступа. */
const tokenSchema = z.object({ access_token: z.string().min(1) });

/** Ответ запроса параметров шаринга по Cal ID. */
const parametersSchema = z.array(
  z.object({
    id: z.number(),
    name: z.string(),
    values: z.array(z.object({ id: z.number(), value: z.string() })),
  }),
);

/** Ответ стенда с именем текущего файла конфигурации. */
const currentFileSchema = z.object({ result: z.string().min(1) });

/**
 * Находит все вхождения тега в фрагменте XML и возвращает их содержимое без пробелов по краям.
 * @param xml Фрагмент XML.
 * @param tag Имя тега.
 * @returns Содержимое тегов в порядке следования.
 */
export function findTagContents(xml: string, tag: string): string[] {
  const pattern = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g');
  return [...xml.matchAll(pattern)].map((match) => (match[1] ?? '').trim());
}

/**
 * Находит первое вхождение тега во фрагменте XML.
 * @param xml Фрагмент XML.
 * @param tag Имя тега.
 * @returns Содержимое тега или undefined, если тега нет.
 */
function findTagContent(xml: string, tag: string): string | undefined {
  return findTagContents(xml, tag)[0];
}

/**
 * Разворачивает диапазон параметра (min..max с шагом increment) в значения "<число> <единицы>",
 * как их возвращает запрос параметров.
 * @param range Содержимое тега range.
 * @returns Значения диапазона по возрастанию.
 */
function expandRange(range: string): string[] {
  const units = findTagContent(range, 'units') ?? '';
  const min = Number(findTagContent(range, 'min'));
  const max = Number(findTagContent(range, 'max'));
  const increment = Number(findTagContent(range, 'increment'));
  if (![min, max, increment].every(Number.isFinite) || increment <= 0) {
    throw new Error(`Некорректный диапазон параметра в файле: ${range}`);
  }
  const values: string[] = [];
  for (let value = min; value <= max; value += increment) {
    values.push(units ? `${value} ${units}` : String(value));
  }
  return values;
}

/**
 * Разбирает файл конфигурации шаринга и возвращает параметры блока, где указан Cal ID.
 * @param xml Содержимое скачанного XML-файла.
 * @param calId Тестовый Cal ID.
 * @returns Параметры шаринга блока Cal ID.
 */
export function parseFileParameters(xml: string, calId: string): SharingParameter[] {
  const withoutComments = xml.replace(/<!--[\s\S]*?-->/g, '');
  const block = findTagContents(withoutComments, 'configuration').find((configuration) =>
    findTagContents(configuration, 'calID').includes(calId),
  );
  if (!block) throw new Error(`В файле конфигурации нет блока с Cal ID ${calId}`);
  return findTagContents(block, 'parameter').map((parameter) => {
    const range = findTagContent(parameter, 'range');
    return {
      name: findTagContent(parameter, 'name') ?? '',
      values: [...findTagContents(parameter, 'value'), ...(range ? expandRange(range) : [])],
    };
  });
}

/**
 * Упорядочивает параметры по имени, чтобы сравнение не зависело от порядка параметров.
 * @param parameters Параметры шаринга.
 * @returns Новый список, упорядоченный по имени.
 */
function sortByName(parameters: SharingParameter[]): SharingParameter[] {
  return [...parameters].sort((left, right) => left.name.localeCompare(right.name));
}

/**
 * Страница администратора "Vehicle Sharing Configuration" ("Vehicle Sharing Details"):
 * скачивание текущего файла конфигурации и сравнение с запросом параметров шаринга по Cal ID.
 */
export class VehicleSharingParamsPage extends WebPageObject {
  /** Файлы, скачанные в ходе теста. */
  private readonly downloads: Download[] = [];

  /** Контекст запросов мобильной сессии. */
  private mobileContext?: APIRequestContext;

  /** Имя текущего файла конфигурации из ответа стенда. */
  currentFileName = '';

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит заголовок страницы "Vehicle Sharing Details".
   * @returns Локатор заголовка.
   */
  get pageTitle(): Locator {
    return this.page.locator('app-vehicle-parameters .top-bar-container__title');
  }

  /**
   * Находит имя текущего файла конфигурации (ссылка скачивания).
   * @returns Локатор имени файла.
   */
  get fileNameLink(): Locator {
    return this.page.locator('app-vehicle-parameters .admin-config-subtitle__link');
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
    await test.step(`Дождаться входа в портал [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает "Vehicle Sharing Configuration" (пункт меню "Vehicle Configuration") по его адресу —
   * при размере окна теста боковое меню свёрнуто — и дожидается заголовка и имени текущего файла.
   */
  async openVehicleSharingConfiguration(): Promise<void> {
    const { baseUrl } = data.adminCredentials;
    const currentFile = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.currentFile && response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    await test.step(`Открыть раздел [путь=${data.routes.vehicleParameters}]`, async () => {
      await this.page.goto(new URL(data.routes.vehicleParameters, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    this.currentFileName = currentFileSchema.parse(await (await currentFile).json()).result;
    await this.checkText(this.pageTitle, data.pageTitle);
    await this.checkText(this.fileNameLink, this.currentFileName);
  }

  /**
   * Выполняет Preconditions: администратор вошёл, открыт раздел "Vehicle Sharing Configuration",
   * на странице показан файл текущей конфигурации.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openVehicleSharingConfiguration();
  }

  /**
   * Выполняет запрос параметров шаринга для Cal ID в мобильной сессии и запоминает параметры.
   * @param calId Тестовый Cal ID.
   * @returns Параметры шаринга из ответа.
   */
  requestSharingParameters(calId: string): Promise<SharingParameter[]> {
    return test.step(`Выполнить запрос параметров шаринга [CalId=${calId}, api=${data.api.parameters}, версия=${data.mobileApiVersion}]`, async () => {
      const { baseUrl, email, password } = data.mobileCredentials;
      const context = await request.newContext({ baseURL: new URL(baseUrl).origin });
      this.mobileContext = context;
      const tokenResponse = await context.post(data.api.token, {
        form: { grant_type: 'password', username: email, password },
      });
      if (!tokenResponse.ok()) {
        throw new Error(`Мобильный вход не выполнен: ${tokenResponse.status()}`);
      }
      const token = tokenSchema.parse(await tokenResponse.json()).access_token;
      const response = await context.get(data.api.parameters, {
        params: { calId },
        headers: { Authorization: `Bearer ${token}`, 'X-Api-Version': data.mobileApiVersion },
      });
      if (!response.ok()) {
        throw new Error(
          `Запрос параметров шаринга не выполнен: ${response.status()} ${await response.text()}`,
        );
      }
      return parametersSchema.parse(await response.json()).map((parameter) => ({
        name: parameter.name,
        values: parameter.values.map((value) => value.value),
      }));
    });
  }

  /**
   * Нажимает имя текущего файла конфигурации и дожидается скачивания.
   * @returns Скачивание файла.
   */
  async saveConfigurationFile(): Promise<Download> {
    const pendingDownload = this.page.waitForEvent('download', { timeout: data.loginTimeoutMs });
    await this.click(this.fileNameLink);
    const download =
      await test.step(`Дождаться скачивания файла [файл=${this.currentFileName}]`, () =>
        pendingDownload);
    this.downloads.push(download);
    return download;
  }

  /**
   * Читает скачанный файл конфигурации и извлекает параметры для Cal ID.
   * @param download Скачивание файла конфигурации.
   * @param calId Тестовый Cal ID.
   * @returns Параметры шаринга из файла.
   */
  readFileParameters(download: Download, calId: string): Promise<SharingParameter[]> {
    return test.step(`Прочитать параметры из файла [файл=${download.suggestedFilename()}, CalId=${calId}]`, async () => {
      const failure = await download.failure();
      if (failure) throw new Error(`Файл конфигурации не скачан: ${failure}`);
      return parseFileParameters(await readFile(await download.path(), 'utf-8'), calId);
    });
  }

  /**
   * Удаляет файлы, скачанные в ходе теста.
   */
  async deleteDownloadedFiles(): Promise<void> {
    for (const download of this.downloads.splice(0)) await download.delete();
  }

  /**
   * Закрывает контекст запросов мобильной сессии.
   */
  async disposeMobileSession(): Promise<void> {
    const context = this.mobileContext;
    this.mobileContext = undefined;
    await context?.dispose();
  }

  /**
   * Сценарий AA-901215-001: параметры шаринга из запроса для Cal ID совпадают с параметрами
   * этого Cal ID в скачанном файле конфигурации.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkParamsMatchFile({
    vehicleSharingParamsPage: page,
    expectedResult,
  }: VehicleSharingParamsFixtures): Promise<void> {
    // Шаг 1: запрос параметров шаринга для Cal ID; параметры записаны.
    const requestParameters = await page.requestSharingParameters(data.calId);
    await page.checkMinimum(
      requestParameters.length,
      1,
      `число параметров шаринга в ответе запроса для ${data.calId}`,
    );
    // Шаг 2: скачивание файла конфигурации нажатием на его имя.
    const download = await page.saveConfigurationFile();
    await page.checkEqual(
      download.suggestedFilename(),
      page.currentFileName,
      'имя скачанного файла конфигурации',
    );
    const fileParameters = await page.readFileParameters(download, data.calId);
    // 2.1: параметры из запроса совпадают с параметрами Cal ID в скачанном файле.
    await page.checkDeepEqual(
      sortByName(requestParameters),
      sortByName(fileParameters),
      `${data.expected.paramsMatch} Параметры запроса и файла`,
      expectedResult,
    );
  }
}
