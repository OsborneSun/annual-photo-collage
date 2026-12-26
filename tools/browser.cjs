const path = require('node:path')
const { chromium } = require('playwright')

const project = path.resolve(__dirname, '..')

function launchBrowser() {
  const { COLLAGE_BROWSER: channel, COLLAGE_CHROME_PATH: executablePath } = process.env
  return chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : { channel }),
    args: ['--disable-background-networking', '--mute-audio'],
  })
}

module.exports = { launchBrowser, project }
