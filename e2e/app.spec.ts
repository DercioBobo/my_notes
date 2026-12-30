import { expect, test, type Locator, type Page } from '@playwright/test'

/** The capture bar is the textbox named "New task in …" (or "New note in …"). */
const captureBar = (page: Page) => page.getByRole('textbox', { name: /^New (task|note) in / })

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

/** Captures a note and opens it (new items are tasks, and tasks are only saved). */
async function captureNote(page: Page, title: string) {
  const capture = captureBar(page)
  await capture.fill(title)
  await page.locator('[data-capture-type]:visible').getByRole('radio', { name: 'Note' }).click()
  await capture.press('Enter')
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

  // 2. Capture. Shift+Enter saves and clears the bar for the next item.
  await capture.fill('Test #movies')
  await capture.press('Shift+Enter')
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
  await capture.press('Shift+Enter')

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
  await page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('button', { name: /Pinned/ })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Pinned' })).toBeVisible()
  await expect(page.getByText('Call the bank')).toBeVisible()
})

test('delete moves to Trash, and Restore brings it back', async ({ page, isMobile }) => {
  await page.goto('/')
  const capture = captureBar(page)
  await capture.click()
  await capture.fill('Old idea')
  await capture.press('Shift+Enter')

  await page.getByText('Old idea').click()
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: /Delete/ }).click()
  await expect(page.getByRole('list', { name: 'Inbox items' }).getByText('Old idea')).toHaveCount(0)

  await showSidebar(page, isMobile)
  await page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('button', { name: /Trash/ })
    .click()
  await expect(page.getByText('30 days left')).toBeVisible()
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText('Trash is empty')).toBeVisible()
})

