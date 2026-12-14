import {
  applyChecklistMetadata,
  formatChecklistEnvironment,
  localizeChecklistCategories,
} from './checklist-metadata.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const DEFAULT_ALLURE_SERVICE_URL = 'http://allure.local:5050/allure-docker-service';
export const DEFAULT_ALLURE_PROJECT_ID = 'ezlynk-aa-web';

/**
 * Выбирает проект Allure для слоя тестов или использует явно заданный проект.
 * @param layer — Имя слоя web, api, mobile, native, e2e или umbrella.
 * @param override — Явное имя проекта, имеющее приоритет над слоем.
 * @returns Идентификатор проекта Allure.
 */
export function getAllureProjectForLayer(layer, override) {
  if (override) return override;
  const projects = {
    web: 'ezlynk-aa-web',
    api: 'ezlynk-aa-api',
    native: 'ezlynk-aa-android',
    android: 'ezlynk-aa-android',
    mobile: 'ezlynk-aa-android',
    e2e: 'ezlynk-aa-e2e',
    umbrella: 'ezlynk-aa-e2e',
  };
  const project = projects[layer];
  if (typeof project !== 'string')
    throw new Error(
      'Укажите AUTH_SUITE, TEST_PROJECT или ALLURE_PROJECT_ID для выбора проекта отчёта',
    );
  return project;
}

/** HTTP publishing shared by every test runner. Only raw Allure files are uploaded. */
export class AllureService {
  /**
   * Проверяет адрес сервиса и ограничения публикации, сохраняет параметры HTTP-запросов и блокировки.
   * @param options — Адрес сервиса, проект, тайм-аут, размер пакета и каталог блокировок.
   */
  constructor({
    baseUrl = DEFAULT_ALLURE_SERVICE_URL,
    projectId = DEFAULT_ALLURE_PROJECT_ID,
    timeoutMs = 120_000,
    batchBytes = 8 * 1024 * 1024,
    lockRoot = path.join(os.tmpdir(), 'ezlynk-allure-publish'),
  } = {}) {
    const url = new URL(baseUrl);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new Error(
        'Адрес Allure должен использовать HTTP(S) и не содержать учётных данных или параметров запроса',
      );
    }
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(projectId))
      throw new Error('Недопустимый идентификатор проекта Allure');
    if (
      !Number.isFinite(timeoutMs) ||
      timeoutMs <= 0 ||
      !Number.isFinite(batchBytes) ||
      batchBytes <= 0
    ) {
      throw new Error('Тайм-аут Allure и размер пакета должны быть больше нуля');
    }
    this.baseUrl = url.href.replace(/\/$/, '');
    this.projectId = projectId;
    this.timeoutMs = timeoutMs;
    this.batchBytes = batchBytes;
    this.lockRoot = lockRoot;
  }

  /**
   * Выполняет JSON-запрос к сервису Allure с тайм-аутом; отвергает перенаправления, ошибки HTTP и некорректный JSON.
   * @param endpoint — Путь запроса относительно сервиса.
   * @param options — HTTP-метод, тело, query-параметры и разрешение ответа 404.
   * @returns Разобранный JSON либо null для разрешённого ответа 404.
   */
  async request(endpoint, { method = 'GET', body, query = {}, allowNotFound = false } = {}) {
    const url = new URL(`${this.baseUrl}${endpoint}`);
    for (const [key, value] of Object.entries(query)) if (value) url.searchParams.set(key, value);
    let response;
    try {
      response = await fetch(url, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: body ? { 'content-type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error(
        `Allure ${method} ${endpoint} не выполнен или превысил время ожидания; локальные результаты сохранены`,
      );
    }
    if (allowNotFound && response.status === 404) return null;
    if (!response.ok)
      throw new Error(
        `Allure ${method} ${endpoint} вернул HTTP ${response.status}; локальные результаты сохранены`,
      );
    try {
      return await response.json();
    } catch {
      throw new Error(`Allure ${endpoint} вернул некорректный JSON`);
    }
  }

  /**
   * Проверяет наличие проекта Allure и создаёт его при отсутствии, учитывая параллельное создание другим процессом.
   */
  async ensureProject() {
    const endpoint = `/projects/${encodeURIComponent(this.projectId)}`;
    if (await this.request(endpoint, { allowNotFound: true })) return;
    try {
      await this.request('/projects', { method: 'POST', body: { id: this.projectId } });
    } catch (error) {
      // Another publisher may have created it after our lookup. Never accept other failures.
      if (!(await this.request(endpoint, { allowNotFound: true }))) throw error;
    }
  }

  /**
   * Последовательно выполняет публикации одного проекта под файловой блокировкой и освобождает её при любом исходе.
   * @param operation — Асинхронная операция публикации.
   * @returns Результат защищённой операции.
   */
  async runWithLock(operation) {
    await fs.mkdir(this.lockRoot, { recursive: true });
    const key = createHash('sha256').update(`${this.baseUrl}/${this.projectId}`).digest('hex');
    const lock = path.join(this.lockRoot, key);
    const deadline = Date.now() + this.timeoutMs;
    while (true) {
      try {
        await fs.mkdir(lock);
        break;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if (Date.now() >= deadline)
          throw new Error(
            `Публикация Allure занята другим процессом: ${lock}. Перед удалением блокировки убедитесь, что процесс публикации завершён.`,
          );
        await delay(200);
      }
    }
    try {
      return await operation();
    } finally {
      await fs.rmdir(lock);
    }
  }

  /**
   * Проверяет локальные результаты, загружает их пакетами и формирует отчёт с сохранением истории предыдущих запусков.
   * @param options — Каталог результатов и метаданные выполнения executionName, executionFrom, executionType.
   * @returns Проверенная ссылка на отчёт, проект, число файлов и время публикации.
   */
  async publish({
    resultsDir,
    executionName = 'EZ LYNK tests',
    executionFrom,
    executionType = 'local',
  }) {
    // Validate/read everything before touching the remote results buffer.
    const files = await collectResults(resultsDir);
    const batches = [];
    let batch = [],
      bytes = 0;
    for (const file of files) {
      const size = Buffer.byteLength(JSON.stringify(file));
      if (batch.length && bytes + size > this.batchBytes) {
        batches.push(batch);
        batch = [];
        bytes = 0;
      }
      // A large attachment is sent on its own, without splitting the Allure file.
      batch.push(file);
      bytes += size;
    }
    if (batch.length) batches.push(batch);
    return this.runWithLock(async () => {
      await this.ensureProject();
      const query = { project_id: this.projectId };
      // This clears pending raw results only. Generated reports and history are retained.
      await this.request('/clean-results', { query });
      for (const results of batches)
        await this.request('/send-results', { method: 'POST', query, body: { results } });
      const generated = await this.request('/generate-report', {
        query: {
          ...query,
          execution_name: executionName,
          execution_from: executionFrom,
          execution_type: executionType,
        },
      });
      const reportUrl = generated?.data?.report_url;
      if (typeof reportUrl !== 'string') throw new Error('Сервис Allure не вернул ссылку на отчёт');
      const resolved = new URL(reportUrl, `${this.baseUrl}/`);
      const prefix = `${new URL(this.baseUrl).pathname}/projects/${this.projectId}/reports/`;
      if (
        resolved.origin !== new URL(this.baseUrl).origin ||
        !resolved.pathname.startsWith(prefix)
      ) {
        throw new Error('Сервис Allure вернул неожиданный адрес отчёта');
      }
      return {
        reportUrl: resolved.href,
        projectId: this.projectId,
        fileCount: files.length,
        publishedAt: new Date().toISOString(),
      };
    });
  }
}

