#!/usr/bin/env node
// Changes "7-day" / "7 days" free-trial wording to 14 in the draft posts
// already saved in Firestore (campaign/posts).
//
// Why: the real CipherExam trial is 14 days (cipher repo,
// functions/src/startTrialCallable.ts: TRIAL_DAYS = 14). The repo copy of the
// drafts (site/data/posts.json) was fixed in the same PR, but the dashboard
// reads Firestore, so the saved drafts need this one-time update.
//
// Only the number changes, and only next to trial wording ("trial", "free",
// "no card"). Anything already posted is left alone, because it is public.
//
// Usage:
//   node scripts/update-trial-14.mjs            # dry run - show what would change
//   node scripts/update-trial-14.mjs --apply    # write to Firestore

import { getDb, credentialHelp } from "./lib/firestore-access.mjs";
import { assertXCopyFits } from "./lib/x-length.mjs";

const NUM = /\b7(?=(?:-| )(?:day|Day|days|Days)\b|(?: free days\b))/g;
const TRIAL = /trial|free|no (credit )?card/i;
const NOT_TRIAL = /grade|floor|rolling|cooldown|window|re-?read/i;
const TEXT_FIELDS = ["copy", "cta", "firstComment", "hook"];

export function toFourteen(text) {
  return text.replace(NUM, (m, offset) => {
    const near = text.slice(Math.max(0, offset - 90), offset + 60);
    return TRIAL.test(near) && !NOT_TRIAL.test(near) ? "14" : m;
  });
}

function isPosted(post) {
  return Boolean(post.postedAt) || post.status === "posted" || post.status === "published";
}

async function main() {
  const apply = process.argv.includes("--apply");

  let db;
  try {
    db = await getDb();
  } catch (err) {
    console.error("❌ Firestore connection failed:", err.message);
    console.error(credentialHelp());
    process.exit(1);
  }
  console.log(`🔗 Connected to Firestore via ${db.__via}\n`);

  const postsRef = db.collection("campaign").doc("posts");
  const doc = await postsRef.get();
  if (!doc.exists) {
    console.error("❌ campaign/posts document does not exist in Firestore");
    process.exit(1);
  }
  const posts = doc.data().posts || [];

  let changed = 0;
  let posted = 0;
  for (const post of posts) {
    const fields = TEXT_FIELDS.filter((f) => typeof post[f] === "string" && toFourteen(post[f]) !== post[f]);
    if (!fields.length) continue;
    if (isPosted(post)) {
      console.log(`  🔒 Already posted, leaving alone: ${post.id}`);
      posted++;
      continue;
    }
    for (const f of fields) post[f] = toFourteen(post[f]);
    console.log(`  ✏️  ${post.id} (${post.status || "no status"}): ${fields.join(", ")}`);
    changed++;
  }

  // Never push X copy that X would reject.
  assertXCopyFits(posts.filter((p) => p.platform === "x" && !isPosted(p)).map((p) => ({ id: p.id, copy: p.copy || "" })));

  console.log(`\n${changed} draft(s) to update, ${posted} posted one(s) left alone.`);
  if (changed === 0) {
    console.log("✅ Every saved draft already says 14 days.");
    return;
  }
  if (!apply) {
    console.log("\nDry run - nothing written. Re-run with --apply to save these changes.");
    return;
  }
  try {
    await postsRef.update({ posts });
    console.log(`\n✅ Updated ${changed} draft(s) in Firestore. Refresh your dashboard to see them.`);
  } catch (err) {
    console.error("\n❌ Update failed:", err.message);
    console.error(credentialHelp());
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("scripts/update-trial-14.mjs")) {
  main();
}