test('notes have no checkbox, and @time sets a reminder shown in Scheduled', async ({ page }) => {
  await page.goto('/')
  const capture = captureBar(page)
  await capture.click()

  // Switch the capture bar to notes and write one.
  await page.getByRole('button', { name: /New items are tasks/ }).click()
  await expect(capture).toHaveAccessibleName(/^New note in /)
  await capture.fill('Gift ideas')
  await capture.press('Shift+Enter')
  const inbox = page.getByRole('list', { name: 'Inbox items' })
  const note = inbox.getByRole('listitem').filter({ hasText: 'Gift ideas' })
  await expect(note.getByRole('img', { name: 'Note' })).toBeVisible()
  await expect(note.getByRole('checkbox')).toHaveCount(0)

  // "- " makes a task even while the switch says note; @time shows a preview before saving.
  await capture.fill('- Pay rent @tomorrow 9am')
  await expect(page.locator('[data-capture-when]:visible')).toContainText('Tomorrow')
  await capture.press('Shift+Enter')
  const task = inbox.getByRole('listitem').filter({ hasText: 'Pay rent' })
  await expect(task.getByRole('checkbox', { name: 'Mark Pay rent as done' })).toBeVisible()
  await expect(task).toContainText('Tomorrow')
  await expect(task).not.toContainText('@')

  // While typing, the Task / Note chip chooses for this item only.
  await capture.fill('Quick thought')
  const chip = page.locator('[data-capture-type]:visible')
  await chip.getByRole('radio', { name: 'Task' }).click()
  await expect(chip.getByRole('radio', { name: 'Task' })).toHaveAttribute('aria-checked', 'true')
  await capture.press('Shift+Enter')
  await expect(
    inbox.getByRole('listitem').filter({ hasText: 'Quick thought' }).getByRole('checkbox'),
  ).toBeVisible()
  await expect(capture).toHaveAccessibleName(/^New note in /) // the default stays "note"

  // The note can become a task from the editor.
  await note.click()
  await page.getByRole('radio', { name: 'Task' }).click()
  await expect(page.getByRole('checkbox', { name: 'Mark as done' })).toBeVisible()

  // Scheduled lists the reminder.
  await page.goto('/view/scheduled')
  await expect(page.getByRole('heading', { level: 1, name: 'Scheduled' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Scheduled items' })).toContainText('Pay rent')
  await expect(page.getByRole('list', { name: 'Scheduled items' })).not.toContainText('Gift ideas')
})

/** Phones: the Select button, then taps. Desktop: Ctrl+click each one. */
async function pickItems(page: Page, rows: Locator, titles: string[], isMobile: boolean) {
  if (isMobile) {
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    for (const t of titles) await rows.getByText(t, { exact: true }).click()
    return
  }
  // Ctrl+click each one (the order depends on the sort, so no Shift+click range here).
  for (const t of titles) await rows.getByText(t, { exact: true }).click({ modifiers: ['Control'] })
}

test('select several items and act on them together', async ({ page, isMobile }) => {
  await page.goto('/')
  const capture = captureBar(page)
  await capture.click()
  for (const t of ['Milk', 'Bread', 'Eggs', 'Keep me']) {
    await capture.fill(t)
    await capture.press('Shift+Enter')
  }
  const rows = page.getByRole('list', { name: 'Inbox items' })
  await expect(rows.getByText('Keep me')).toBeVisible()

  // Desktop: a Shift+click range (the three are next to each other, newest first).
  // eslint-disable-next-line playwright/no-conditional-in-test
  if (isMobile) await pickItems(page, rows, ['Milk', 'Bread', 'Eggs'], isMobile)
  else {
    await rows.getByText('Eggs', { exact: true }).click({ modifiers: ['Control'] })
    await rows.getByText('Milk', { exact: true }).click({ modifiers: ['Shift'] })
  }
  const bar = page.getByRole('toolbar', { name: '3 selected' })
  await expect(bar).toBeVisible()
  // Picking does not open the editor.
  await expect(page.getByRole('complementary', { name: 'Editor' })).toHaveCount(0)
  await expect(rows.getByRole('checkbox', { name: 'Select Bread' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(rows.getByRole('checkbox', { name: 'Select Keep me' })).toHaveAttribute(
    'aria-checked',
    'false',
  )

  // Pin all three, then undo.
  await bar.getByRole('button', { name: 'Pin' }).click()
  await expect(page.getByText('Pinned 3 items')).toBeVisible()
  await expect(rows.getByLabel('Pinned')).toHaveCount(3)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(rows.getByLabel('Pinned')).toHaveCount(0)

  // Delete all three, then undo.
  await bar.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Moved 3 items to Trash')).toBeVisible()
  await expect(bar).toHaveCount(0)
  await expect(rows.getByText('Milk', { exact: true })).toHaveCount(0)
  await expect(rows.getByText('Keep me')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(rows.getByText('Milk', { exact: true })).toBeVisible()

  // Pick everything and tick it all off.
  await pickItems(page, rows, ['Milk', 'Bread', 'Eggs', 'Keep me'], isMobile)
  await page
    .getByRole('toolbar', { name: '4 selected' })
    .getByRole('button', { name: 'Done' })
    .click()
  await expect(page.getByText('4 tasks done')).toBeVisible()
  await expect(page.getByText('Your inbox is clear')).toHaveCount(0)
  await expect(rows.getByRole('checkbox')).toHaveCount(0)
})

test('Enter saves a note and opens it, ready to type; a task is only saved', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')
  const capture = captureBar(page)
  await capture.click()
  // New items are tasks until switched to notes.
  await page.locator('[data-capture-kind]').click()
  await expect(capture).toHaveAccessibleName(/^New note in /)
  await capture.fill('Trip to Maputo')
  await capture.press('Enter')
  await expect(page.locator('#item-title')).toHaveValue('Trip to Maputo')
  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  await expect(note).toBeFocused()
  await page.keyboard.type('Book the hotel')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary', { name: 'Editor' })).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Inbox items' })).toContainText('Book the hotel')
  // On a computer, closing goes back to the capture bar for the next one.
  // eslint-disable-next-line playwright/no-conditional-in-test, playwright/no-conditional-expect
  if (!isMobile) await expect(capture).toBeFocused()

  // A task is just saved.
  await capture.click()
  await capture.fill('- Buy milk')
  await capture.press('Enter')
  await expect(page.getByRole('list', { name: 'Inbox items' })).toContainText('Buy milk')
  await expect(page.getByRole('complementary', { name: 'Editor' })).toHaveCount(0)

  // The setting turns it off for notes too.
  await page.goto('/settings')
  await page.getByRole('checkbox', { name: /Open new notes right away/ }).uncheck()
  await page.goto('/')
  await capture.click()
  await capture.fill('Just save it')
  await capture.press('Enter')
  await expect(page.getByRole('list', { name: 'Inbox items' })).toContainText('Just save it')
  await expect(page.getByRole('complementary', { name: 'Editor' })).toHaveCount(0)
})

test('the + button: a task is typed in the capture bar, a note opens empty and leaves nothing behind', async ({
  page,
  isMobile,
}) => {
  // eslint-disable-next-line playwright/no-skipped-test -- phones: the add sheet (own test)
  test.skip(isMobile, 'Computers')
  await page.goto('/')
  const rows = page.getByRole('list', { name: 'Inbox items' }).getByRole('listitem')
  const plus = page.getByRole('button', { name: 'New item', exact: true })
  const editor = page.getByRole('complementary', { name: 'Editor' })

  // Making tasks: + puts the cursor in the capture bar; Enter only saves.
  const capture = captureBar(page)
  await page.getByRole('heading', { level: 1 }).click()
  await plus.click()
  await expect(capture).toBeFocused()
  await expect(editor).toHaveCount(0)
  await page.keyboard.type('Quick task')
  await page.keyboard.press('Enter')
  await expect(rows).toContainText('Quick task')
  await expect(editor).toHaveCount(0)
  await page.locator('[data-capture-kind]').click() // now making notes
  await page.getByRole('list', { name: 'Inbox items' }).getByRole('checkbox').click()
  await expect(rows).toHaveCount(0)

  await plus.click()
  await expect(page.locator('#item-title')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary', { name: 'Editor' })).toHaveCount(0)
  await expect(rows).toHaveCount(0)

  await plus.click()
  await expect(page.locator('#item-title')).toBeFocused()
  await page.keyboard.type('Quick one')
  await page.keyboard.press('Escape')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Quick one')
})

test('several lines become one code block with a Copy button', async ({
  page,
  context,
  isMobile,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  const capture = captureBar(page)
  await capture.click()
  await captureNote(page, 'Snippet')
  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  await expect(note).toBeFocused()
  // Phones have no code buttons on the toolbar: /code makes the block, then the lines.
  await expect(page.getByRole('button', { name: 'Code block', exact: true })).toBeVisible({
    visible: !isMobile,
  })
  // eslint-disable-next-line playwright/no-conditional-in-test
  if (isMobile) {
    await page.keyboard.type('/code')
    await page.keyboard.press('Enter')
  }
  await page.keyboard.type('npm install')
  await page.keyboard.press('Enter')
  await page.keyboard.type('npm run dev')
  // eslint-disable-next-line playwright/no-conditional-in-test
  if (!isMobile) {
    // Computers: select both lines, Code makes one block of them.
    await page.keyboard.press('Control+a')
    await page.getByRole('button', { name: 'Code', exact: true }).click()
  }
  await expect(note.locator('pre')).toHaveCount(1)
  await expect(note.locator('p code')).toHaveCount(0)
  await note.locator('pre').hover()
  await note.getByRole('button', { name: 'Copy code' }).click()
  await expect(note.getByText('Copied')).toBeVisible()
  // Windows gives the line break back as \r\n.
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied.split(/\r?\n/)).toEqual(['npm install', 'npm run dev'])
})

test('tabs: open several items, switch, change list, close', async ({ page, isMobile }) => {
  // eslint-disable-next-line playwright/no-skipped-test
  test.skip(isMobile, 'Tabs are only for computers')
  await page.goto('/')
  const capture = captureBar(page)
  for (const t of ['Alpha', 'Beta', 'Gamma']) {
    await capture.fill(t)
    await capture.press('Shift+Enter')
  }
  const rows = page.getByRole('list', { name: 'Inbox items' })
  const tabs = page.getByRole('navigation', { name: 'Open items' })
  const title = page.locator('#item-title')
  await rows.getByText('Alpha').click()
  await expect(tabs).toHaveCount(0)
  await rows.getByText('Beta').click({ button: 'middle' })
  await rows.getByText('Gamma').click({ button: 'middle' })
  await expect(tabs.getByRole('listitem')).toHaveCount(3)
  await expect(title).toHaveValue('Gamma')
  await page.keyboard.press('Alt+1')
  await expect(title).toHaveValue('Alpha')

  // Tabs stay when going to another list, and after a reload.
  await page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('button', { name: /Notes/ })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Notes' })).toBeVisible()
  await expect(tabs.getByRole('listitem')).toHaveCount(3)
  await expect(title).toHaveValue('Alpha')
  await page.reload()
  await expect(tabs.getByRole('listitem')).toHaveCount(3)

  // Deleting the open item shows the next tab; with one left there is no tab bar.
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: /Delete/ }).click()
  await expect(title).toHaveValue('Beta')
  await tabs.getByRole('button', { name: 'Close tab Gamma' }).click()
  await expect(tabs).toHaveCount(0)
  await expect(title).toHaveValue('Beta')
})

test('resize the open item and collapse the sidebar; both are remembered', async ({
  page,
  isMobile,
}) => {
  // eslint-disable-next-line playwright/no-skipped-test
  test.skip(isMobile, 'Only computers have panes side by side')
  await page.goto('/')
  await captureNote(page, 'Wide note')
  const editor = page.getByRole('complementary', { name: 'Editor' })
  const line = page.getByRole('separator', { name: 'Resize the open item' })
  const width = async () => Math.round((await editor.boundingBox())!.width)
  const drag = async (dx: number) => {
    const b = (await line.boundingBox())!
    await page.mouse.move(b.x + 4, 400)
    await page.mouse.down()
    await page.mouse.move(b.x + 4 + dx, 400, { steps: 4 })
    await page.mouse.up()
  }
  const before = await width()
  await drag(-100)
  expect(Math.abs((await width()) - before - 100)).toBeLessThanOrEqual(2)
  await drag(900) // stops at the minimum
  expect(await width()).toBe(360)
  await page.reload()
  await expect(editor).toBeVisible()
  expect(await width()).toBe(360)
  await line.dblclick()
  expect(await width()).toBe(before)

  const lists = page.getByRole('navigation', { name: 'Lists' })
  await page.getByRole('button', { name: 'Hide sidebar' }).click()
  await expect(lists).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Show sidebar' })).toBeVisible()
  await expect(lists).toHaveCount(0)
  await page.getByRole('button', { name: 'Show sidebar' }).click()
  await expect(lists).toBeVisible()
  await page.keyboard.press('Control+\\')
  await expect(lists).toHaveCount(0)
  await page.emulateMedia({ colorScheme: 'dark' })
  await drag(-150)
  await page.screenshot({ path: 'test-results/panes.png' })
})

test('"/" opens a menu of blocks, colours, toggles, callouts and tables', async ({
  page,
}, info) => {
  await page.goto('/')
  const capture = captureBar(page)
  await capture.click()
  await captureNote(page, 'Planning')
  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  await expect(note).toBeFocused()

  // Type "/", filter, pick with Enter.
  await page.keyboard.type('Goals /head')
  const menu = page.getByRole('listbox', { name: 'Insert block' })
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('option').first()).toHaveText(/Heading 1/)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(menu).toHaveCount(0)
  await expect(note.locator('h2')).toHaveText('Goals')

  // Esc closes the menu, not the note.
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await expect(menu).toBeVisible()
  await page.screenshot({ path: info.outputPath('slash-menu.png') })
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(note).toBeFocused()
  await page.keyboard.press('Backspace') // the '/' stays as text

  // Colour the line, by clicking.
  await page.keyboard.type('Launch in May /red')
  await menu.getByRole('option', { name: 'Red', exact: true }).click()
  await expect(note.locator('span[style*="--note-red"]').first()).toHaveText('Launch in May ')

  // Callout, toggle and table.
  await page.keyboard.press('Enter')
  await page.keyboard.type('Remember /callout')
  await page.keyboard.press('Enter')
  await expect(note.locator('[data-type="callout"]')).toContainText('Remember')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter') // empty line leaves the callout
  await page.keyboard.type('More /toggle')
  await page.keyboard.press('Enter')
  await expect(note.locator('summary')).toHaveText('More ')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Hidden text')
  await note.locator('[data-type="details"] > button').click()
  await expect(note.getByText('Hidden text')).toBeHidden()

  await note.locator('h2').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Insert table' }).click()
  await expect(note.locator('table tr')).toHaveCount(3)
  await page.getByRole('button', { name: 'Table options' }).click()
  await page.getByRole('menuitem', { name: 'Add row below' }).click()
  await expect(note.locator('table tr')).toHaveCount(4)
  await page.screenshot({ path: info.outputPath('blocks.png'), fullPage: true })

  // Everything is still there after a reload (once the list shows it is saved).
  await page.keyboard.press('Escape')
  await expect(page.getByRole('list', { name: 'Inbox items' })).toContainText('Hidden text')
  await page.reload()
  await page.getByRole('list', { name: 'Inbox items' }).getByText('Planning').click()
  await expect(note.locator('table tr')).toHaveCount(4)
  await expect(note.locator('[data-type="callout"]')).toContainText('Remember')
  await expect(note.locator('span[style*="--note-red"]').first()).toHaveText('Launch in May ')
  await expect(note.getByText('Hidden text')).toBeHidden()
})

test('times in plain words set a reminder, and × keeps them as text', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')
  const capture = await readyCapture(page, isMobile)
  const chip = page.locator('[data-capture-when]:visible')
  const rows = page.getByRole('list', { name: 'Inbox items' })

  await capture.fill('Call mom tomorrow 9am')
  await expect(chip).toContainText('Tomorrow')
  await capture.press('Shift+Enter')
  await expect(rows).toContainText('Call mom')
  await expect(rows).not.toContainText('tomorrow 9am')

  // × on the chip: the words stay in the title, no reminder.
  await capture.fill('Watch Lost tomorrow')
  await expect(chip).toContainText('Tomorrow')
  await page.locator('[data-capture-when-ignore]:visible').click()
  await expect(chip).toHaveCount(0)
  await expect(capture).toBeFocused()
  await capture.press('Shift+Enter')
  await expect(rows).toContainText('Watch Lost tomorrow')

  await page.goto('/view/scheduled')
  const scheduled = page.getByRole('list', { name: 'Scheduled items' })
  await expect(scheduled).toContainText('Call mom')
  await expect(scheduled).not.toContainText('Watch Lost')
})

