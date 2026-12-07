#!/usr/bin/env python3
"""NeedWise regressions using real local HTTP, ES modules and IndexedDB.

After npm run build:
    python -m pip install playwright
    python -m playwright install chromium --only-shell
    python tests/browser_smoke.py

No in-memory replacement database is used. Fault injection holds or aborts
native transactions in fresh isolated contexts. All site traffic is loopback.
Set NEEDWISE_BROWSER_EXECUTABLE to use a separately installed Chromium binary.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import tempfile
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
ROUTES = {
    "dashboard": "Overview",
    "inventory": "My inventory",
    "shopping": "Shopping plan",
    "lookup": "Product lookup",
    "lab": "Algorithm lab",
    "settings": "Preferences",
    "about": "About & methodology",
}

# Test-only instrumentation preserves native requests and transaction semantics.
IDB_TEST_HOOKS = r"""
(() => {
    const nativePut = IDBObjectStore.prototype.put;
    window.__nwTestAbortNextWrite = false;
    window.__nwTestHoldNextWrite = false;
    window.__nwTestReleaseWrite = false;
    window.__nwTestPutSucceeded = false;
    window.__nwTestTransactionFinished = false;
    IDBObjectStore.prototype.put = function (...args) {
        const request = nativePut.apply(this, args);
        if (this.name !== 'state' || this.transaction.mode !== 'readwrite') {
            return request;
        }
        const transaction = this.transaction;
        if (window.__nwTestAbortNextWrite) {
            window.__nwTestAbortNextWrite = false;
            request.addEventListener('success', () => {
                window.__nwTestPutSucceeded = true;
                transaction.abort();
            }, {once: true});
        } else if (window.__nwTestHoldNextWrite) {
            window.__nwTestHoldNextWrite = false;
            const store = this;
            const keepAlive = () => {
                if (window.__nwTestReleaseWrite) return;
                const ping = store.get('household');
                ping.addEventListener('success', keepAlive, {once: true});
            };
            request.addEventListener('success', () => {
                window.__nwTestPutSucceeded = true;
                keepAlive();
            }, {once: true});
            transaction.addEventListener('complete', () => {
                window.__nwTestTransactionFinished = true;
            }, {once: true});
        }
        return request;
    };
})();
"""

READ_STORED = r"""
() => new Promise((resolve, reject) => {
    const request = indexedDB.open('needwise-v01');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
        const database = request.result;
        const transaction = database.transaction('state', 'readonly');
        const read = transaction.objectStore('state').get('household');
        read.onsuccess = () => resolve(read.result ?? null);
        read.onerror = () => reject(read.error);
        transaction.oncomplete = () => database.close();
    };
})
"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class BrowserRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not (DOCS / "assets" / "app.js").exists():
            raise RuntimeError("Compiled app missing; run npm run build first.")
        cls.server_directory = tempfile.TemporaryDirectory(prefix="needwise-http-")
        Path(cls.server_directory.name, "COMM2754-NeedWise").symlink_to(
            DOCS, target_is_directory=True
        )
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0),
            partial(QuietHandler, directory=cls.server_directory.name),
        )
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = (
            f"http://127.0.0.1:{cls.server.server_port}/COMM2754-NeedWise/"
        )
        cls.playwright = sync_playwright().start()
        launch = {"headless": True, "args": ["--no-sandbox"]}
        if os.environ.get("NEEDWISE_BROWSER_EXECUTABLE"):
            launch["executable_path"] = os.environ["NEEDWISE_BROWSER_EXECUTABLE"]
        try:
            cls.browser = cls.playwright.chromium.launch(**launch)
        except Exception:
            cls.playwright.stop()
            cls.server.shutdown()
            cls.server.server_close()
            cls.server_directory.cleanup()
            raise

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.server_directory.cleanup()

    def setUp(self):
        self.context = self.browser.new_context(
            viewport={"width": 1280, "height": 900},
            accept_downloads=True,
            timezone_id="Europe/London",
        )
        self.context.add_init_script(IDB_TEST_HOOKS)
        self.page = self.context.new_page()
        self.page.set_default_timeout(6000)
        self.js_errors = []
        self.page.on("pageerror", lambda err: self.js_errors.append(str(err)))
        self.page.goto(self.base_url)
        expect(self.page.get_by_role("heading", level=1)).to_be_visible()
        self.assertTrue(self.page.evaluate("isSecureContext"))

    def tearDown(self):
        errors = list(self.js_errors)
        self.context.close()
        self.assertEqual(errors, [], "Uncaught browser JavaScript errors")

    def nav(self, route):
        self.page.locator(f'nav button[data-page="{route}"]').click()
        expect(self.page.locator("nav [aria-current=page]")).to_have_text(
            ROUTES[route]
        )
        expect(self.page.get_by_role("heading", level=1)).to_be_visible()

    def stored(self):
        return self.page.evaluate(READ_STORED)

    def inventory_dialog(self, category="toothpaste"):
        self.nav("inventory")
        self.page.locator(f'button[data-edit="{category}"]').click()
        expect(self.page.locator("#inventoryDialog")).to_be_visible()
        return self.page.locator("#inventoryForm")

    def save_inventory(self, stock, category="toothpaste", observation=None):
        form = self.inventory_dialog(category)
        form.locator('[name="stock"]').fill(str(stock))
        if observation is not None:
            form.locator('[name="observation"]').fill(str(observation))
        form.get_by_role("button", name="Save changes", exact=True).click()
        expect(self.page.locator("#inventoryDialog")).not_to_be_visible()
        self.wait_saved()

    def wait_saved(self):
        expect(self.page.locator("#status")).to_contain_text(
            re.compile(r"saved|recorded|reset", re.I)
        )
        expect(self.page.locator("#status .error")).to_have_count(0)

    def lookup(self, identifier):
        self.nav("lookup")
        form = self.page.locator("#lookupForm")
        form.locator('[name="barcode"]').fill(identifier)
        form.get_by_role("button", name="Look up product", exact=True).click()
        expect(self.page.locator("#lookupResult")).not_to_be_empty()

    def set_preferences(self, **values):
        self.nav("settings")
        for key, value in values.items():
            field = self.page.locator(f'#settingsForm [name="{key}"]')
            if isinstance(value, bool):
                field.set_checked(value)
            else:
                field.fill(str(value))
        self.page.locator("#settingsForm").get_by_role(
            "button", name="Save preferences & recalculate", exact=True
        ).click()
        self.wait_saved()

    def download_calendar(self):
        self.nav("shopping")
        with self.page.expect_download() as pending:
            self.page.locator("#calendarExport").click()
        download = pending.value
        self.assertTrue(download.suggested_filename.endswith(".ics"))
        return Path(download.path()).read_text()

    def test_inventory_cancel_validation_submit_and_reload(self):
        form = self.inventory_dialog()
        form.locator('[name="stock"]').fill("7")
        form.get_by_role("button", name="Cancel", exact=True).click()
        expect(self.page.locator("#inventoryDialog")).not_to_be_visible()
        row = self.page.locator("tbody tr").filter(has_text="Toothpaste")
        expect(row).to_contain_text("35 ml")
        form = self.inventory_dialog()
        form.locator('[name="stock"]').fill("-1")
        form.get_by_role("button", name="Save changes", exact=True).click()
        expect(self.page.locator("#inventoryDialog")).to_be_visible()
        self.assertFalse(form.evaluate("form => form.checkValidity()"))
        self.page.keyboard.press("Escape")
        expect(self.page.locator("#inventoryDialog")).not_to_be_visible()
        self.save_inventory(12, observation=4)
        expect(row).to_contain_text("12 ml")
        actual = self.stored()["categories"][0]
        self.assertEqual(actual["stock"], 12)
        self.assertEqual(actual["history"], [4])
        self.page.reload()
        expect(self.page.locator("tbody tr").filter(has_text="Toothpaste")).to_contain_text(
            "12 ml"
        )

    def test_preferences_submit_and_reload_real_indexeddb(self):
        self.set_preferences(budget="12.50", horizon=14, lead=2, fragranceFree=True)
        actual = self.stored()["prefs"]
        self.assertEqual(actual["budget"], 1250)
        self.assertEqual(actual["horizon"], 14)
        self.assertEqual(actual["lead"], 2)
        self.assertTrue(actual["fragranceFree"])
        self.page.reload()
        expect(self.page.locator('[name="budget"]')).to_have_value("12.5")
        expect(self.page.locator('[name="fragranceFree"]')).to_be_checked()

    def test_lookup_recalculates_after_inventory_edit(self):
        self.lookup("DEMO-01")
        expect(self.page.locator("#lookupResult")).to_contain_text(
            re.compile(r"forecast gap|need", re.I)
        )
        self.save_inventory(500)
        self.nav("lookup")
        expect(self.page.locator("#lookupResult")).to_contain_text(
            re.compile(r"already have enough|stock.*sufficient", re.I)
        )

    def test_lookup_recalculates_after_purchase_and_settings(self):
        self.lookup("DEMO-01")
        self.nav("shopping")
        card = self.page.locator(".plan-card").filter(has_text="Toothpaste")
        before = self.page.locator(".card .value").first.inner_text()
        self.page.once("dialog", lambda dialog: dialog.dismiss())
        card.get_by_role("button", name="Confirm purchased", exact=True).click()
        self.assertEqual(self.page.locator(".card .value").first.inner_text(), before)
        self.page.once("dialog", lambda dialog: dialog.accept())
        card.get_by_role("button", name="Confirm purchased", exact=True).click()
        self.wait_saved()
        self.assertGreater(self.stored()["categories"][0]["stock"], 35)
        self.nav("lookup")
        expect(self.page.locator("#lookupResult")).to_contain_text(
            re.compile(r"already have enough|stock.*sufficient", re.I)
        )
        self.set_preferences(fragranceFree=True)
        self.nav("lookup")
        expect(self.page.locator("#lookupResult")).to_contain_text(
            re.compile(r"does not meet|conflict", re.I)
        )

    def test_lookup_reset_and_json_export(self):
        self.save_inventory(500)
        self.lookup("DEMO-01")
        expect(self.page.locator("#lookupResult")).to_contain_text("enough")
        self.nav("settings")
        with self.page.expect_download() as pending:
            self.page.locator("#exportData").click()
        export = json.loads(Path(pending.value.path()).read_text())
        self.assertEqual(export["categories"][0]["stock"], 500)
        self.page.once("dialog", lambda dialog: dialog.dismiss())
        self.page.locator("#resetData").click()
        self.assertEqual(self.stored()["categories"][0]["stock"], 500)
        self.page.once("dialog", lambda dialog: dialog.accept())
        self.page.locator("#resetData").click()
        self.wait_saved()
        self.assertEqual(self.stored()["categories"][0]["stock"], 35)
        self.nav("lookup")
        # Reset may clear the selection; retaining the obsolete assessment fails.
        self.assertNotRegex(
            self.page.locator("#lookupResult").inner_text(),
            r"already have enough|stock.*sufficient",
        )
        self.lookup("not-a-catalogue-id")
        expect(self.page.locator("#lookupResult")).to_contain_text("No match")
        self.page.locator('[data-lookup="05"]').click()
        expect(self.page.locator("#lookupResult")).to_contain_text("Sensitive Wash")

    def test_unit_prices_do_not_round_liquids_to_zero(self):
        # A 600 ml gap makes 750 ml Everyday Wash the best default pack fit.
        self.save_inventory(450, category="laundry")
        self.nav("shopping")
        laundry = self.page.locator(".plan-card").filter(has_text="Laundry detergent")
        expect(laundry).to_contain_text("Everyday Wash")
        expect(laundry).to_contain_text(re.compile(r"£0\.48\s*(?:per|/)\s*100\s*ml"))
        soap = self.page.locator(".plan-card").filter(has_text="Hand wash")
        expect(soap).to_contain_text(re.compile(r"£0\.58\s*(?:per|/)\s*100\s*ml"))
        self.assertNotRegex(
            self.page.locator("#content").inner_text(),
            r"£0\.00\s*(?:per|/)\s*ml",
        )

    def test_all_routes_fit_desktop_and_mobile(self):
        for width in (1280, 768, 375, 320):
            self.page.set_viewport_size({"width": width, "height": 900})
            for route in ROUTES:
                with self.subTest(width=width, route=route):
                    self.nav(route)
                    dimensions = self.page.evaluate(
                        """() => ({viewport: document.documentElement.clientWidth,
                                   content: document.documentElement.scrollWidth})"""
                    )
                    self.assertLessEqual(dimensions["content"], dimensions["viewport"] + 1)
                    expect(self.page.get_by_role("heading", level=1)).to_be_in_viewport()
            self.inventory_dialog()
            expect(self.page.get_by_role("button", name="Save changes", exact=True)).to_be_visible()
            self.page.get_by_role("button", name="Cancel", exact=True).click()

    def test_empty_calendar_has_feedback_and_no_download(self):
        self.set_preferences(budget=0)
        self.nav("shopping")
        expect(self.page.locator("button[data-buy]")).to_have_count(0)
        downloads = []
        self.page.on("download", downloads.append)
        self.page.locator("#calendarExport").click()
        expect(self.page.locator("#status")).to_contain_text(
            re.compile(r"no .*purchas|nothing .*export|empty plan|no .*plan", re.I)
        )
        self.page.wait_for_timeout(150)
        self.assertEqual(downloads, [])

    def test_repeat_calendar_exports_keep_event_identity(self):
        first = self.download_calendar()
        second = self.download_calendar()
        self.assertIn("BEGIN:VCALENDAR", first)
        self.assertIn("BEGIN:VALARM", first)
        first_uids = re.findall(r"^UID:(.+)$", first, re.M)
        second_uids = re.findall(r"^UID:(.+)$", second, re.M)
        self.assertGreater(len(first_uids), 0)
        self.assertEqual(first_uids, second_uids)

    def test_saving_waits_for_real_transaction_completion(self):
        form = self.inventory_dialog()
        form.locator('[name="stock"]').fill("42")
        self.page.evaluate("window.__nwTestHoldNextWrite = true")
        form.get_by_role("button", name="Save changes", exact=True).click()
        self.page.wait_for_function("window.__nwTestPutSucceeded === true")
        expect(self.page.locator("#status")).to_contain_text(re.compile("saving", re.I))
        self.assertNotRegex(self.page.locator("#status").inner_text(), r"(?i)\bsaved\b")
        self.assertFalse(self.page.evaluate("window.__nwTestTransactionFinished"))
        controls = self.page.locator('#inventoryForm button[type="submit"],button[data-edit]')
        self.assertGreater(controls.count(), 0)
        for i in range(controls.count()):
            expect(controls.nth(i)).to_be_disabled()
        self.page.evaluate("window.__nwTestReleaseWrite = true")
        self.wait_saved()
        self.assertTrue(self.page.evaluate("window.__nwTestTransactionFinished"))
        self.assertEqual(self.stored()["categories"][0]["stock"], 42)
        self.page.reload()
        expect(self.page.locator("tbody tr").filter(has_text="Toothpaste")).to_contain_text("42 ml")

    def test_aborted_transaction_shows_failure_and_preserves_committed_state(self):
        self.save_inventory(42)
        form = self.inventory_dialog()
        form.locator('[name="stock"]').fill("99")
        self.page.evaluate("window.__nwTestAbortNextWrite = true")
        form.get_by_role("button", name="Save changes", exact=True).click()
        self.page.wait_for_function("window.__nwTestPutSucceeded === true")
        expect(self.page.locator("#status")).to_contain_text(
            re.compile(r"failed|unable|could not|not saved", re.I)
        )
        expect(self.page.locator("#status .error")).to_have_count(1)
        self.assertEqual(self.stored()["categories"][0]["stock"], 42)
        self.page.reload()
        expect(self.page.locator("tbody tr").filter(has_text="Toothpaste")).to_contain_text("42 ml")
        # An aborted transaction must not poison future successful saves.
        self.save_inventory(43)
        self.assertEqual(self.stored()["categories"][0]["stock"], 43)


if __name__ == "__main__":
    unittest.main(verbosity=2)
