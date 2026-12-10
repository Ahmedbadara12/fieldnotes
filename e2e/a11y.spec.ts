import { expect, test, type Page } from '@playwright/test'

/**
 * axe-core against the deployed app, on the states a person actually reaches:
 * the login page, the board, the new-task form with its validation error, the
 * board in Arabic (which flips the document to RTL), and a task page.
 *
 * The axe build is injected from jsDelivr at a pinned version rather than added
 * as a dependency: it is a test-time tool that runs inside the page, and pinning
 * it here keeps the app's dependency tree honest about what it ships.
 */
const AXE_URL = 'https://cdn.jsdelivr.net/npm/axe-core@4.14.1/axe.min.js'
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

interface AxeNode {
  target: string[]
}
interface AxeVilolation {
  id: string
  impact: string | null
  help: string
  nodes: AxeNode[]
}

async function scan(page: Page) {
  await page.addScriptTag({ url: AXE_URL })
  const results = await page.evaluate(async (tags) => {
    const axe = (window as unknown as { axe: { run: (context: Document, options: unknown) => Promise<{ violations: AxeVilolation[] }> } }).axe
    return axe.run(document, { runOnly: { type: 'tag', values: tags } })
  }, TAGS)

  return results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.map((node) => node.target.join(' ')),
  }))
}

const OWNER = { email: 'owner@demo.fieldnotes.dev', password: 'demo-password-2026' }

async function signIn(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Demo workspace' })).toBeVisible()
}

test.describe('accessibility', () => {
  test('login has no WCAG A/AA violations', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
    expect(await scan(page)).toEqual([])
  })

  test('the board has no WCAG A/AA violations', async ({ page }) => {
    await signIn(page)
    // Wait for a real card: scanning before the board has loaded would pass
    // while proving nothing about the thing people actually look at.
    await expect(page.getByRole('link', { name: 'Clear the shed' })).toBeVisible()
    expect(await scan(page)).toEqual([])
  })

  test('the new-task form has no violations, including its error state', async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: 'New task' }).click()
    await page.getByLabel('Title').fill('')
    await page.getByRole('button', { name: 'Add task' }).click()
    await expect(page.getByRole('alert').first()).toBeVisible()
    expect(await scan(page)).toEqual([])
    await page.getByRole('button', { name: 'Cancel' }).click()
  })

  test('the board in Arabic has no violations either', async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: 'العربية' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    expect(await scan(page)).toEqual([])
    await page.getByRole('button', { name: 'English' }).click()
  })

  test('a task page has no WCAG A/AA violations', async ({ page }) => {
    await signIn(page)
    await page.getByRole('link', { name: 'Clear the shed' }).click()
    await expect(page.getByRole('heading', { name: 'Clear the shed' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Comments' })).toBeVisible()
    expect(await scan(page)).toEqual([])
  })
})