test('phones have no code buttons in the note toolbar (/code still works)', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')
  await readyCapture(page, isMobile)
  await captureNote(page, 'Snippets')
  const toolbar = page.getByRole('toolbar', { name: 'Formatting' })
  await expect(toolbar.getByRole('button', { name: 'Bold' })).toBeVisible()
  for (const name of ['Code', 'Code block']) {
    await expect(toolbar.getByRole('button', { name, exact: true })).toBeVisible({
      visible: !isMobile,
    })
  }
})

test('Today: due and added items, and "Plan your day"', async ({ page, isMobile }) => {
  await page.goto('/')
  const capture = await readyCapture(page, isMobile)
  await capture.fill('Pay bills !')
  await capture.press('Shift+Enter')
  await capture.fill('Call mom @today 23:59')
  await capture.press('Shift+Enter')
  await expect(page.getByRole('list', { name: 'Inbox items' })).toContainText('Call mom')

  await showSidebar(page, isMobile)
  await page.getByRole('button', { name: /Today$/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  const today = page.getByRole('list', { name: 'Today items' })
  await expect(today).toContainText('Call mom')
  await expect(today).not.toContainText('Pay bills')

  // The pinned task is suggested; + adds it.
  const suggestions = page.getByRole('list', { name: 'Suggestions for today' })
  await suggestions.getByRole('button', { name: 'Add Pay bills to Today' }).click()
  await expect(today).toContainText('Pay bills')
  await expect(suggestions).toHaveCount(0)

  // What is typed here is for today.
  const here = captureBar(page)
  await here.click()
  await here.fill('Buy bread')
  await here.press('Shift+Enter')
  await expect(today).toContainText('Buy bread')
})

test('repeating reminders: typed or picked, and ticking off moves to the next date', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')
  const capture = await readyCapture(page, isMobile)
  await capture.fill('Water plants every sunday')
  await expect(page.locator('[data-capture-when]:visible')).toContainText('Every Sun')
  await capture.press('Shift+Enter')
  const rows = page.getByRole('list', { name: 'Inbox items' })
  const row = rows.getByRole('listitem').filter({ hasText: 'Water plants' })
  await expect(row).toContainText('Every Sun')

  await row.getByRole('checkbox', { name: 'Mark Water plants as done' }).click()
  await expect(page.getByRole('status')).toContainText('Done. Next:')
  // Still open, a week later.
  await expect(row.getByRole('checkbox', { name: 'Mark Water plants as done' })).toBeVisible()
  await expect(row).toContainText('Every Sun')

  // The picker in the editor.
  await captureNote(page, 'Vitamins')
  await page.locator('[data-reminder-button]').click()
  await page.locator('[data-repeat-select]').selectOption('day')
  await page.getByRole('button', { name: 'Tomorrow' }).click()
  await expect(page.locator('[data-reminder-button]')).toContainText('Every day')
})

test('Share → My Notes saves the shared page as a note', async ({ page }) => {
  await page.goto('/share?title=Great%20recipe&url=https%3A%2F%2Ffood.example%2Fpie')
  await expect(page.getByRole('list', { name: 'Inbox items' })).toContainText('Great recipe')
  await expect(page.getByRole('status')).toContainText('Saved to Inbox')
  await expect(page.locator('.ProseMirror a[href="https://food.example/pie"]')).toBeVisible()
})

test('speaking into the capture bar fills it in, with the reminder read', async ({
  page,
  isMobile,
}) => {
  // A stand-in for the browser's speech recognition that "hears" one sentence.
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult: ((e: unknown) => void) | null = null
      onend: (() => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      lang = ''
      interimResults = false
      continuous = false
      start() {
        setTimeout(() => {
          const said = 'remind me to call mom tomorrow at 9 a.m.'
          this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: said } }] })
          this.onend?.()
        }, 50)
      }
      stop() {}
      abort() {}
    }
    const w = window as unknown as Record<string, unknown>
    w.SpeechRecognition = FakeRecognition
    w.webkitSpeechRecognition = FakeRecognition
  })
  await page.goto('/')
  const capture = await readyCapture(page, isMobile)
  await page.getByRole('button', { name: 'Speak instead of typing' }).click()
  await expect(capture).toHaveValue('Remind me to call mom tomorrow at 9am')
  await expect(page.locator('[data-capture-when]:visible')).toContainText('Tomorrow')
  await capture.press('Shift+Enter')
  await expect(page.getByRole('list', { name: 'Inbox items' })).toContainText('call mom')
})

