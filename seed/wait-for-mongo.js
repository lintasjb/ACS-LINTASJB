"use strict";

const { MongoClient } = require("mongodb");

const url =
  process.env.MONGODB_CONNECTION_URL || "mongodb://mongo:27017/genieacs";
const timeout = parseInt(process.env.WAIT_FOR_MONGO_TIMEOUT || "90000", 10);
const deadline = Date.now() + timeout;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

(async () => {
  let lastError = null;

  while (Date.now() < deadline) {
    const client = new MongoClient(url, {
      serverSelectionTimeoutMS: 3000,
      connectTimeoutMS: 3000,
    });
    try {
      await client.connect();
      await client.db().command({ ping: 1 });
      await client.close();
      console.log("[lintasjbACS] MongoDB siap.");
      process.exit(0);
    } catch (err) {
      lastError = err;
      try {
        await client.close();
      } catch (_) {
        /* ignore */
      }
      console.log(
        `[lintasjbACS] Menunggu MongoDB... (${err.message.split("\n")[0]})`,
      );
      await sleep(2000);
    }
  }

  console.error(
    "[lintasjbACS] MongoDB tidak dapat dijangkau:",
    lastError ? lastError.message : "timeout",
  );
  process.exit(1);
})();
