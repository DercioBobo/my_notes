import { expect, test, type Page } from '@playwright/test'

/** The capture bar is the textbox named "New item in …". */
const captureBar = (page: Page) => page.getByRole('textbox', { name: /^New item in / })

/** On phones the sidebar is a drawer that must be opened first. */
async function showSidebar(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: 'Show lists' }).click()
}

/** Desktop: the cursor must already be in the capture bar. Phones need a tap first. */
async function readyCapture(page: Page, isMobile: boolean) {
  const capture = captureBar(page)
  if (isMobile) await capture.click()
  await expect(capture).toBeFocused()
  return capture
}

/** Ctrl+K on desktop, the search button on phones. */
async function openSearch(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: 'Search' }).click()
  else await page.keyboard.press('Control+k')
}

async function openList(page: Page, name: string, isMobile: boolean) {
  await showSidebar(page, isMobile)
  await page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('button', { name: new RegExp(`^${name}\\b`) })
    .click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
}

test('final test: capture "Test #movies", find it in Movies, tick it off, find it with search', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')

  // 1. The cursor is already in the capture bar (desktop; phones need a tap first).
  const capture = await readyCapture(page, isMobile)

  // 2. Capture. Enter saves and clears the bar for the next item.
  await capture.fill('Test #movies')
  await capture.press('Enter')
  await expect(capture).toHaveValue('')
  await expect(capture).toBeFocused()

  // 3. It appears in the new "Movies" list (created from the #tag).
  await openList(page, 'Movies', isMobile)
  const items = page.getByRole('list', { name: 'Movies items' })
  const row = items.getByRole('listitem').filter({ hasText: 'Test' })
  await expect(row).toBeVisible()

  // 4. Tick it off: it moves into the collapsed "Completed" section.
  await row.getByRole('checkbox', { name: 'Mark Test as done' }).click()
  await expect(items.getByRole('listitem').filter({ hasText: 'Test' })).toHaveCount(0)
  const completed = page.getByRole('button', { name: /Completed\s*1/ })
  await expect(completed).toBeVisible()
  await expect(completed).toHaveAttribute('aria-expanded', 'false')

  // 5. Find it with search (Ctrl+K on desktop, the search button on phones).
  await openSearch(page, isMobile)
  const search = page.getByRole('searchbox', { name: 'Search all items' })
  await search.fill('test')
  const result = page.getByRole('option').filter({ hasText: 'Test' })
  await expect(result).toHaveCount(1)
  await expect(result).toContainText('Movies')
  await search.press('Enter')

  // 6. It opens in the editor, still ticked off.
  await expect(page.locator('#item-title')).toHaveValue('Test')
  await expect(page.getByRole('checkbox', { name: 'Mark as not done' })).toBeChecked()
})

test('pin with "!", add a note with "//", and everything survives a reload', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')
  const capture = captureBar(page)
  await capture.click()
  await capture.fill('Call the bank ! // ask about the new card')
  await capture.press('Enter')

  const row = page.getByRole('list', { name: 'Inbox items' }).getByRole('listitem').first()
  await expect(row).toContainText('Call the bank')
  await expect(row).toContainText('ask about the new card')
  await expect(row.getByLabel('Pinned')).toBeVisible()

  await page.reload()
  await expect(
    page.getByRole('list', { name: 'Inbox items' }).getByRole('listitem').first(),
  ).toContainText('Call the bank')

  // Pinned view shows it.
  await showSidebar(page, isMobile)
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name: /Pinned/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Pinned' })).toBeVisible()
  await expect(page.getByText('Call the bank')).toBeVisible()
})

test('delete moves to Trash, and Restore brings it back', async ({ page, isMobile }) => {
  await page.goto('/')
  const capture = captureBar(page)
  await capture.click()
  await capture.fill('Old idea')
  await capture.press('Enter')

  await page.getByText('Old idea').click()
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: /Delete/ }).click()
  await expect(page.getByRole('list', { name: 'Inbox items' }).getByText('Old idea')).toHaveCount(0)

  await showSidebar(page, isMobile)
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name: /Trash/ }).click()
  await expect(page.getByText('30 days left')).toBeVisible()
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText('Trash is empty')).toBeVisible()
})