test('a checklist in a task shows its progress, and the last box offers to finish the task', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')
  const capture = await readyCapture(page, isMobile)
  await capture.fill('- Pack for the trip')
  await capture.press('Enter')
  // A task is only saved, not opened.
  await expect(page.getByRole('complementary', { name: 'Editor' })).toHaveCount(0)
  const row = page
    .getByRole('list', { name: 'Inbox items' })
    .getByRole('listitem')
    .filter({ hasText: 'Pack for the trip' })
  await row.getByText('Pack for the trip').click()

  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  await note.click()
  await page.keyboard.type('[ ] Passport')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Clothes')
  await expect(row.locator('[data-steps]')).toHaveText('0/2')

  const boxes = note.locator('ul[data-type="taskList"] li > label')
  await boxes.nth(0).click()
  await expect(row.locator('[data-steps]')).toHaveText('1/2')
  await boxes.nth(1).click()
  await page.getByRole('status').getByRole('button', { name: 'Mark task done' }).click()
  await expect(page.getByRole('checkbox', { name: 'Mark as not done' })).toBeVisible()
})

test('phone: ticking a checklist box does not open the keyboard', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only')
  await page.goto('/')
  await readyCapture(page, isMobile)
  await captureNote(page, 'Groceries')
  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  await note.click()
  await page.keyboard.type('[ ] Milk')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Bread')
  const lines = note.locator('ul[data-type="taskList"] li')
  const boxes = lines.locator('> label')

  // Keyboard closed: it stays closed, for a tap on the box and just beside it.
  await note.evaluate((el: HTMLElement) => el.blur())
  await boxes.nth(0).tap()
  await expect(lines.nth(0)).toHaveAttribute('data-checked', 'true')
  await expect(note).not.toBeFocused()
  await boxes.nth(1).tap({ position: { x: 3, y: 3 } })
  await expect(lines.nth(1)).toHaveAttribute('data-checked', 'true')
  await expect(note).not.toBeFocused()

  // Keyboard open: it stays open.
  await lines.nth(1).getByText('Bread', { exact: true }).tap()
  await expect(note).toBeFocused()
  await boxes.nth(0).tap()
  await expect(lines.nth(0)).toHaveAttribute('data-checked', 'false')
  await expect(note).toBeFocused()
})

