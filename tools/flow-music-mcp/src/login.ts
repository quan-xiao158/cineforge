#!/usr/bin/env node
// One-time setup: opens the dedicated Chrome profile on Google Flow Music so the user can sign in manually.
import { FLOW_MUSIC_URL, getMusicPage, PROFILE_DIR } from "./chrome.js";

const targetUrl = process.argv[2] || FLOW_MUSIC_URL;
const page = await getMusicPage(targetUrl);
await page.bringToFront();
console.log(`Chrome is open on ${page.url()}`);
console.log(`Profile: ${PROFILE_DIR}`);
console.log("Sign in to Google in that window and open a Flow Music session. The session persists for future MCP calls.");
process.exit(0);
