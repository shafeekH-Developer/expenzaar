// Makes the app icons (PNG) from the same artwork as public/icon.svg. Run once.
// The PNGs are what phones use for the home-screen icon, so they are committed to git.
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const ART = `<circle cx="50" cy="50" r="33" fill="#171b24" stroke="#8aa4ff" stroke-width="3"/>
<path d="M35 36H65M35 46H65M41 36C61 36 61 60 41 60H39L60 73" fill="none" stroke="#8aa4ff" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const scaled = (s) => `<g transform="translate(50 50) scale(${s}) translate(-50 -50)">${ART}</g>`;
const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inner}</svg>`;

// Normal icon: rounded dark tile.
const normal = svg(`<rect width="100" height="100" rx="22" fill="#10131a"/>${ART}`);
// Maskable: Android crops it to its own shape, so the art stays inside the middle 80%.
const maskable = svg(`<rect width="100" height="100" fill="#10131a"/>${scaled(0.8)}`);
// iPhone draws its own rounded corners, so it needs a full square.
const apple = svg(`<rect width="100" height="100" fill="#10131a"/>${scaled(1.05)}`);

mkdirSync("public/icons", { recursive: true });
const jobs = [
  [normal, 192, "icon-192.png"],
  [normal, 512, "icon-512.png"],
  [maskable, 512, "icon-maskable-512.png"],
  [apple, 180, "apple-touch-icon.png"],
];
for (const [markup, size, name] of jobs) {
  await sharp(Buffer.from(markup), { density: 384 }).resize(size, size).png().toFile(`public/icons/${name}`);
  console.log("made public/icons/" + name);
}