test('a table has its own controls: add, remove and options on the table itself', async ({
  page,
}, info) => {
  await page.goto('/')
  await readyCapture(page, info.project.name === 'phone')
  await captureNote(page, 'Family')
  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  await note.click()
  await page.getByRole('button', { name: 'Insert table' }).click()
  const table = note.locator('table')
  const rows = table.locator('tr')
  await expect(rows).toHaveCount(3)
  await page.keyboard.type('Name')

  await page.getByRole('button', { name: 'Add row', exact: true }).click()
  await expect(rows).toHaveCount(4)
  await page.getByRole('button', { name: 'Add column', exact: true }).click()
  await expect(rows.first().locator('th')).toHaveCount(4)
  await page.screenshot({ path: info.outputPath('table-controls.png') })

  // The handles of the cell with the cursor.
  await table.locator('td').first().click()
  await page.getByRole('button', { name: 'Row options' }).click()
  await page.getByRole('menuitem', { name: 'Delete row' }).click()
  await expect(rows).toHaveCount(3)
  await table.locator('td').first().click()
  await page.getByRole('button', { name: 'Column options' }).click()
  await page.getByRole('menuitem', { name: 'Delete column' }).click()
  await expect(rows.first().locator('th')).toHaveCount(3)
})

test('the Tasks card shows open tasks only', async ({ page, isMobile }) => {
  await page.goto('/')
  const capture = await readyCapture(page, isMobile)
  await capture.fill('- Buy milk')
  await capture.press('Shift+Enter')
  await capture.fill('Idea for a story')
  await page.locator('[data-capture-type]:visible').getByRole('radio', { name: 'Note' }).click()
  await capture.press('Shift+Enter')
  await showSidebar(page, isMobile)
  await page.getByRole('button', { name: /Tasks$/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks' })).toBeVisible()
  const list = page.getByRole('list', { name: 'Tasks items' })
  await expect(list).toContainText('Buy milk')
  await expect(list).not.toContainText('Idea for a story')
})

test('table columns are resized by dragging their edge (computer)', async ({ page, isMobile }) => {
  // eslint-disable-next-line playwright/no-skipped-test -- phones have no mouse to drag with
  test.skip(isMobile, 'Dragging a column edge needs a mouse')
  await page.goto('/')
  await captureNote(page, 'Widths')
  await page.getByRole('textbox', { name: 'Note', exact: true }).click()
  await page.getByRole('button', { name: 'Insert table' }).click()
  const first = page.locator('.ProseMirror table th').first()
  const before = (await first.boundingBox())!
  const edgeX = before.x + before.width - 1
  const y = before.y + before.height / 2
  await page.mouse.move(edgeX - 20, y)
  await page.mouse.move(edgeX, y)
  await page.mouse.down()
  await page.mouse.move(edgeX + 80, y, { steps: 8 })
  await page.mouse.up()
  await expect
    .poll(async () => Math.round((await first.boundingBox())!.width))
    .toBeGreaterThan(before.width + 40)
})

test('holding a row on a phone picks it, and leaves no floating copy behind', async ({
  page,
  isMobile,
}) => {
  // eslint-disable-next-line playwright/no-skipped-test -- a touch gesture
  test.skip(!isMobile, 'Touch only')
  await page.goto('/')
  const capture = await readyCapture(page, isMobile)
  for (const t of ['- First', '- Second', '- Third']) {
    await capture.fill(t)
    await capture.press('Shift+Enter')
  }
  const row = page
    .getByRole('list', { name: 'Inbox items' })
    .getByRole('listitem')
    .filter({ hasText: 'First' })
  await page.getByRole('heading', { level: 1 }).click() // keyboard away
  const box = (await row.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  // A finger held down for a while: the timing is the gesture.
  const hold = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: string, px: number, py: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }],
    })
  // A slightly shaky finger: held, moved 3 px, held past the long press.
  await touch('touchStart', x, y)
  await hold(300)
  await touch('touchMove', x + 3, y + 2)
  await hold(450)
  await touch('touchEnd', x + 3, y + 2)

  await expect(row.getByRole('checkbox', { name: 'Select First' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(page.locator('.sortable-fallback')).toHaveCount(0)
  await expect(page.locator('.sortable-chosen, .sortable-drag')).toHaveCount(0)

  await page.getByRole('button', { name: 'Cancel' }).click()

  // Hold, then really move: it is a drag (in Manual order). First (the oldest, at the bottom)
  // goes to the top.
  await page.locator('[data-sort]').click()
  await page.getByRole('menuitem', { name: /^Manual/ }).click()
  const top = (await page
    .getByRole('list', { name: 'Inbox items' })
    .getByRole('listitem')
    .filter({ hasText: 'Third' })
    .boundingBox())!
  const toY = top.y + top.height * 0.2
  await touch('touchStart', x, y)
  await hold(300)
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', x, y + ((toY - y) * i) / 10)
    await hold(30)
  }
  await touch('touchEnd', x, toY)
  const titles = page.getByRole('list', { name: 'Inbox items' }).getByRole('listitem')
  await expect(titles.nth(0)).toContainText('First')
  await expect(page.locator('.sortable-fallback')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0)
})

test('sort: last updated by default, or by title, creation or reminder', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')
  const capture = await readyCapture(page, isMobile)
  for (const t of ['- Banana', '- apple', '- Cherry @tomorrow 9am']) {
    await capture.fill(t)
    await capture.press('Shift+Enter')
  }
  const rows = page.getByRole('list', { name: 'Inbox items' }).getByRole('listitem')
  await expect(rows).toHaveCount(3)
  const order = () => rows.locator('.truncate.text-\\[15px\\]').allInnerTexts()

  // Last updated: editing Banana brings it to the top.
  expect(await order()).toEqual(['Cherry', 'apple', 'Banana'])
  await rows.filter({ hasText: 'Banana' }).getByText('Banana').click()
  await page.getByRole('textbox', { name: 'Note', exact: true }).click()
  await page.keyboard.type('ripe ones')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary', { name: 'Editor' })).toHaveCount(0)
  await expect.poll(order).toEqual(['Banana', 'Cherry', 'apple'])

  const sortBy = async (name: RegExp) => {
    await page.locator('[data-sort]').click()
    await page.getByRole('menuitem', { name }).click()
  }
  await sortBy(/^Title/)
  await expect.poll(order).toEqual(['apple', 'Banana', 'Cherry'])
  await sortBy(/^Date created/)
  await expect.poll(order).toEqual(['Cherry', 'apple', 'Banana'])
  await sortBy(/^Reminder date/)
  await expect.poll(order).toEqual(['Cherry', 'Banana', 'apple'])

  // Remembered.
  await page.reload()
  await expect.poll(order).toEqual(['Cherry', 'Banana', 'apple'])
  await expect(page.locator('[data-sort]')).toHaveAttribute('aria-label', 'Sort: Reminder date')
})

