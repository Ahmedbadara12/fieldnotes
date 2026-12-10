import { expect, test } from '@playwright/test'

const OWNER = { email: 'owner@demo.fieldnotes.dev', password: 'demo-password-2026' }

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Demo workspace' })).toBeVisible()
}

test.describe('the demo board', () => {
  test('creates a task, moves it, then deletes it', async ({ page }) => {
    await signIn(page)
    const title = `e2e check ${Date.now()}`

    await page.getByRole('button', { name: 'New task' }).click()
    await page.getByLabel('Title').fill(title)
    await page.getByLabel('Notes').fill('written by the end-to-end test, deleted at the end of it')
    await page.getByRole('button', { name: 'Add task' }).click()
    await expect(page.getByRole('link', { name: title })).toBeVisible()

    await page.getByRole('button', { name: `Move ${title} to Today` }).click()
    await expect(
      page.getByRole('region', { name: 'Today' }).getByRole('link', { name: title }),
    ).toBeVisible()

    await page.getByRole('button', { name: `Delete ${title}` }).click()
    await expect(page.getByRole('link', { name: title })).toHaveCount(0)
  })

  // Reproduces a real duplicate: reloading while the create is still in flight
  // can leave the same task on the board twice. The server assigns the id on
  // create, so a push whose response is lost creates a second row when the
  // outbox retries. Fix is an idempotent create keyed by a client id.
  test.fixme('a reload during an in-flight create does not duplicate the task', async ({ page }) => {
    await signIn(page)
    const title = `e2e duplicate ${Date.now()}`

    await page.getByRole('button', { name: 'New task' }).click()
    await page.getByLabel('Title').fill(title)
    await page.getByRole('button', { name: 'Add task' }).click()
    await page.reload()

    await expect(page.getByRole('link', { name: title })).toHaveCount(1)
  })

  test('a task page shows its comments and version', async ({ page }) => {
    await signIn(page)
    await page.getByRole('link', { name: 'Clear the shed' }).click()
    await expect(page.getByRole('heading', { name: 'Clear the shed' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Comments' })).toBeVisible()
    await expect(page.getByText(/version \d+/)).toBeVisible()
  })

  test('switches the whole page to Arabic and back', async ({ page }) => {
    await signIn(page)

    await page.getByRole('button', { name: 'العربية' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
    await expect(page.getByRole('link', { name: 'اللوحة' })).toBeVisible()

    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')

    await page.getByRole('button', { name: 'English' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  })

  test('a signed-out visitor is sent to the login page', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  })
})
