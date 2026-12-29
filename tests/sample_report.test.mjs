import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sample = JSON.stringify(JSON.parse(await readFile("src/lib/sample-report/sample-report.json", "utf8")));
const read = (name) => readFile(`app/(marketing)/${name}`, "utf8");

test("figures typed into marketing pages are figures in the sample report", async () => {
  const hero = await read("_components/HeroCards.tsx");
  const sections = await read("_components/marketing-sections.tsx");

  for (const [text, inSample] of [
    ["value: '8.6%'", "loses 8.6% of its paying members a month"],
    ["value: '41'", "41 patrons currently have a declined payment"],
  ]) {
    assert.equal(hero.includes(text), true, text);
    assert.equal(sample.includes(inSample), true, inSample);
  }
  for (const [text, inSample] of [
    ["26 of 41 declined payments are in one tier", "26 of your 41 declined patrons are in the Supporter tier"],
    ["$8,344 a month", "You earn $8,344 a month"],
    ["Supporter tier: 11% of payments declined", '"decline_rate":0.1057,"declined":26'],
    ["70/100, strongest on recurring income", "Your Business Health score is 70 out of 100, which is solid: strongest on recurring income"],
    ["62% of subscription income comes from Patreon", "62% of your subscription income comes from Patreon"],
  ]) {
    assert.equal(sections.includes(text), true, text);
    assert.equal(sample.includes(inSample), true, inSample);
  }
});

test("the sample claims no peer comparison or projected gain", async () => {
  const page = await readFile("src/components/sample-report/SampleReportPage.tsx", "utf8");
  const tabs = await read("_components/SampleReportTabs.tsx");
  const claims = /\bpeers?\b|benchmark|\btop \d+%|modelled|projected|\+\d+%/i;
  for (const source of [sample, page, tabs]) {
    assert.equal(claims.test(source), false);
  }
});