test('phones: + opens a sheet at the bottom to add several tasks, notes open', async ({
  page,
  isMobile,
}) => {
  // eslint-disable-next-line playwright/no-skipped-test -- the phone layout
  test.skip(!isMobile, 'Phones')
  await page.goto('/')
  const rows = page.getByRole('list', { name: 'Inbox items' }).getByRole('listitem')
  const sheet = page.getByRole('dialog', { name: 'New item' })
  const field = sheet.locator('[data-capture-input]')
  await page.getByRole('heading', { level: 1 }).click()
  await page.getByRole('button', { name: 'New item', exact: true }).click()
  await expect(sheet).toBeVisible()
  await expect(field).toBeFocused()

  // At the bottom of the screen.
  const box = (await sheet.boundingBox())!
  const viewport = page.viewportSize()!
  expect(box.y + box.height).toBeGreaterThan(viewport.height - 4)
  expect(box.y).toBeGreaterThan(viewport.height / 2)

  // A task with the quick buttons: reminder, pin, then a list from the suggestions above.
  await page.keyboard.type('Call mom')
  await sheet.getByRole('button', { name: 'Tomorrow 9 AM' }).click()
  await expect(field).toHaveValue('Call mom @tomorrow 9am ')
  await sheet.getByRole('button', { name: '6 PM today' }).click() // one reminder at a time
  await expect(field).toHaveValue('Call mom @today 6pm ')
  await expect(sheet.getByRole('button', { name: '6 PM today' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await sheet.getByRole('button', { name: 'Pin', exact: true }).click()
  await expect(field).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(sheet).toBeVisible() // stays for the next one
  await expect(sheet.getByText('Added “Call mom”')).toBeVisible()
  await expect(field).toHaveValue('')
  await expect(rows.filter({ hasText: 'Call mom' })).toContainText('6:00 PM')
  await expect(rows.filter({ hasText: 'Call mom' }).getByLabel('Pinned')).toBeVisible()

  await page.keyboard.type('Buy bread')
  await sheet.getByRole('button', { name: 'List' }).click()
  await expect(field).toHaveValue('Buy bread #')
  await page.keyboard.type('Groc')
  const suggestion = page.getByRole('option', { name: /Create list “Groc”/ })
  await expect(suggestion).toBeVisible()
  // The suggestions open above the bar, not under the keyboard.
  expect((await suggestion.boundingBox())!.y).toBeLessThan((await field.boundingBox())!.y)
  await page.keyboard.type('eries')
  await page.keyboard.press('Enter')
  await expect(sheet.getByText('Added “Buy bread”')).toBeVisible()
  await expect(page.getByText('Saved to Groceries')).toBeVisible()

  // Tapping outside closes it.
  await page.mouse.click(viewport.width / 2, 80)
  await expect(sheet).toHaveCount(0)

  // A note opens to write more.
  await page.getByRole('button', { name: 'New item', exact: true }).click()
  await page.keyboard.type('Ideas // for the trip')
  await page.keyboard.press('Enter')
  await expect(sheet).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Editor' })).toBeVisible()
  await expect(page.locator('#item-title')).toHaveValue('Ideas')
})

test('phones: swiping the add sheet down closes it, and the page does not reload', async ({
  page,
  isMobile,
}) => {
  // eslint-disable-next-line playwright/no-skipped-test -- a touch gesture
  test.skip(!isMobile, 'Phones')
  await page.goto('/')
  const sheet = page.getByRole('dialog', { name: 'New item' })
  const plus = page.getByRole('button', { name: 'New item', exact: true })
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: string, x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    })
  // The finger moving down in steps, `ms` apart: the timing is the gesture.
  const swipe = async (x: number, y: number, by: number, ms: number) => {
    await touch('touchStart', x, y)
    for (let i = 1; i <= 6; i++) {
      await touch('touchMove', x, y + (by * i) / 6)
      await new Promise((r) => setTimeout(r, ms))
    }
    await touch('touchEnd', x, y + by)
  }
  // Count the moves the browser was told not to use (that is what starts pull-to-refresh).
  await page.evaluate(() => {
    const w = window as unknown as { kept: number }
    w.kept = 0
    document.addEventListener('touchmove', (e) => e.defaultPrevented && w.kept++)
  })
  const kept = () => page.evaluate(() => (window as unknown as { kept: number }).kept)

  await plus.click()
  await expect(sheet).toBeVisible()
  // Once it has finished sliding up.
  const settle = () =>
    sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  await settle()
  expect(await page.evaluate(() => document.documentElement.style.overscrollBehaviorY)).toBe('none')
  const box = (await sheet.boundingBox())!

  // A small slow pull springs back.
  await swipe(box.x + box.width / 2, box.y + 10, 30, 60)
  await expect(sheet).toBeVisible()

  // From the handle, far enough: closes.
  await swipe(box.x + box.width / 2, box.y + 10, 160, 30)
  await expect(sheet).toHaveCount(0)
  expect(await kept()).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.documentElement.style.overscrollBehaviorY)).toBe('')

  // Starting on a quick button: closes too, without pressing it.
  await plus.click()
  await page.keyboard.type('Milk')
  await settle()
  const pin = sheet.getByRole('button', { name: 'Pin', exact: true })
  const p = (await pin.boundingBox())!
  await swipe(p.x + p.width / 2, p.y + p.height / 2, 140, 30)
  await expect(sheet).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Inbox items' })).not.toContainText('Milk')
})

