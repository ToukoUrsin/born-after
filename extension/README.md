# Born-After in the browser

Check a letter where it arrives: in your mail, your ATS or a job portal. Select the letter's text, then right-click → **Check this letter with Born-After**, or press **Alt+B**. The verdict, the register row and the first reason appear at the top right of the page.

Install (Chrome, Edge, Brave): download [born-after-extension.zip](https://hk-aarambh-the-hr-hackath.fly.dev/born-after-extension.zip) and unzip it, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and pick the unzipped folder. It is not on the Chrome Web Store. Try it on `demo.html` (a made-up inbox).

The selected text goes to the same `/api/check` as the web app and is not kept. Nothing runs until you ask: the extension reads a page only when you click its menu item, its button or Alt+B.
