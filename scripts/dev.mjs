import { spawn } from "node:child_process";

const children = [
  spawn("npm run dev:api", { stdio: "inherit", shell: true }),
  spawn("npm run dev:ui", { stdio: "inherit", shell: true }),
];

let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null) child.kill();
  }
  process.exitCode = code;
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

for (const child of children) {
  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    if (code !== null && code !== 0) shutdown(code);
    if (signal) shutdown(1);
  });
}