test('a reminder on a checklist line: "@…" becomes a chip, shows on the row and in Scheduled', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')
  await readyCapture(page, isMobile)
  await captureNote(page, 'Trip')
  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  await expect(note).toBeFocused()
  await page.keyboard.type('[ ] Book flights @tomorrow 9am')
  await expect(note.locator('[data-step-reminder]')).toHaveCount(0) // still on the line
  await page.keyboard.press('Enter')
  const chip = note.locator('[data-step-reminder]')
  await expect(chip).toContainText('Tomorrow 9:00 AM')
  await expect(note.locator('li').first()).toContainText('Book flights')
  await expect(note.locator('li').first()).not.toContainText('@tomorrow')

  // A second line.
  await page.keyboard.type('Pack @tomorrow 9am')
  await page.keyboard.press('Enter')
  await expect(chip).toHaveCount(2)

  await page.keyboard.press('Escape')
  const row = page
    .getByRole('list', { name: 'Inbox items' })
    .getByRole('listitem')
    .filter({ hasText: 'Trip' })
  await expect(row.locator('[data-step-reminder-row]')).toContainText('Book flights')
  await expect(row.locator('[data-step-reminder-row]')).toContainText('Tomorrow 9:00 AM')

  await page.goto('/view/scheduled')
  await expect(page.getByRole('list', { name: 'Scheduled items' })).toContainText('Trip')

  // Ticking the line clears its reminder; × clears the other.
  await page
    .getByRole('list', { name: 'Scheduled items' })
    .getByText('Trip', { exact: true })
    .click()
  await note.locator('li').first().locator('label').click()
  await expect(chip).toHaveCount(1)
  await note.getByRole('button', { name: /Remove the reminder/ }).click()
  await expect(chip).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('list', { name: 'Scheduled items' })).not.toContainText('Trip')

  // Switched off in Settings: the words stay text.
  await page.goto('/settings')
  await page.locator('[data-step-reminders-setting]').uncheck()
  await page.goto('/')
  await page.getByRole('list', { name: 'Inbox items' }).getByText('Trip', { exact: true }).click()
  await note.locator('li').last().click()
  await page.keyboard.press('End')
  await page.keyboard.type('Visa @tomorrow 9am')
  await page.keyboard.press('Enter')
  await expect(note).toContainText('Visa @tomorrow 9am')
  await expect(chip).toHaveCount(0)
})

