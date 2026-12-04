// Local-only orchestrator: Firebase Auth/Firestore + development admins + Next.js.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createConnection } from "node:net";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const env = { ...process.env, DEBUG: "" },
  children = [];
function start(file, args) {
  const child = spawn(process.execPath, [file, ...args], {
    stdio: "inherit",
    env,
  });
  children.push(child);
  return child;
}
function listening(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}
async function wait(port) {
  for (let i = 0; i < 240; i++) {
    if (await listening(port)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw Error(`Firebase emulator on port ${port} did not become ready.`);
}
function stop() {
  for (const child of children) child.kill("SIGINT");
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
try {
  if (env.NEXT_PUBLIC_USE_EMULATORS === "true") {
    const auth = await listening(9099),
      db = await listening(8080);
    if (auth !== db)
      throw Error(
        "Only one Firebase emulator is running. Start both Auth and Firestore, or stop the partial emulator session.",
      );
    if (!auth) {
      mkdirSync(".firebase", { recursive: true });
      const data = ".firebase/emulator-data";
      const args = [
        "emulators:start",
        "--project",
        "demo-dhaga",
        "--only",
        env.NEXT_PUBLIC_ENABLE_STORAGE === "true"
          ? "auth,firestore,storage"
          : "auth,firestore",
        "--export-on-exit=" + data,
      ];
      if (existsSync(data + "/firebase-export-metadata.json"))
        args.push("--import=" + data);
      const emulator = start(
        fileURLToPath(
          new URL(
            "../node_modules/firebase-tools/lib/bin/firebase.js",
            import.meta.url,
          ),
        ),
        args,
      );
      emulator.once("exit", (code) => {
        if (code) console.error("Firebase emulator process stopped.");
      });
    }
    await Promise.all([wait(9099), wait(8080)]);
    if (env.ADMIN_ACCOUNTS_JSON) {
      const bootstrap = start(
        fileURLToPath(new URL("./bootstrap.mjs", import.meta.url)),
        ["--admins"],
      );
      const [code] = await once(bootstrap, "exit");
      if (code !== 0)
        throw Error(
          "Development admin provisioning failed. Check ADMIN_ACCOUNTS_JSON.",
        );
    }
  }
  const next = start(
    fileURLToPath(
      new URL("../node_modules/next/dist/bin/next", import.meta.url),
    ),
    ["dev", ...process.argv.slice(2)],
  );
  const [code] = await once(next, "exit");
  stop();
  process.exitCode = code ?? 0;
} catch (e) {
  console.error(e.message);
  stop();
  process.exitCode = 1;
}
