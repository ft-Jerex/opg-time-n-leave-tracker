import { spawn, spawnSync } from "node:child_process";
import net from "node:net";

const isPortOpen = (host, port, timeoutMs = 800) =>
  new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, host);
  });

const ensureLocalPostgres = async () => {
  const dbReady = await isPortOpen("127.0.0.1", 55432);
  if (dbReady) return;
  console.log("Local Postgres on 127.0.0.1:55432 is not reachable; starting Docker service...");
  const result = spawnSync("docker", ["compose", "up", "-d", "--wait", "postgres"], {
    stdio: "inherit",
    shell: false,
  });
  if (result.status !== 0) {
    console.warn(
      "Could not start Docker Postgres automatically. Ensure Docker Desktop is running if database queries fail."
    );
  }
};

await ensureLocalPostgres();

const children = [
  spawn("npm", ["run", "dev:server"], { stdio: "inherit", shell: true }),
  spawn("npm", ["run", "dev:client"], { stdio: "inherit", shell: true }),
];
const stop = () => children.forEach((child) => child.kill());
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