/**
 * Собирает результаты, контейнеры, связанные вложения и метаданные Allure; локализует представление перед загрузкой.
 * @param directory — Каталог исходных файлов Allure.
 * @returns Файлы с именами и содержимым в base64 для отправки сервису.
 */
async function collectResults(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const names = entries
    .filter((entry) => /-(result|container)\.json$/.test(entry.name))
    .map((entry) => entry.name);
  if (!names.some((name) => name.endsWith('-result.json')))
    throw new Error('Нет результатов Allure для публикации');
  const selected = new Set(names);
  for (const name of [
    'environment.properties',
    'environment.xml',
    'executor.json',
    'categories.json',
  ]) {
    if (entries.some((entry) => entry.name === name)) selected.add(name);
  }
  /**
   * Читает обычный файл внутри каталога результатов и запрещает выход по относительным путям или символьным ссылкам.
   * @param name — Имя файла без компонентов каталога.
   * @returns Буфер содержимого проверенного файла.
   */
  const read = async (name) => {
    if (!name || path.basename(name) !== name || name.includes('\\'))
      throw new Error('Недопустимый путь к вложению Allure');
    const file = path.join(directory, name);
    if (!(await fs.lstat(file)).isFile())
      throw new Error(`Для Allure требуется обычный файл: ${name}`);
    return fs.readFile(file);
  };
  /**
   * Обходит вложенные шаги и фикстуры, добавляя имена их вложений в набор загружаемых файлов.
   * @param node — Узел результата Allure со steps, befores, afters и attachments.
   */
  const collectAttachments = (node) => {
    for (const attachment of node.attachments || []) selected.add(attachment.source);
    for (const child of [...(node.steps || []), ...(node.befores || []), ...(node.afters || [])])
      collectAttachments(child);
  };
  for (const name of names) collectAttachments(JSON.parse((await read(name)).toString('utf8')));
  const results = [];
  for (const name of [...selected].sort()) {
    let content = await read(name);
    if (name.endsWith('-result.json'))
      content = Buffer.from(
        JSON.stringify(applyChecklistMetadata(JSON.parse(content.toString('utf8')))),
      );
    if (name === 'categories.json')
      content = Buffer.from(localizeChecklistCategories(content.toString('utf8')));
    if (name === 'environment.properties')
      content = Buffer.from(formatChecklistEnvironment(content.toString('utf8')));
    results.push({ file_name: name, content_base64: content.toString('base64') });
  }
  if (!selected.has('environment.properties'))
    results.push({
      file_name: 'environment.properties',
      content_base64: Buffer.from(formatChecklistEnvironment()).toString('base64'),
    });
  return results;
}
