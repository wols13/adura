import { connectScriptureDatabase } from "../src/scripture/database";
import { importRelease, setActiveRelease } from "../src/scripture/lifecycle";
import { validateSource } from "../src/scripture/validate-source";

async function main(args: string[]) {
  const [command, code, target, actor, confirmation] = args;
  if (command === "validate" && args.length === 3 && code && target) {
    const result = await validateSource(code, target);
    console.log(JSON.stringify({ version: code, validation: result.validation }, null, 2));
    return;
  }
  if (!["import", "activate", "rollback"].includes(command) || args.length !== 5 ||
      !code || !target || !actor || confirmation !== "--confirm-write") {
    throw new Error(
      "Usage: scripture validate VERSION ARCHIVE_DIRECTORY | " +
      "scripture import VERSION ARCHIVE_DIRECTORY ACTOR --confirm-write | " +
      "scripture activate|rollback VERSION RELEASE_ID ACTOR --confirm-write",
    );
  }
  const url = process.env.ADURA_SCRIPTURE_DATABASE_URL;
  if (!url) throw new Error("Set ADURA_SCRIPTURE_DATABASE_URL explicitly before a database operation");
  const db = connectScriptureDatabase(url);
  try {
    const result = command === "import"
      ? await importRelease(db, code, target, actor)
      : await setActiveRelease(db, code, target, actor, command === "activate" ? "ACTIVATE" : "ROLLBACK");
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await db.$disconnect();
  }
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Scripture operation failed");
  process.exitCode = 1;
});
