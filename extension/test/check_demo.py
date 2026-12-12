import json, sys, shutil, tempfile, threading, http.server, functools, os
from playwright.sync_api import sync_playwright
src = sys.argv[1]; out = sys.argv[2]
ext = tempfile.mkdtemp(); shutil.copytree(src, ext, dirs_exist_ok=True)
m = json.load(open(ext + "/manifest.json")); m["host_permissions"].append("http://127.0.0.1/*"); json.dump(m, open(ext + "/manifest.json", "w"))
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ext)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel="chromium", headless=True, viewport={"width": 1440, "height": 900}, device_scale_factor=2,
        args=[f"--disable-extensions-except={ext}", f"--load-extension={ext}"])
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    page.goto(f"http://127.0.0.1:{port}/demo.html")
    page.evaluate("""() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('letter')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }""")
    page.screenshot(path=out + "_selected.png")
    sw.evaluate("""async () => { const [t] = await chrome.tabs.query({}); await self.checkTab(t.id); }""")
    page.wait_for_function("() => { const h = document.getElementById('born-after-panel'); return h && h.shadowRoot && !/Checking/.test(h.shadowRoot.textContent); }", timeout=30000)
    page.wait_for_timeout(300)
    print(page.evaluate("() => document.getElementById('born-after-panel').shadowRoot.textContent"))
    page.screenshot(path=out + "_result.png")
    ctx.close()
srv.shutdown()
