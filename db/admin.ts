import { disableAdmin, provisionAdmin } from "../lib/server/admin-auth.ts";
import { publishingRoles } from "../features/insights/schema.ts";
import { operatorDatabase } from "../lib/server/database.ts";

const [command, email, name] = process.argv.slice(2);
const pool = operatorDatabase();
try {
  if (!email || (command !== "create" && command !== "disable" && command !== "publishing-role")) {
    throw new Error("Use create <staff-email> <display-name>, disable <staff-email>, or publishing-role <staff-email> <writer|editor|administrator|none>.");
  }
  if (command === "publishing-role") {
    if (name !== "none" && !publishingRoles.some(role => role === name)) throw new Error("Invalid publishing role.");
    const result = await pool.query(`
      UPDATE palonex_private.admin_staff s SET publishing_role=$2
      FROM palonex_private.admin_user u WHERE s.user_id=u.id AND lower(u.email)=lower($1) AND s.enabled
    `, [email, name === "none" ? null : name]);
    if (result.rowCount !== 1) throw new Error("Enabled staff account not found.");
    console.log("Publishing role updated.");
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
