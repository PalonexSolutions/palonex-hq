// Test process only. Serve the production build on a random loopback port.
import { createServer } from "node:http";
import next from "next";

const products = [
  { slug: "foodsnap", name: "FoodSnap", published: true },
  { slug: "private-draft", name: "Confidential fixture", published: false },
];

globalThis.palonexDatabase = {
  async query(sql, [slug]) {
    process.send({ sql, slug });
    if (slug === "catalog-failure") throw new Error("Sensitive fixture detail");
    const rows = products.filter(item => item.slug === slug && item.published);
    return { rows };
  },
};

const app = next({ dev: false, hostname: "127.0.0.1" });
await app.prepare();
const server = createServer(app.getRequestHandler());
server.listen(0, "127.0.0.1", () => process.send({ port: server.address().port }));
