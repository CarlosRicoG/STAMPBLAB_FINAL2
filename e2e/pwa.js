/**
 * PWA: la app se puede instalar y abre sin internet. Necesita el frontend COMPILADO (en `npm run dev` no hay service worker).
 *   BASE_URL=http://127.0.0.1:5173 node pwa.js
 */
const fs = require('fs');
const puppeteer = require('puppeteer-core');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((p) => fs.existsSync(p));
let fallos = 0;
const ok = (n, c, d = '') => { if (!c) fallos++; console.log(`  ${c ? '✔' : '✘'} ${n}${!c && d ? '  -> ' + d : ''}`); };

(async () => {
    const br = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
    try {
        const pg = await br.newPage();
        await pg.goto(BASE + '/', { waitUntil: 'load' });
        await pg.evaluate(() => navigator.serviceWorker.ready.then(() => true));
        await pg.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 30000 });

        const cdp = await pg.createCDPSession();
        const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
        await cdp.detach();
        const errores = installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
        ok('Chrome la considera instalable', errores.length === 0, JSON.stringify(errores));

        const m = await (await fetch(BASE + '/manifest.webmanifest')).json();
        for (const i of m.icons) {
            const b = Buffer.from(await (await fetch(`${BASE}/${i.src}`)).arrayBuffer());
            ok(`icono ${i.src} mide ${i.sizes}`, `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` === i.sizes);
        }
        ok('tiene un icono con margen para Android', m.icons.some((i) => i.purpose === 'maskable'));

        for (const s of m.shortcuts) {
            await pg.goto(BASE + s.url, { waitUntil: 'load' });
            await pg.waitForFunction(() => document.body.innerText.trim().length > 40, { timeout: 15000 }).catch(() => {});
            ok(`acceso directo «${s.name}» abre una pantalla`, !/no encontrada|404/i.test(await pg.evaluate(() => document.body.innerText)));
        }

        await pg.setOfflineMode(true);
        await pg.waitForFunction(() => navigator.onLine === false, { timeout: 10000 });
        for (const ruta of ['/', '/productosLanding']) {
            await pg.goto(BASE + ruta, { waitUntil: 'load' });
            const aviso = await pg.waitForFunction(() => /Sin conexión a internet/.test(document.body.innerText) && document.body.innerText.length > 300, { timeout: 15000 }).then(() => true, () => false);
            const t = await pg.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
            ok(`sin internet abre ${ruta} y avisa`, aviso && t.length > 150 && !/Algo salió mal/.test(t), `aviso=${aviso} onLine=${await pg.evaluate(() => navigator.onLine)} ${t.slice(0, 120)}`);
        }
        if (process.env.CAPTURA) await pg.screenshot({ path: process.env.CAPTURA });
        await pg.setOfflineMode(false);
        const quitado = await pg.waitForFunction(() => !/Sin conexión a internet/.test(document.body.innerText), { timeout: 10000 }).then(() => true, () => false);
        ok('al volver internet se quita el aviso', quitado);
    } finally { await br.close(); }
    console.log(fallos ? `\n✘ ${fallos} fallo(s)` : '\n✔ PWA correcta');
    process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
