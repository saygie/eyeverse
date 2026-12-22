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
  for (const progress of [0.5,0.74]) {
    await page.evaluate(p => scrollTo(0,p*(document.documentElement.scrollHeight-innerHeight)),progress)
    await page.waitForTimeout(1200)
  }
  console.log(tmpdir())
  for (const [name,t] of [['knot',4.8],['release',8],['scatter',10.6],['black',13.3],['return',15.8]] as const) {
    await page.waitForFunction(t => (window as any).__eyeverse.shared.uDream.value.x >= t, t)
    await page.screenshot({path:join(tmpdir(),'eyeverse-'+name+'.jpg'),quality:85})
    console.log(name)
  }
  const realm = () => page.evaluate(() => (window as any).__eyeverse.shared.uRealm.value.toArray())
  const first = await realm()
  await page.waitForFunction(() => (window as any).__eyeverse.shared.uDream.value.x < 2)
  await page.waitForFunction(() => (window as any).__eyeverse.shared.uDream.value.x >= 4.8)
  await page.screenshot({path:join(tmpdir(),'eyeverse-knot2.jpg'),quality:85})
  await page.waitForFunction(() => (window as any).__eyeverse.shared.uDream.value.x >= 15.8)
  assert.notEqual((await realm())[1], first[1])
  await page.screenshot({path:join(tmpdir(),'eyeverse-return2.jpg'),quality:85})
  await toggle.click()
  await page.waitForFunction(() => (window as any).__eyeverse.shared.uDream.value.y === 0)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  await server.close()
}
