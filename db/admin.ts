import { roleModule, setStaffRole } from "../lib/server/staff-capabilities.ts";
import { disableAdmin, provisionAdmin } from "../lib/server/admin-auth.ts";
import { destinationURL, productSlug } from "../features/products/schema.ts";
import { updateDestination } from "../lib/server/products.ts";
import { operatorDatabase } from "../lib/server/database.ts";

const [command, email, name] = process.argv.slice(2);
const pool = operatorDatabase();
const roleDomain = roleModule(command);
try {
  if (!email || (!roleDomain && command !== "create" && command !== "disable" && command !== "product-approve-url" && command !== "product-revoke-url")) {
    throw new Error("Use a documented staff or product destination command.");
  }
  if (command === "product-approve-url" || command === "product-revoke-url") {
    await updateDestination(pool, "database-operator", productSlug.parse(email), destinationURL.parse(name), command === "product-approve-url");
    console.log("Product destination approval updated.");
  } else if (roleDomain) {
    if (!name) throw new Error("Choose a role or none.");
    await setStaffRole(pool,roleDomain,email,name==="none"?null:name);
    console.log("Staff role updated.");
  } else if (command === "create") {
    if (process.stdin.isTTY) throw new Error("Pipe the password into stdin using a hidden prompt.");
    let password = "";
    for await (const chunk of process.stdin) {
      password += chunk.toString();
      if (password.length > 130) throw new Error("Password is too long.");
    }
    await provisionAdmin(email, name, password.replace(/\r?\n$/, ""), pool);
    console.log("Administrator provisioned.");
  } else {
    if (!await disableAdmin(email, pool)) throw new Error("Administrator not found.");
    console.log("Administrator disabled and sessions revoked.");
  }
} catch {
  console.error("Administrator command failed. Verify arguments, database permissions, and account state.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