/** 'YYYY-MM-DD' of a date, `days` from today (local, as the app). */
function dayFromToday(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Clicks something in the sidebar; phones open the drawer first. */
async function openFromSidebar(page: Page, isMobile: boolean, selector: string) {
  if (isMobile) await page.getByRole('button', { name: 'Show lists' }).click()
  await page.locator(`${selector}:visible`).click()
}

/** Adds an item on the calendar's chosen day: the + sheet on phones, the bar on computers. */
async function addOnDay(page: Page, isMobile: boolean, text: string) {
  if (isMobile) {
    await page.getByRole('button', { name: /^New item on / }).click()
    await page.keyboard.type(text)
    await page.keyboard.press('Enter')
    await page.locator('[data-add-sheet-backdrop]').click({ position: { x: 20, y: 20 } })
    return
  }
  await page.locator('[data-capture-input]').fill(text)
  await page.locator('[data-capture-input]').press('Enter')
}

test('calendar: the days with their items, add on a day, open one, a week', async ({
  page,
  isMobile,
}) => {
  const tomorrow = dayFromToday(1)
  await page.goto('/')
  const capture = await readyCapture(page, isMobile)
  await capture.fill('Dentist @tomorrow 3pm')
  await capture.press('Enter')
  await expect(page.getByRole('list', { name: 'Inbox items' })).toContainText('Dentist')

  // From the sidebar (on phones, in the drawer).
  await openFromSidebar(page, isMobile, '[data-calendar-link]')
  await expect(page).toHaveURL(/\/calendar/)
  await expect(page.getByRole('grid')).toBeVisible()

  await page.goto(`/calendar?d=${tomorrow}&m=month`)
  const cell = page.locator(`[data-day="${tomorrow}"]`)
  await expect(cell.locator('[data-day-button]')).toHaveAttribute('aria-label', /, 1 item$/)
  const dayList = page.locator('[data-day-list]')
  await expect(dayList.locator('[data-cal-entry]')).toHaveCount(1)
  await expect(dayList).toContainText('Dentist')
  await expect(dayList).toContainText('3:00 PM · Inbox')

  // Add on the chosen day: 9:00 when no time is typed.
  await addOnDay(page, isMobile, 'Haircut')
  await expect(dayList.locator('[data-cal-entry]')).toHaveCount(2)
  await expect(dayList.locator('[data-cal-entry]').first()).toContainText('Haircut')
  await expect(dayList.locator('[data-cal-entry]').first()).toContainText('9:00 AM')

  // Open one, and back.
  await dayList.getByText('Dentist', { exact: true }).click()
  await expect(page.locator('#item-title')).toHaveValue('Dentist')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary', { name: 'Editor' })).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/calendar\\?d=${tomorrow}`))

  // A week.
  await page.getByRole('button', { name: 'week', exact: true }).click()
  await expect(page.locator('[data-day-button]')).toHaveCount(7)
  await page.getByRole('button', { name: 'Next week' }).click()
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(page.locator(`[data-day="${dayFromToday(0)}"]`)).toHaveAttribute(
    'aria-selected',
    'true',
  )
})

test('calendar on a computer: the bar adds on the chosen day; drag to another day, Undo', async ({
  page,
  isMobile,
}) => {
  // eslint-disable-next-line playwright/no-skipped-test -- dragging is for computers
  test.skip(isMobile, 'Computers')
  const [tomorrow, after] = [dayFromToday(1), dayFromToday(2)]
  await page.goto(`/calendar?d=${tomorrow}&m=week`)
  await expect(page.locator('[data-capture-input]')).toHaveAttribute(
    'placeholder',
    /^New task on .*9:00 AM$/,
  )
  await addOnDay(page, false, 'Dentist @tomorrow 3pm')
  const dayList = page.locator('[data-day-list]')
  await expect(dayList).toContainText('3:00 PM · Inbox')
  // A week may end tomorrow: the day after is then the next week's.
  await page.goto(`/calendar?d=${tomorrow}&m=month`)
  const chip = page.locator(`[data-day="${tomorrow}"] [data-cal-chip]`, { hasText: 'Dentist' })
  await chip.dragTo(page.locator(`[data-day="${after}"]`))
  await expect(page.getByText(/^Moved “Dentist” to /)).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`d=${after}`))
  await expect(dayList).toContainText('Dentist')
  await expect(dayList).toContainText('3:00 PM')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(chip).toBeVisible()
})
