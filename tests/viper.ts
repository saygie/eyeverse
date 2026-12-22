import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const server = await preview({ preview: { host: '127.0.0.1', port: 4197, strictPort: true } })
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal','--enable-gpu','--disable-background-networking'] })
try {
  const page = await browser.newPage({ viewport: {width: 980,height: 600} })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.error(m.text().slice(0,1300)) } })
  await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:4197/') ? route.continue() : route.abort())
  await page.goto('http://127.0.0.1:4197/?inspect&lang=tr&quality=medium&iris=snake')
  await page.locator('.hud[data-ready="true"]').waitFor({timeout: 45000})
  const toggle = page.locator('.serpent')
  for (const [name,progress] of [['eye',0],['passage',0.5],['inside',0.74],['core',1]] as const) {
    await page.evaluate(p => scrollTo(0,p*(document.documentElement.scrollHeight-innerHeight)),progress)
    await page.waitForTimeout(1800)
    await page.screenshot({path: join(tmpdir(),'eyeverse-'+name+'.jpg'),quality:88})
    if (name === 'eye') {
      await page.waitForFunction(() => {
        const { shared } = (window as any).__eyeverse
        return shared.uMembrane.value > 0.42 && shared.uMembrane.value < 0.68 && shared.uBlink.value === 0
      })
      await page.screenshot({path: join(tmpdir(),'eyeverse-membrane.jpg'),quality:92})
      await page.waitForFunction(() => (window as any).__eyeverse.shared.uMembrane.value === 0)
    }
    assert.equal(await page.locator('.hud').getAttribute('data-chapter'), name === 'inside' ? 'universe' : name)
  }
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-pressed'),'false')
  assert.equal(await page.locator('.atlas li button').first().textContent(),'Kor')
  await toggle.click()
  assert.equal(await page.locator('.atlas li button').first().textContent(),'Kül')
  assert.deepEqual(errors,[])
  console.log(tmpdir())
} finally {
  await browser.close()
  await server.close()
}
