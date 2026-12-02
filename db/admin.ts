import { roles as connectRoles } from "../features/connect/schema.ts";
import { roles as recruitmentRoles } from "../features/internhub/schema.ts";
import { operationsRoles } from "../features/admin/schema.ts";
import { disableAdmin, provisionAdmin } from "../lib/server/admin-auth.ts";
import { publishingRoles } from "../features/insights/schema.ts";
import { destinationURL, productRoles, productSlug } from "../features/products/schema.ts";
import { updateDestination } from "../lib/server/products.ts";
import { operatorDatabase } from "../lib/server/database.ts";

const [command, email, name] = process.argv.slice(2);
const pool = operatorDatabase();
try {
  if (!email || (command !== "create" && command !== "disable" && command !== "publishing-role" && command !== "operations-role" && command !== "product-role" && command !== "recruitment-role" && command !== "connect-role" && command !== "product-approve-url" && command !== "product-revoke-url")) {
    throw new Error("Use a documented staff or product destination command.");
  }
  if (command === "product-approve-url" || command === "product-revoke-url") {
    await updateDestination(pool, "database-operator", productSlug.parse(email), destinationURL.parse(name), command === "product-approve-url");
    console.log("Product destination approval updated.");
  } else if (command === "publishing-role" || command === "operations-role" || command === "product-role" || command === "recruitment-role" || command === "connect-role") {
    const roleOptions = {
      "publishing-role": { roles: publishingRoles, column: "publishing_role" },
      "operations-role": { roles: operationsRoles, column: "operations_role" },
      "product-role": { roles: productRoles, column: "product_role" },
      "recruitment-role": { roles: recruitmentRoles, column: "recruitment_role" },
      "connect-role": { roles: connectRoles, column: "connect_role" },
    };
    const { roles, column } = roleOptions[command];
    if (name !== "none" && !roles.some(role => role === name)) throw new Error("Invalid staff role.");
    const result = await pool.query(`
      UPDATE palonex_private.admin_staff s SET ${column}=$2
      FROM palonex_private.admin_user u WHERE s.user_id=u.id AND lower(u.email)=lower($1) AND s.enabled
    `, [email, name === "none" ? null : name]);
    if (result.rowCount !== 1) throw new Error("Enabled staff account not found.");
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
