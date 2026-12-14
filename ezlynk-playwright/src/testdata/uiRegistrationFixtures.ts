import { mergeTests } from '@playwright/test';
import { registrationTest } from './registrationFixtures.js';
import { test as defineUiTest } from '../uiFixtures.js';
export const registrationTestWithEvidence = mergeTests(registrationTest, defineUiTest);
export { registrationTestWithEvidence as registrationTest };
export { registrationConfigured, expect } from './registrationFixtures.js';
